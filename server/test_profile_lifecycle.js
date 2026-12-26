'use strict';
require('dotenv').config();
const http = require('http');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const { authenticator } = require('otplib');

authenticator.options = { window: 1, algorithm: 'sha1' };

const User = require('./models/User');
const Profile = require('./models/Profile');
const InviteCode = require('./models/InviteCode');
const AuditLog = require('./models/AuditLog');
const Course = require('./models/Course');
const Card = require('./models/Card');

const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const courseRoutes = require('./routes/courses');
const adminRoutes = require('./routes/admin');
const globalErrorHandler = require('./middleware/errorHandler');
const { encryptMfaSecret } = require('./utils/mfaCrypto');
const { syncExistingUsersProfiles } = require('./utils/profileProvisioning');

let passedCount = 0;
let failedCount = 0;

function assert(condition, message, details = '') {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passedCount++;
  } else {
    console.error(`  ❌ FAIL: ${message} ${details ? '— ' + details : ''}`);
    failedCount++;
  }
}

// ── Express Test Server ─────────────────────────────────────────────────────
let server = null;
let baseUrl = '';

function setupServer() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/courses', courseRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(globalErrorHandler);

  return new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
}

function teardownServer() {
  return new Promise((resolve) => {
    if (server) {
      server.close(() => resolve());
    } else {
      resolve();
    }
  });
}

// HTTP request helper using native fetch
async function apiRequest(endpoint, { method = 'GET', body, headers = {}, token, cookie } = {}) {
  const reqHeaders = { 'Content-Type': 'application/json', ...headers };
  if (token) reqHeaders['Authorization'] = `Bearer ${token}`;
  if (cookie) reqHeaders['Cookie'] = cookie;

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: reqHeaders,
    body: body ? JSON.stringify(body) : undefined,
  });

  let data = null;
  const rawText = await res.text();
  try {
    data = JSON.parse(rawText);
  } catch {
    data = rawText;
  }

  // Extract set-cookie if present
  const setCookie = res.headers.get('set-cookie');
  let sessionCookie = null;
  if (setCookie) {
    const match = setCookie.match(/token=([^;]+)/);
    if (match) sessionCookie = `token=${match[1]}`;
  }

  return { status: res.status, data, sessionCookie, headers: res.headers };
}

// ── Main Lifecycle Test Suite ────────────────────────────────────────────────
(async () => {
  console.log('\n' + '═'.repeat(79));
  console.log('🧪 MALFORGE LMS — USER REGISTRATION, AUTH & PROFILE LIFECYCLE TEST SUITE');
  console.log('═'.repeat(79) + '\n');

  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB.');
  await setupServer();
  console.log(`Ephemeral test HTTP server running at ${baseUrl}\n`);

  const runId = crypto.randomBytes(4).toString('hex');
  const adminEmail = `admin-prof-${runId}@malforge.io`;
  const adminPassword = 'AdminPassword123!@#';

  let adminUser = null;
  let adminSessionCookie = null;

  try {
    // ═════════════════════════════════════════════════════════════════════════
    // 0. SEED ADMIN USER & GET ADMIN SESSION
    // ═════════════════════════════════════════════════════════════════════════
    const adminMfaSecret = 'HX3224WNJ6GA5E6H';
    adminUser = await User.create({
      username: `admin_prof_${runId}`,
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
      isActive: true,
      twoFactorEnabled: true,
      twoFactorSecret: encryptMfaSecret(adminMfaSecret),
      activatedAt: new Date(),
    });

    // Login as Admin
    const adminLoginRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: adminEmail, password: adminPassword },
    });
    assert(adminLoginRes.status === 200, 'Admin login succeeded');
    assert(adminLoginRes.data.mfaRequired === true, 'Admin login returned mfaRequired');

    const adminTotp = authenticator.generate(adminMfaSecret);
    const adminMfaRes = await apiRequest('/api/auth/mfa/verify', {
      method: 'POST',
      token: adminLoginRes.data.tempToken,
      body: { code: adminTotp },
    });
    assert(adminMfaRes.status === 200, 'Admin MFA verification succeeded');
    adminSessionCookie = adminMfaRes.sessionCookie;
    assert(!!adminSessionCookie, 'Admin session cookie issued');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 1: NEW USER REGISTRATION WITH SPECIFIC COURSE TRACKS (WIN / BOTH)
    // ═════════════════════════════════════════════════════════════════════════
    console.log('─'.repeat(77));
    console.log('📌 FLOW 1: Registration Flow & Authoritative Profile Provisioning');
    console.log('─'.repeat(77));

    // 1A. Register user for Windows course
    const winStudentEmail = `winstudent-${runId}@malforge.io`;
    const winStudentUsername = `winstudent_${runId}`;
    const studentPassword = 'StudentPassword123!@#';

    const winInviteRes = await apiRequest('/api/auth/invites/generate', {
      method: 'POST',
      cookie: adminSessionCookie,
      body: { email: winStudentEmail, courseId: 'windows' },
    });
    assert(winInviteRes.status === 201, 'Admin generated Windows invite with 201');
    const winInviteCode = winInviteRes.data.code;

    const winRegRes = await apiRequest('/api/auth/register-invite', {
      method: 'POST',
      body: { code: winInviteCode, username: winStudentUsername, password: studentPassword },
    });
    assert(winRegRes.status === 201, 'Registration with Windows invite succeeded (201)');

    const winUser = await User.findOne({ email: winStudentEmail });
    assert(!!winUser, 'User document exists in MongoDB');
    assert(winUser.isActive === false, 'Newly registered user is inactive pending admin activation');

    // Check Profile document in MongoDB
    const winProfiles = await Profile.find({ user: winUser._id });
    assert(winProfiles.length === 1, 'Exactly one Profile document exists in DB for new user');
    const winProfile = winProfiles[0];
    assert(winProfile.fullName === winStudentUsername, 'Profile fullName matches username');
    assert(winProfile.avatar.includes(encodeURIComponent(winStudentUsername)), 'Profile avatar initialized with user seed');
    assert(winProfile.enrolledTracks.length === 1, 'Profile has exactly 1 enrolled track');
    assert(winProfile.enrolledTracks[0].courseId === 'windows', 'Enrolled track is windows as specified by invite');
    assert(winProfile.enrolledTracks[0].trackId === 'WIN-OFFSEC-01', 'Enrolled trackId is WIN-OFFSEC-01');
    assert(winProfile.preferences.preferredLanguage === 'C/C++', 'Windows student default language is C/C++');

    // 1B. Register user for Both Windows & Android courses
    const dualStudentEmail = `dualstudent-${runId}@malforge.io`;
    const dualStudentUsername = `dualstudent_${runId}`;

    const dualInviteRes = await apiRequest('/api/auth/invites/generate', {
      method: 'POST',
      cookie: adminSessionCookie,
      body: { email: dualStudentEmail, courseId: 'both' },
    });
    assert(dualInviteRes.status === 201, 'Admin generated "both" courses invite with 201');
    const dualInviteCode = dualInviteRes.data.code;

    const dualRegRes = await apiRequest('/api/auth/register-invite', {
      method: 'POST',
      body: { code: dualInviteCode, username: dualStudentUsername, password: studentPassword },
    });
    assert(dualRegRes.status === 201, 'Registration with dual invite succeeded (201)');

    const dualUser = await User.findOne({ email: dualStudentEmail });
    const dualProfiles = await Profile.find({ user: dualUser._id });
    assert(dualProfiles.length === 1, 'Dual student has exactly 1 Profile document');
    const dualProfile = dualProfiles[0];
    assert(dualProfile.enrolledTracks.length === 2, 'Dual student profile has both course tracks enrolled');
    const trackCourses = dualProfile.enrolledTracks.map(t => t.courseId).sort();
    assert(trackCourses[0] === 'android' && trackCourses[1] === 'windows', 'Enrolled courses are android and windows');
    assert(dualProfile.preferences.preferredLanguage === 'Java/Kotlin', 'Dual student default language is Java/Kotlin');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 2: REGISTRATION ATOMICITY & ROLLBACK INTEGRITY
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n' + '─'.repeat(77));
    console.log('📌 FLOW 2: Registration Atomicity & Compensating Rollback');
    console.log('─'.repeat(77));

    const rollbackEmail = `rollback-${runId}@malforge.io`;
    const rollbackInviteRes = await apiRequest('/api/auth/invites/generate', {
      method: 'POST',
      cookie: adminSessionCookie,
      body: { email: rollbackEmail, courseId: 'windows' },
    });
    const rollbackInviteCode = rollbackInviteRes.data.code;

    // Attempt registration with existing username (duplicate collision)
    const collisionRes = await apiRequest('/api/auth/register-invite', {
      method: 'POST',
      body: { code: rollbackInviteCode, username: winStudentUsername, password: studentPassword },
    });
    assert(collisionRes.status === 409, 'Duplicate username rejected with 409 Conflict');

    // Verify User was rolled back and no orphan Profile was created
    const orphanUser = await User.findOne({ email: rollbackEmail });
    assert(!orphanUser, 'No User document created on registration failure');
    const orphanProfiles = await Profile.find({ fullName: winStudentUsername });
    assert(orphanProfiles.length === 1, 'No duplicate or orphan profile created on collision');

    // Verify invite was rolled back to used: false
    const restoredInvite = await InviteCode.findOne({ code: rollbackInviteCode });
    assert(restoredInvite.used === false, 'Invite was restored to used: false on failure');

    // Replay registration with unique username succeeds
    const uniqueUsername = `rollback_ok_${runId}`;
    const replayRes = await apiRequest('/api/auth/register-invite', {
      method: 'POST',
      body: { code: rollbackInviteCode, username: uniqueUsername, password: studentPassword },
    });
    assert(replayRes.status === 201, 'Replay registration with restored invite succeeded (201)');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 3: EXISTING USER FIRST LOGIN / LAZY AUTO-HEALING (NO ORPHANS)
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n' + '─'.repeat(77));
    console.log('📌 FLOW 3: Existing User Login & Safe Profile Auto-Healing');
    console.log('─'.repeat(77));

    // Create a legacy user directly in DB without a profile
    const legacyEmail = `legacy-${runId}@malforge.io`;
    const legacyUsername = `legacy_${runId}`;
    const legacyUser = await User.create({
      username: legacyUsername,
      email: legacyEmail,
      password: studentPassword,
      role: 'user',
      isActive: true,
      twoFactorEnabled: false,
    });

    const preProfileCount = await Profile.countDocuments({ user: legacyUser._id });
    assert(preProfileCount === 0, 'Legacy user initially has NO profile in DB');

    // Step 1: Login
    const legacyLoginRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: legacyEmail, password: studentPassword },
    });
    assert(legacyLoginRes.status === 200, 'Legacy user login succeeds');
    assert(legacyLoginRes.data.mfaSetupRequired === true, 'Legacy user required to set up MFA');
    const legacyTempToken = legacyLoginRes.data.tempToken;

    // Step 2: MFA Setup
    const legacySetupRes = await apiRequest('/api/auth/mfa/setup', {
      method: 'POST',
      token: legacyTempToken,
    });
    assert(legacySetupRes.status === 200, 'Legacy user MFA setup succeeds');
    const legacyTotpSecret = legacySetupRes.data.secret;

    // Step 3: MFA Verify (Triggers ensureProfileSafe)
    const legacyTotp = authenticator.generate(legacyTotpSecret);
    const legacyVerifyRes = await apiRequest('/api/auth/mfa/verify', {
      method: 'POST',
      token: legacyTempToken,
      body: { code: legacyTotp },
    });
    assert(legacyVerifyRes.status === 200, 'Legacy user MFA verification succeeds');
    const legacySessionCookie = legacyVerifyRes.sessionCookie;
    assert(!!legacySessionCookie, 'Legacy user received session cookie');

    // Check DB: profile must have been auto-healed safely
    const healedProfiles = await Profile.find({ user: legacyUser._id });
    assert(healedProfiles.length === 1, 'Exactly one Profile auto-provisioned during login');
    const healedProfile = healedProfiles[0];
    assert(healedProfile.fullName === legacyUsername, 'Healed profile has correct username');
    // CRIT-05: Fallback profile must NEVER grant courses
    assert(healedProfile.enrolledTracks.length === 0, 'CRIT-05: Auto-provisioned profile has NO enrolled tracks (no privilege escalation)');
    assert(legacyVerifyRes.data.user.enrolledCourses.length === 0, 'Login response enrolledCourses is empty');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 4: HIGH-CONCURRENCY RACE CONDITION RESILIENCE (10 PARALLEL REQS)
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n' + '─'.repeat(77));
    console.log('📌 FLOW 4: Concurrent Requests & Race Condition Resilience');
    console.log('─'.repeat(77));

    // Create another user without a profile
    const raceEmail = `race-${runId}@malforge.io`;
    const raceUsername = `race_${runId}`;
    const raceUser = await User.create({
      username: raceUsername,
      email: raceEmail,
      password: studentPassword,
      role: 'user',
      isActive: true,
      twoFactorEnabled: true,
      twoFactorSecret: encryptMfaSecret('HX3224WNJ6GA5E6H'),
    });

    // Create session token directly
    const raceToken = jwt.sign(
      { id: raceUser._id, v: raceUser.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const raceCookie = `token=${raceToken}`;

    assert((await Profile.countDocuments({ user: raceUser._id })) === 0, 'Race user initially has NO profile');

    // Send 10 simultaneous concurrent requests to /api/profile/me
    console.log('  Firing 10 concurrent requests to /api/profile/me...');
    const concurrentRequests = Array.from({ length: 10 }, () =>
      apiRequest('/api/profile/me', { cookie: raceCookie })
    );

    const raceResponses = await Promise.all(concurrentRequests);

    // Verify all 10 requests returned 200 OK without E11000 duplicate key errors
    const all200 = raceResponses.every(r => r.status === 200);
    assert(all200, 'All 10 concurrent requests returned 200 OK (0 crashed, 0 duplicate key errors)');

    // Verify in MongoDB that EXACTLY 1 profile was created
    const raceProfilesInDb = await Profile.find({ user: raceUser._id });
    assert(raceProfilesInDb.length === 1, 'EXACTLY 1 Profile exists in database despite 10 simultaneous creates');

    // Verify all 10 responses returned the exact same profile ID
    const returnedIds = raceResponses.map(r => r.data.profile._id.toString());
    const uniqueIds = new Set(returnedIds);
    assert(uniqueIds.size === 1, 'All 10 concurrent responses returned the identical profile _id');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 5: IDEMPOTENCY & PROTECTION OF USER CUSTOMIZATIONS
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n' + '─'.repeat(77));
    console.log('📌 FLOW 5: Idempotency & Immutability of User Customizations');
    console.log('─'.repeat(77));

    // Update the race user's profile with custom information
    const updateRes = await apiRequest('/api/profile/me', {
      method: 'PATCH',
      cookie: raceCookie,
      body: {
        bio: 'Custom security researcher bio that must NOT be overwritten',
        headline: 'Lead Windows Exploit Dev',
        contact: {
          phone: '+1-555-0199',
          website: 'https://security.example.com',
          github: 'researcher1337',
        },
        preferences: {
          theme: 'dark',
          preferredLanguage: 'Rust',
          experienceLevel: 'Red Teamer',
        },
        customFields: {
          custom_badge: 'Gold Level 1',
          clearance: 'Secret',
        },
      },
    });
    assert(updateRes.status === 200, 'Profile custom fields updated successfully');

    // Now simulate repeated logins, /auth/me checks, and /profile/me calls
    for (let i = 0; i < 3; i++) {
      // 1. Session verification (/api/auth/me)
      const authMeRes = await apiRequest('/api/auth/me', { cookie: raceCookie });
      assert(authMeRes.status === 200, `Iteration ${i + 1}: /api/auth/me succeeded`);

      // 2. Profile fetch (/api/profile/me)
      const profMeRes = await apiRequest('/api/profile/me', { cookie: raceCookie });
      assert(profMeRes.status === 200, `Iteration ${i + 1}: /api/profile/me succeeded`);
    }

    // Verify in MongoDB that user custom fields were NEVER wiped or overwritten by $setOnInsert
    const preservedProfile = await Profile.findOne({ user: raceUser._id });
    assert(preservedProfile.bio === 'Custom security researcher bio that must NOT be overwritten', 'Bio preserved untouched');
    assert(preservedProfile.headline === 'Lead Windows Exploit Dev', 'Headline preserved untouched');
    assert(preservedProfile.contact.phone === '+1-555-0199', 'Phone preserved untouched');
    assert(preservedProfile.contact.website === 'https://security.example.com', 'Website preserved untouched');
    assert(preservedProfile.preferences.preferredLanguage === 'Rust', 'Preferred language preserved untouched');
    assert(preservedProfile.preferences.experienceLevel === 'Red Teamer', 'Experience level preserved untouched');
    assert(preservedProfile.customFields.get('custom_badge') === 'Gold Level 1', 'customFields map entry preserved untouched');
    assert((await Profile.countDocuments({ user: raceUser._id })) === 1, 'Still exactly 1 Profile document in DB');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 6: COURSE ACCESS SECURITY & ADMIN COURSE MANAGEMENT
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n' + '─'.repeat(77));
    console.log('📌 FLOW 6: Course Access Security & Admin Course Assignment');
    console.log('─'.repeat(77));

    // Race user has no enrolled tracks. Try to access Windows course cards
    const unauthCourseRes = await apiRequest('/api/courses/windows', { cookie: raceCookie });
    assert(unauthCourseRes.status === 200, 'Course details endpoint is accessible');
    assert(unauthCourseRes.data.isEnrolled === false, 'isEnrolled is correctly reported as false');

    // Admin updates user course tracks via PATCH /api/profile/user/:id/courses
    const grantTrackRes = await apiRequest(`/api/profile/user/${raceUser._id}/courses`, {
      method: 'PATCH',
      cookie: adminSessionCookie,
      body: {
        enrolledTracks: [
          {
            trackId: 'WIN-OFFSEC-01',
            courseId: 'windows',
            title: 'Windows Offensive Security',
            status: 'Active',
            level: 'Intermediate',
          },
        ],
      },
    });
    assert(grantTrackRes.status === 200, 'Admin granted Windows course track (200 OK)');
    assert(grantTrackRes.data.enrolledTracks.length === 1, 'Response confirms 1 enrolled track');

    // Now user should be enrolled in windows
    const authCourseRes = await apiRequest('/api/courses/windows', { cookie: raceCookie });
    assert(authCourseRes.data.isEnrolled === true, 'User is now enrolled in Windows course');

    // Test rejection of invalid track payload
    const invalidTrackRes = await apiRequest(`/api/profile/user/${raceUser._id}/courses`, {
      method: 'PATCH',
      cookie: adminSessionCookie,
      body: {
        enrolledTracks: [
          {
            trackId: 'INVALID',
            courseId: 'linux_unsupported', // Invalid course
            status: 'Active',
          },
        ],
      },
    });
    assert(invalidTrackRes.status === 400, 'Invalid courseId in track payload rejected with 400');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 7: IDOR PROTECTION & ACCESS CONTROL
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n' + '─'.repeat(77));
    console.log('📌 FLOW 7: IDOR Protection & Authorization');
    console.log('─'.repeat(77));

    // Regular user attempts to inspect another user's profile
    const idorViewRes = await apiRequest(`/api/profile/user/${winUser._id}`, {
      cookie: raceCookie,
    });
    assert(idorViewRes.status === 403, 'Regular user accessing another profile rejected with 403 Forbidden');

    // Regular user attempts to edit another user's profile
    const idorEditRes = await apiRequest(`/api/profile/user/${winUser._id}`, {
      method: 'PATCH',
      cookie: raceCookie,
      body: { bio: 'Hacked by IDOR' },
    });
    assert(idorEditRes.status === 403, 'Regular user editing another profile rejected with 403 Forbidden');

    // Regular user attempts to grant courses to themselves or others
    const idorCourseRes = await apiRequest(`/api/profile/user/${raceUser._id}/courses`, {
      method: 'PATCH',
      cookie: raceCookie,
      body: { enrolledTracks: [{ trackId: 'WIN-OFFSEC-01', courseId: 'windows' }] },
    });
    assert(idorCourseRes.status === 403, 'Regular user updating courses rejected with 403 Forbidden');

    // Admin CAN view target user profile
    const adminViewRes = await apiRequest(`/api/profile/user/${raceUser._id}`, {
      cookie: adminSessionCookie,
    });
    assert(adminViewRes.status === 200, 'Admin can view target user profile');
    assert(adminViewRes.data.user.username === raceUsername, 'Target user profile data returned accurately');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 8: INPUT VALIDATION & SECURITY SANITIZATION
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n' + '─'.repeat(77));
    console.log('📌 FLOW 8: Input Validation & Security Sanitization');
    console.log('─'.repeat(77));

    // 8A. Dangerous avatar scheme (javascript:)
    const xssAvatarRes = await apiRequest('/api/profile/me', {
      method: 'PATCH',
      cookie: raceCookie,
      body: { avatar: 'javascript:alert(1)' },
    });
    assert(xssAvatarRes.status === 400, 'javascript: avatar scheme rejected with 400');

    // 8B. Excessive avatar length (> 2048 chars)
    const longAvatarRes = await apiRequest('/api/profile/me', {
      method: 'PATCH',
      cookie: raceCookie,
      body: { avatar: 'https://example.com/' + 'a'.repeat(2100) },
    });
    assert(longAvatarRes.status === 400, 'Avatar URL exceeding 2048 chars rejected with 400');

    // 8C. Dangerous website scheme (javascript:)
    const xssWebsiteRes = await apiRequest('/api/profile/me', {
      method: 'PATCH',
      cookie: raceCookie,
      body: { contact: { website: 'javascript:alert(document.domain)' } },
    });
    assert(xssWebsiteRes.status === 400, 'javascript: website scheme rejected with 400');

    // 8D. Prototype pollution in customFields
    const protoRes = await apiRequest('/api/profile/me', {
      method: 'PATCH',
      cookie: raceCookie,
      body: { customFields: { constructor: 'polluted' } },
    });
    assert(protoRes.status === 400, 'Prototype pollution key in customFields rejected with 400');

    // 8E. Valid safe avatar and website
    const safeUpdateRes = await apiRequest('/api/profile/me', {
      method: 'PATCH',
      cookie: raceCookie,
      body: {
        avatar: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=safe-seed',
        contact: { website: 'https://myresearch.io' },
      },
    });
    assert(safeUpdateRes.status === 200, 'Valid avatar and website accepted with 200 OK');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 9: USER DELETION CASCADE & ORPHAN PREVENTION
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n' + '─'.repeat(77));
    console.log('📌 FLOW 9: User Deletion Cascade & Orphan Prevention');
    console.log('─'.repeat(77));

    // Admin deletes the legacy user
    const deleteUserRes = await apiRequest(`/api/auth/users/${legacyUser._id}`, {
      method: 'DELETE',
      cookie: adminSessionCookie,
    });
    assert(deleteUserRes.status === 200, 'Admin deleted user (200 OK)');

    // Verify User is gone
    const deletedUserCheck = await User.findById(legacyUser._id);
    assert(!deletedUserCheck, 'User document deleted from MongoDB');

    // Verify Profile is also deleted (cascading cleanup)
    const deletedProfileCheck = await Profile.findOne({ user: legacyUser._id });
    assert(!deletedProfileCheck, 'Profile document cascaded and deleted (no orphan profile)');

    // ═════════════════════════════════════════════════════════════════════════
    // 📌 FLOW 10: COMPREHENSIVE DATABASE INTEGRITY SCAN
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n' + '─'.repeat(77));
    console.log('📌 FLOW 10: Full Database Profile-User Integrity Audit');
    console.log('─'.repeat(77));

    // Check unique index on Profile.user
    const profileIndexes = await Profile.collection.indexes();
    const userIndex = profileIndexes.find(i => i.key && i.key.user === 1);
    assert(!!userIndex && userIndex.unique === true, 'Unique index { user: 1 } exists and is active on profiles collection');

    // Check for duplicate profiles
    const duplicates = await Profile.aggregate([
      { $group: { _id: '$user', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ]);
    assert(duplicates.length === 0, 'Zero duplicate profiles found in entire database');

    // Check for orphan profiles (profile whose user does not exist)
    const orphans = await Profile.aggregate([
      { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'u' } },
      { $match: { u: { $size: 0 } } },
    ]);
    assert(orphans.length === 0, 'Zero orphan profiles found in entire database');

    // Check for users without a profile
    const usersWithoutProfile = await User.aggregate([
      { $lookup: { from: 'profiles', localField: '_id', foreignField: 'user', as: 'p' } },
      { $match: { p: { $size: 0 } } },
    ]);
    assert(usersWithoutProfile.length === 0, 'Zero users without profile found in entire database');

    const totalUsers = await User.countDocuments();
    const totalProfiles = await Profile.countDocuments();
    assert(totalUsers === totalProfiles, `Exact 1:1 parity verified: totalUsers (${totalUsers}) === totalProfiles (${totalProfiles})`);

    // Clean up created test entities
    await User.deleteMany({ email: new RegExp(runId) });
    await Profile.deleteMany({ fullName: new RegExp(runId) });
    await InviteCode.deleteMany({ email: new RegExp(runId) });

  } catch (err) {
    console.error('💥 UNHANDLED TEST EXCEPTION:', err);
    failedCount++;
  } finally {
    await teardownServer();
    await mongoose.disconnect();

    console.log('\n' + '═'.repeat(79));
    console.log(`📊 FINAL RESULTS: ${passedCount} PASSED | ${failedCount} FAILED`);
    console.log('═'.repeat(79) + '\n');

    if (failedCount > 0) {
      process.exit(1);
    } else {
      console.log('🏆 USER REGISTRATION, AUTH & PROFILE LIFECYCLE IS 100% PRODUCTION READY!\n');
      process.exit(0);
    }
  }
})();
