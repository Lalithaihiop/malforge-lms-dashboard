const { validationResult } = require('express-validator');
const Profile = require('../models/Profile');
const User = require('../models/User');
const Card = require('../models/Card');
const logAudit = require('../utils/logAudit');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/AppError');
const { ensureProfile } = require('../utils/profileProvisioning');

/**
 * Helper to ensure a profile exists for the given user, creating a safe default if missing.
 *
 * CRIT-05 fix: This fallback must NOT provision any enrolledTracks.
 * Uses atomic findOneAndUpdate with $setOnInsert via ensureProfile to guarantee
 * idempotency, eliminate duplicate key race conditions, and prevent privilege escalation.
 */
async function getOrCreateProfile(user, opts = {}) {
  const { profile } = await ensureProfile(user, opts);
  return profile;
}

/**
 * Computes granular LMS stats per course (Windows, Android) and overall.
 */
async function computeUserCourseStats(user, profile) {
  const [
    winTotal, winModules, winProjects,
    andTotal, andModules, andProjects,
  ] = await Promise.all([
    Card.countDocuments({ courseId: 'windows' }),
    Card.countDocuments({ courseId: 'windows', section: 'modules' }),
    Card.countDocuments({ courseId: 'windows', section: 'projects' }),
    Card.countDocuments({ courseId: 'android' }),
    Card.countDocuments({ courseId: 'android', section: 'modules' }),
    Card.countDocuments({ courseId: 'android', section: 'projects' }),
  ]);

  const completedCardIds = user.completedCards || [];
  const completedCardsList = completedCardIds.length > 0
    ? await Card.find({ _id: { $in: completedCardIds } })
      .select('title section complexity serialNumber courseId')
      .lean()
    : [];

  const winCompleted = completedCardsList.filter((c) => (c.courseId || 'windows') === 'windows');
  const andCompleted = completedCardsList.filter((c) => c.courseId === 'android');

  const winProgress = winTotal > 0 ? Math.round((winCompleted.length / winTotal) * 100) : 0;
  const andProgress = andTotal > 0 ? Math.round((andCompleted.length / andTotal) * 100) : 0;

  const totalCards = winTotal + andTotal;
  const overallProgress = totalCards > 0 ? Math.round((completedCardsList.length / totalCards) * 100) : 0;

  return {
    windows: {
      totalCards: winTotal,
      moduleCards: winModules,
      projectCards: winProjects,
      completedTotal: winCompleted.length,
      completedModules: winCompleted.filter((c) => c.section === 'modules').length,
      completedProjects: winCompleted.filter((c) => c.section === 'projects').length,
      progressPercentage: winProgress,
      completedCards: winCompleted,
    },
    android: {
      totalCards: andTotal,
      moduleCards: andModules,
      projectCards: andProjects,
      completedTotal: andCompleted.length,
      completedModules: andCompleted.filter((c) => c.section === 'modules').length,
      completedProjects: andCompleted.filter((c) => c.section === 'projects').length,
      progressPercentage: andProgress,
      completedCards: andCompleted,
    },
    overall: {
      totalCards,
      completedTotal: completedCardsList.length,
      progressPercentage: overallProgress,
      completedCards: completedCardsList,
    },
    // Backward compatibility defaults
    totalCards: winTotal,
    moduleCards: winModules,
    projectCards: winProjects,
    completedTotal: winCompleted.length,
    completedModules: winCompleted.filter((c) => c.section === 'modules').length,
    completedProjects: winCompleted.filter((c) => c.section === 'projects').length,
    progressPercentage: winProgress,
    completedCards: completedCardsList,
    certifications: profile.certifications || [],
  };
}

// ═══════════════════════════════════════════════════════════
// MED-05: CUSTOM FIELDS SANITIZER
// Prevents prototype pollution, NoSQL injection, and unbounded document growth
// ═══════════════════════════════════════════════════════════
const MAX_CUSTOM_FIELDS = 20;
const MAX_CUSTOM_FIELD_KEY_LENGTH = 40;
const MAX_CUSTOM_FIELD_VALUE_LENGTH = 500;
const ALLOWED_KEY_REGEX = /^[a-zA-Z0-9_]{1,40}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Sanitizes customFields map input:
 * - Maximum 20 custom fields total
 * - Keys must match /^[a-zA-Z0-9_]{1,40}$/
 * - Values must be primitives (string, finite number, boolean) or null to delete
 * - String values max 500 characters
 */
function sanitizeCustomFields(customFields, existingMap) {
  if (
    typeof customFields !== 'object' ||
    customFields === null ||
    Array.isArray(customFields) ||
    Object.getPrototypeOf(customFields) !== Object.prototype
  ) {
    throw new AppError('customFields must be a valid key-value object', 400);
  }

  const existingKeys = existingMap instanceof Map ? Array.from(existingMap.keys()) : Object.keys(existingMap || {});
  const futureKeys = new Set(existingKeys);
  const updates = [];

  const propNames = Object.getOwnPropertyNames(customFields);
  for (const rawKey of propNames) {
    const key = String(rawKey).trim();
    if (!key || !ALLOWED_KEY_REGEX.test(key) || FORBIDDEN_KEYS.has(key)) {
      throw new AppError(
        `Invalid custom field key "${key}". Keys must be alphanumeric/underscores (max ${MAX_CUSTOM_FIELD_KEY_LENGTH} chars).`,
        400
      );
    }

    const val = customFields[rawKey];
    if (val === null) {
      futureKeys.delete(key);
      updates.push({ action: 'delete', key });
      continue;
    }

    futureKeys.add(key);

    const valType = typeof val;
    if (valType === 'string') {
      if (val.length > MAX_CUSTOM_FIELD_VALUE_LENGTH) {
        throw new AppError(
          `Custom field "${key}" value exceeds maximum allowed length of ${MAX_CUSTOM_FIELD_VALUE_LENGTH} characters.`,
          400
        );
      }
      updates.push({ action: 'set', key, val: val.trim() });
    } else if (valType === 'number') {
      if (!Number.isFinite(val)) {
        throw new AppError(`Custom field "${key}" must be a finite number.`, 400);
      }
      updates.push({ action: 'set', key, val });
    } else if (valType === 'boolean') {
      updates.push({ action: 'set', key, val });
    } else {
      throw new AppError(
        `Invalid value type for custom field "${key}". Only strings, numbers, and booleans are permitted.`,
        400
      );
    }
  }

  if (futureKeys.size > MAX_CUSTOM_FIELDS) {
    throw new AppError(`Total custom fields cannot exceed ${MAX_CUSTOM_FIELDS}.`, 400);
  }

  return updates;
}

/**
 * GET /api/profile/me
 * Retrieves current authenticated user's profile and dynamic course statistics.
 */
exports.getMyProfile = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user._id)
    .select('-password -twoFactorSecret -pendingTwoFactorSecret -backupCodes')
    .lean();

  if (!user) {
    return next(new AppError('User not found', 404));
  }

  const profile = await getOrCreateProfile(user);
  const courseStats = await computeUserCourseStats(user, profile);

  return res.json({
    status: 'success',
    profile,
    user: {
      id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      activatedAt: user.activatedAt,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      lastLoginIp: user.lastLoginIp,
      loginCount: user.loginCount,
      twoFactorEnabled: user.twoFactorEnabled,
    },
    courseStats,
  });
});

/**
 * PATCH /api/profile/me
 * Updates editable fields in the user's profile.
 */
exports.updateMyProfile = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const profile = await getOrCreateProfile(req.user, {
    req,
    actor: req.user,
    reason: 'self-service updateMyProfile',
  });

  const {
    fullName,
    headline,
    bio,
    dateOfBirth,
    avatar,
    contact,
    preferences,
    customFields,
  } = req.body;

  if (fullName !== undefined) profile.fullName = fullName.trim();
  if (headline !== undefined) profile.headline = headline.trim();
  if (bio !== undefined) profile.bio = bio.trim();
  if (dateOfBirth !== undefined) profile.dateOfBirth = dateOfBirth ? new Date(dateOfBirth) : null;
  if (avatar !== undefined) profile.avatar = avatar.trim();

  if (contact && typeof contact === 'object') {
    if (contact.email !== undefined) profile.contact.email = contact.email.trim().toLowerCase();
    if (contact.phone !== undefined) profile.contact.phone = contact.phone.trim();
    if (contact.country !== undefined) profile.contact.country = contact.country.trim();
    if (contact.location !== undefined) profile.contact.location = contact.location.trim();
    if (contact.organization !== undefined) profile.contact.organization = contact.organization.trim();
    if (contact.website !== undefined) profile.contact.website = contact.website.trim();
    if (contact.github !== undefined) profile.contact.github = contact.github.trim();
    if (contact.linkedin !== undefined) profile.contact.linkedin = contact.linkedin.trim();
    if (contact.discord !== undefined) profile.contact.discord = contact.discord.trim();
    if (contact.twitter !== undefined) profile.contact.twitter = contact.twitter.trim();
  }

  if (preferences && typeof preferences === 'object') {
    if (preferences.theme !== undefined) profile.preferences.theme = preferences.theme;
    if (preferences.emailNotifications !== undefined) profile.preferences.emailNotifications = Boolean(preferences.emailNotifications);
    if (preferences.securityAlerts !== undefined) profile.preferences.securityAlerts = Boolean(preferences.securityAlerts);
    if (preferences.newsletter !== undefined) profile.preferences.newsletter = Boolean(preferences.newsletter);
    if (preferences.preferredLanguage !== undefined) profile.preferences.preferredLanguage = preferences.preferredLanguage;
    if (preferences.experienceLevel !== undefined) profile.preferences.experienceLevel = preferences.experienceLevel;
  }

  // MED-05: Strict customFields sanitization
  if (customFields !== undefined) {
    const updates = sanitizeCustomFields(customFields, profile.customFields);
    for (const item of updates) {
      if (item.action === 'delete') {
        profile.customFields.delete(item.key);
      } else {
        profile.customFields.set(item.key, item.val);
      }
    }
  }

  await profile.save();

  await logAudit({
    action: 'PROFILE_UPDATED',
    req,
    actor: req.user,
    target: req.user.email,
    details: `Profile updated by ${req.user.username}`,
  });

  return res.json({
    status: 'success',
    message: 'Profile updated successfully',
    profile,
  });
});

/**
 * GET /api/profile/user/:id
 * Admin endpoint to view any user's profile and course access.
 */
exports.getUserProfile = catchAsync(async (req, res, next) => {
  const targetUser = await User.findById(req.params.id)
    .select('-password -twoFactorSecret -pendingTwoFactorSecret -backupCodes')
    .lean();

  if (!targetUser) {
    return next(new AppError('User not found', 404));
  }

  const profile = await getOrCreateProfile(targetUser, {
    req,
    actor: req.user,
    reason: 'admin inspect user profile',
  });

  // Compute live LMS course stats for target user
  const [totalCards, moduleCards, projectCards] = await Promise.all([
    Card.countDocuments({}),
    Card.countDocuments({ section: 'modules' }),
    Card.countDocuments({ section: 'projects' }),
  ]);

  const courseStats = await computeUserCourseStats(targetUser, profile);

  return res.json({
    status: 'success',
    profile,
    user: {
      id: targetUser._id,
      username: targetUser.username,
      email: targetUser.email,
      role: targetUser.role,
      isActive: targetUser.isActive,
      activatedAt: targetUser.activatedAt,
      createdAt: targetUser.createdAt,
      lastLoginAt: targetUser.lastLoginAt,
      lastLoginIp: targetUser.lastLoginIp,
      loginCount: targetUser.loginCount,
      twoFactorEnabled: targetUser.twoFactorEnabled,
      adminNotes: targetUser.adminNotes || '',
    },
    courseStats,
  });
});

/**
 * PATCH /api/profile/user/:id/courses
 * Admin endpoint to grant, revoke, or modify course access/tracks for a user.
 */
exports.adminUpdateUserCourses = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const targetUser = await User.findById(req.params.id);
  if (!targetUser) {
    return next(new AppError('User not found', 404));
  }

  const profile = await getOrCreateProfile(targetUser, {
    req,
    actor: req.user,
    reason: 'admin update user courses',
  });

  const { enrolledTracks } = req.body;
  if (!Array.isArray(enrolledTracks)) {
    return next(new AppError('enrolledTracks must be an array', 400));
  }

  const validCourses = new Set(['windows', 'android']);
  const validStatuses = new Set(['Active', 'In Progress', 'Completed', 'Paused']);
  const validLevels = new Set(['Fundamentals', 'Intermediate', 'Advanced', 'Expert']);

  const sanitizedTracks = [];
  for (const t of enrolledTracks) {
    if (!t || typeof t !== 'object') {
      return next(new AppError('Each enrolled track must be an object', 400));
    }
    const trackId = String(t.trackId || '').trim();
    if (!trackId || trackId.length > 50) {
      return next(new AppError('Each enrolled track must specify a valid trackId (up to 50 chars)', 400));
    }
    const courseId = String(t.courseId || '').trim().toLowerCase();
    if (!validCourses.has(courseId)) {
      return next(new AppError(`Invalid courseId "${t.courseId}". Allowed: windows, android`, 400));
    }
    const title = String(t.title || `${courseId.toUpperCase()} Security Track`).trim().slice(0, 150);
    const description = String(t.description || '').trim().slice(0, 500);
    const status = validStatuses.has(t.status) ? t.status : 'Active';
    const level = validLevels.has(t.level) ? t.level : 'Intermediate';
    const enrolledAt = t.enrolledAt ? new Date(t.enrolledAt) : new Date();

    sanitizedTracks.push({
      trackId,
      courseId,
      title,
      description,
      status,
      level,
      enrolledAt: isNaN(enrolledAt.getTime()) ? new Date() : enrolledAt,
    });
  }

  profile.enrolledTracks = sanitizedTracks;
  await profile.save();

  await logAudit({
    action: 'PROFILE_UPDATED',
    req,
    actor: req.user,
    target: targetUser.email,
    details: `Admin ${req.user.username} updated course access tracks for ${targetUser.username}`,
  });

  return res.json({
    status: 'success',
    message: `Course access updated for ${targetUser.username}`,
    enrolledTracks: profile.enrolledTracks,
  });
});

/**
 * PATCH /api/profile/user/:id
 * Admin endpoint to update any user's profile details.
 */
exports.adminUpdateUserProfile = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const targetUser = await User.findById(req.params.id);
  if (!targetUser) {
    return next(new AppError('User not found', 404));
  }

  const profile = await getOrCreateProfile(targetUser, {
    req,
    actor: req.user,
    reason: 'admin update user profile',
  });

  const {
    fullName,
    headline,
    bio,
    avatar,
    contact,
    preferences,
    adminNotes,
    customFields,
  } = req.body;

  if (fullName !== undefined) profile.fullName = fullName.trim();
  if (headline !== undefined) profile.headline = headline.trim();
  if (bio !== undefined) profile.bio = bio.trim();
  if (avatar !== undefined) profile.avatar = avatar.trim();

  if (contact && typeof contact === 'object') {
    if (contact.phone !== undefined) profile.contact.phone = contact.phone.trim();
    if (contact.location !== undefined) profile.contact.location = contact.location.trim();
    if (contact.organization !== undefined) profile.contact.organization = contact.organization.trim();
    if (contact.website !== undefined) profile.contact.website = contact.website.trim();
    if (contact.github !== undefined) profile.contact.github = contact.github.trim();
    if (contact.linkedin !== undefined) profile.contact.linkedin = contact.linkedin.trim();
    if (contact.discord !== undefined) profile.contact.discord = contact.discord.trim();
    if (contact.twitter !== undefined) profile.contact.twitter = contact.twitter.trim();
  }

  if (preferences && typeof preferences === 'object') {
    if (preferences.preferredLanguage !== undefined) profile.preferences.preferredLanguage = preferences.preferredLanguage;
    if (preferences.experienceLevel !== undefined) profile.preferences.experienceLevel = preferences.experienceLevel;
  }

  if (adminNotes !== undefined) {
    targetUser.adminNotes = adminNotes;
    await targetUser.save();
  }

  // MED-05: Strict customFields sanitization for admin updates
  if (customFields !== undefined) {
    const updates = sanitizeCustomFields(customFields, profile.customFields);
    for (const item of updates) {
      if (item.action === 'delete') {
        profile.customFields.delete(item.key);
      } else {
        profile.customFields.set(item.key, item.val);
      }
    }
  }

  await profile.save();

  await logAudit({
    action: 'PROFILE_UPDATED',
    req,
    actor: req.user,
    target: targetUser.email,
    details: `Admin ${req.user.username} modified profile details for ${targetUser.username}`,
  });

  return res.json({
    status: 'success',
    message: `Profile updated for ${targetUser.username}`,
    profile,
    adminNotes: targetUser.adminNotes,
  });
});
