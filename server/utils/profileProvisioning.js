'use strict';

/**
 * MalForge LMS — Profile Provisioning Service
 *
 * Single source of truth for creating the 1:1 Profile linked to a User.
 *
 * Guarantees
 *  - Atomic & idempotent: a single `findOneAndUpdate({ user }, { $setOnInsert }, { upsert })`
 *    either returns the existing profile untouched or inserts exactly one new profile.
 *    Repeated logins, refreshes, retries and concurrent requests can never overwrite
 *    user-edited data, because every default is written via `$setOnInsert` only.
 *  - No duplicates: the unique index on `Profile.user` is the authoritative guard.
 *    Two concurrent upserts can still race at the storage layer and one may receive
 *    E11000 — that case is caught and resolved by re-reading the winner's document.
 *  - No orphans: profiles are only provisioned for an existing user document. If a user
 *    is deleted concurrently with an upsert, the freshly inserted profile is removed.
 *  - No privilege escalation: auto-provisioned profiles NEVER receive enrolledTracks.
 *    Course access is granted only by invite registration or admin course management
 *    (see CRIT-05 in profileController).
 *
 * The deployment runs MongoDB standalone (no replica set), so multi-document transactions
 * are unavailable; registration therefore uses compensating rollback (see authController).
 */

const Profile = require('../models/Profile');
const User = require('../models/User');
const logAudit = require('./logAudit');
const logger = require('./logger');

const MAX_RACE_RETRIES = 3;

function defaultAvatar(username) {
  return `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${encodeURIComponent(username || 'user')}`;
}

/**
 * Default, access-free profile document for a user (used for lazy / first-login provisioning).
 * Must never contain enrolledTracks.
 */
function buildDefaultProfile(user) {
  const isAdmin = user.role === 'admin';
  return {
    fullName: user.username,
    avatar: defaultAvatar(user.username),
    headline: isAdmin ? 'MalForge Platform Administrator' : 'Offensive Security Researcher',
    bio: isAdmin
      ? 'Lead Security Instructor & Windows Exploit Developer.'
      : 'Offensive Security student mastering evasion and exploitation.',
    contact: {
      organization: 'MalForge Labs',
      location: 'Cyber Range',
    },
    enrolledTracks: [],
    preferences: {
      theme: 'dark',
      emailNotifications: true,
      securityAlerts: true,
      preferredLanguage: 'C/C++',
      experienceLevel: isAdmin ? 'Red Teamer' : 'Intermediate',
    },
  };
}

/**
 * Profile document provisioned during invite registration. Course tracks are derived
 * exclusively from the server-side invite record (never from client input).
 */
function buildRegistrationProfile(username, inviteCourseId) {
  const targetCourse = ['windows', 'android', 'both'].includes(inviteCourseId) ? inviteCourseId : 'windows';
  const enrolledTracks = [];

  if (targetCourse === 'windows' || targetCourse === 'both') {
    enrolledTracks.push({
      trackId: 'WIN-OFFSEC-01',
      courseId: 'windows',
      title: 'Windows Offensive Security & Malware Engineering',
      description: 'Comprehensive curriculum covering Windows Internals, Privilege Escalation, Active Directory Attacks, and Weaponization.',
      enrolledAt: new Date(),
      status: 'Active',
      level: 'Intermediate',
    });
  }

  if (targetCourse === 'android' || targetCourse === 'both') {
    enrolledTracks.push({
      trackId: 'AND-OFFSEC-01',
      courseId: 'android',
      title: 'Android Offensive Security Development',
      description: 'Comprehensive curriculum covering Android OS Internals, ART/Dalvik reversing, ARM64 native JNI exploitation, Frida hooking, and Binder IPC.',
      enrolledAt: new Date(),
      status: 'Active',
      level: 'Intermediate',
    });
  }

  const headline = targetCourse === 'android'
    ? 'Android Offensive Security Researcher'
    : targetCourse === 'both'
      ? 'Full-Spectrum Offensive Security Researcher'
      : 'Windows Offensive Security Researcher';

  // HIGH-04: 'Java/Kotlin' is the correct language key for android students.
  const preferredLanguage = (targetCourse === 'android' || targetCourse === 'both') ? 'Java/Kotlin' : 'C/C++';

  return {
    fullName: username,
    avatar: defaultAvatar(username),
    headline,
    bio: 'Offensive Security student mastering evasion and exploitation.',
    contact: {
      organization: 'MalForge Labs',
      location: 'Cyber Range',
    },
    enrolledTracks,
    preferences: {
      theme: 'dark',
      emailNotifications: true,
      securityAlerts: true,
      preferredLanguage,
      experienceLevel: 'Intermediate',
    },
  };
}

/**
 * Atomically returns the user's profile, creating it exactly once if missing.
 *
 * @param {object} user               User document or lean object (needs _id, username, email, role)
 * @param {object} [opts]
 * @param {object} [opts.defaults]    Document to insert if missing (defaults to buildDefaultProfile)
 * @param {object} [opts.req]         Express request for audit context
 * @param {object} [opts.actor]       Audit actor (defaults to the user)
 * @param {string} [opts.reason]      Audit detail suffix
 * @returns {Promise<{ profile: import('mongoose').Document, created: boolean }>}
 */
async function ensureProfile(user, opts = {}) {
  if (!user || !user._id) {
    throw new Error('ensureProfile requires a persisted user');
  }

  const userId = user._id;
  const insertDoc = { ...(opts.defaults || buildDefaultProfile(user)), user: userId };

  for (let attempt = 1; attempt <= MAX_RACE_RETRIES; attempt++) {
    try {
      const result = await Profile.findOneAndUpdate(
        { user: userId },
        { $setOnInsert: insertDoc },
        {
          upsert: true,
          new: true,
          runValidators: true,
          setDefaultsOnInsert: true,
          includeResultMetadata: true,
        }
      );

      const profile = result.value;
      const created = !result.lastErrorObject?.updatedExisting;

      if (created) {
        // Orphan guard: the user may have been deleted between auth and this upsert.
        const stillExists = await User.exists({ _id: userId });
        if (!stillExists) {
          await Profile.deleteOne({ _id: profile._id, user: userId });
          throw new Error('Cannot provision profile: user no longer exists');
        }

        await logAudit({
          action: 'PROFILE_CREATED',
          req: opts.req,
          actor: opts.actor || user,
          target: user.email,
          details: `Profile auto-provisioned for ${user.username}${opts.reason ? ` (${opts.reason})` : ''}`,
        });
        logger.info({ userId: String(userId), reason: opts.reason }, '[PROFILE] Profile provisioned');
      }

      return { profile, created };
    } catch (err) {
      // Concurrent upsert lost the race on the unique { user } index — the winner's
      // profile now exists; loop and read it back via the same idempotent upsert.
      if (err && err.code === 11000 && attempt < MAX_RACE_RETRIES) {
        continue;
      }
      throw err;
    }
  }

  // Unreachable in practice; final read as a defensive fallback.
  const profile = await Profile.findOne({ user: userId });
  if (!profile) throw new Error('Profile provisioning failed after retries');
  return { profile, created: false };
}

/**
 * Best-effort variant for authentication paths: never blocks a successful login.
 * Failures are logged; the profile is self-healed on the next ensureProfile() call
 * (e.g. GET /api/profile/me).
 */
async function ensureProfileSafe(user, opts = {}) {
  try {
    return await ensureProfile(user, opts);
  } catch (err) {
    logger.error({ err: err.message, userId: user && String(user._id) }, '[PROFILE] Auto-provisioning failed — will self-heal on next profile access');
    return { profile: null, created: false, error: err };
  }
}

/**
 * Scans the database for any users without a linked profile and auto-provisions them.
 * Safe, idempotent, and non-blocking for background startup synchronization.
 */
async function syncExistingUsersProfiles() {
  try {
    const usersWithoutProfile = await User.aggregate([
      { $lookup: { from: 'profiles', localField: '_id', foreignField: 'user', as: 'p' } },
      { $match: { p: { $size: 0 } } },
      { $project: { _id: 1, username: 1, email: 1, role: 1 } },
    ]);

    if (usersWithoutProfile.length > 0) {
      logger.info(`[PROFILE SYNC] Found ${usersWithoutProfile.length} user(s) without a profile. Synchronizing...`);
      for (const u of usersWithoutProfile) {
        await ensureProfile(u, { reason: 'startup database synchronization' }).catch((err) => {
          logger.error({ err: err.message, userId: String(u._id) }, '[PROFILE SYNC] Failed to provision profile for user');
        });
      }
      logger.info('[PROFILE SYNC] Database profile synchronization complete.');
    }
  } catch (err) {
    logger.error({ err: err.message }, '[PROFILE SYNC] Profile synchronization encountered an error');
  }
}

module.exports = {
  ensureProfile,
  ensureProfileSafe,
  buildDefaultProfile,
  buildRegistrationProfile,
  syncExistingUsersProfiles,
};
