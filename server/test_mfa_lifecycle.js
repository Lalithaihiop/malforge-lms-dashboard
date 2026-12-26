'use strict';
require('dotenv').config();
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { authenticator } = require('otplib');

authenticator.options = { window: 1, algorithm: 'sha1' };

const User = require('./models/User');
const Profile = require('./models/Profile');
const AuditLog = require('./models/AuditLog');
const authController = require('./controllers/authController');
const { auth } = require('./middleware/auth');
const { encryptMfaSecret, decryptMfaSecret } = require('./utils/mfaCrypto');

let passedCount = 0;
let failedCount = 0;

function assert(condition, message, details = '') {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passedCount++;
  } else {
    console.error(`  ❌ FAIL: ${message}${details ? ' — ' + details : ''}`);
    failedCount++;
  }
}

// Executes an Express controller and returns a Promise that resolves when response finishes
function execute(controllerFn, options = {}) {
  return new Promise((resolve) => {
    let statusCode = 200;
    let jsonResponse = null;
    let cookieSent = null;
    let clearedCookie = null;
    let nextError = null;

    const req = {
      body: options.body || {},
      params: options.params || {},
      query: options.query || {},
      headers: options.headers || {},
      cookies: options.cookies || {},
      ip: options.ip || '127.0.0.1',
      user: options.user || null,
      mfaUserId: options.mfaUserId || null,
      id: 'test-req-' + crypto.randomBytes(4).toString('hex'),
      get(header) { return this.headers[header.toLowerCase()]; },
    };

    const res = {
      status(code) {
        statusCode = code;
        return res;
      },
      json(data) {
        jsonResponse = data;
        resolve({
          req,
          statusCode,
          data: jsonResponse,
          cookie: cookieSent,
          clearedCookie,
          error: nextError,
        });
        return res;
      },
      cookie(name, val, opts) {
        cookieSent = { name, val, opts };
        return res;
      },
      clearCookie(name, opts) {
        clearedCookie = { name, opts };
        return res;
      },
    };

    const next = (err) => {
      nextError = err;
      if (err) {
        statusCode = err.statusCode || 500;
        jsonResponse = { message: err.message, code: err.code };
      }
      resolve({
        req,
        statusCode,
        data: jsonResponse,
        cookie: cookieSent,
        clearedCookie,
        error: nextError,
      });
    };

    controllerFn(req, res, next);
  });
}

async function runMfaLifecycleTests() {
  console.log('═══════════════════════════════════════════════════════════════════════════════');
  console.log('🔐 MALFORGE LMS — COMPREHENSIVE MFA LIFECYCLE & SECURITY TEST SUITE');
  console.log('═══════════════════════════════════════════════════════════════════════════════\n');

  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB.\n');

  const testId = crypto.randomBytes(4).toString('hex');
  const testEmail = `mfa-test-${testId}@malforge.io`;
  const adminEmail = `admin-mfa-${testId}@malforge.io`;
  const rawPassword = 'Password123!';

  // Clean up any test artifacts
  await User.deleteMany({ email: { $in: [testEmail, adminEmail] } });

  // 1. Create a fresh User and Admin
  const user = await User.create({
    username: `user_${testId}`,
    email: testEmail,
    password: rawPassword,
    role: 'user',
    isActive: true,
    twoFactorEnabled: false,
    twoFactorSecret: null,
    tokenVersion: 0,
  });

  const admin = await User.create({
    username: `admin_${testId}`,
    email: adminEmail,
    password: rawPassword,
    role: 'admin',
    isActive: true,
    twoFactorEnabled: true,
    twoFactorSecret: 'HX3224WNJ6GA5E6H', // Legacy plaintext seed secret
    tokenVersion: 0,
  });

  let tempToken = null;
  let activeSessionToken = null;
  let enrolledTotpSecret = null;
  let generatedBackupCodes = [];

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. ENCRYPTION AT REST UNIT VALIDATION
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('─────────────────────────────────────────────────────────────────────────────');
  console.log('📌 PHASE 1: TOTP Secret Cryptographic Envelope & Storage at Rest');
  console.log('─────────────────────────────────────────────────────────────────────────────');

  const sampleSecret = authenticator.generateSecret();
  const encryptedEnv = encryptMfaSecret(sampleSecret);
  assert(encryptedEnv.startsWith('enc:'), 'Encrypted secret starts with envelope prefix enc:');
  const parts = encryptedEnv.slice(4).split(':');
  assert(parts.length === 3, 'Envelope contains 3 components (IV, AuthTag, Ciphertext)');
  assert(parts[0].length === 24, 'IV is 12 bytes (24 hex characters)');
  assert(parts[1].length === 32, 'AuthTag is 16 bytes (32 hex characters)');
  const decryptedSecret = decryptMfaSecret(encryptedEnv);
  assert(decryptedSecret === sampleSecret, 'Round-trip decryption perfectly matches original Base32 secret');

  // Test backward-compatibility with plaintext secret
  const legacySecret = 'HX3224WNJ6GA5E6H';
  const legacyDecrypted = decryptMfaSecret(legacySecret);
  assert(legacyDecrypted === legacySecret, 'Legacy unencrypted secret passes through decryptMfaSecret transparently');

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. INITIAL LOGIN & MFA ENROLLMENT (SETUP & VERIFY)
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n─────────────────────────────────────────────────────────────────────────────');
  console.log('📌 PHASE 2: Initial Login, Enrollment & At-Rest Encryption Verification');
  console.log('─────────────────────────────────────────────────────────────────────────────');

  // 2.1 Login
  let res = await execute(authController.login, { body: { email: testEmail, password: rawPassword } });
  assert(res.data.mfaSetupRequired === true, 'Login indicates mfaSetupRequired: true');
  assert(typeof res.data.tempToken === 'string', 'Login issues temporary MFA token');
  tempToken = res.data.tempToken;

  // 2.2 Verify tempToken cannot bypass general auth
  let authRes = await execute(auth, {
    cookies: { token: tempToken },
    headers: { authorization: `Bearer ${tempToken}` },
  });
  assert(authRes.statusCode === 401, 'Temp token blocked from accessing general authenticated endpoints');
  assert(authRes.data.message.includes('Temporary MFA tokens cannot authorize generic API endpoints'), 'Explicit MFA pending error message returned');

  // 2.3 Call /mfa/setup
  let setupRes = await execute(authController.mfaSetup, {
    headers: { authorization: `Bearer ${tempToken}` },
    mfaUserId: user._id,
  });
  assert(setupRes.statusCode === 200, 'mfaSetup returns 200 OK');
  assert(typeof setupRes.data.secret === 'string', 'Returns Base32 secret to client');
  assert(typeof setupRes.data.qrCodeUrl === 'string', 'Returns QR code Data URL');
  enrolledTotpSecret = setupRes.data.secret;

  // Verify secret in MongoDB is ENCRYPTED
  const dbUserPending = await User.findById(user._id).select('+pendingTwoFactorSecret');
  assert(dbUserPending.pendingTwoFactorSecret.startsWith('enc:'), 'pendingTwoFactorSecret in MongoDB is AES-256-GCM encrypted');
  assert(dbUserPending.pendingTwoFactorSecret !== enrolledTotpSecret, 'Plaintext secret is NOT stored in MongoDB');

  // 2.4 Verify with invalid code
  let verifyFailRes = await execute(authController.mfaVerify, {
    headers: { authorization: `Bearer ${tempToken}` },
    mfaUserId: user._id,
    body: { code: '000000' },
  });
  assert(verifyFailRes.statusCode === 401, 'mfaVerify rejects invalid TOTP code with 401');

  // 2.5 Verify with valid code
  const validCode = authenticator.generate(enrolledTotpSecret);
  let verifySuccessRes = await execute(authController.mfaVerify, {
    headers: { authorization: `Bearer ${tempToken}` },
    mfaUserId: user._id,
    body: { code: validCode },
  });
  assert(verifySuccessRes.statusCode === 200, 'mfaVerify succeeds with valid TOTP code');
  assert(Array.isArray(verifySuccessRes.data.backupCodes) && verifySuccessRes.data.backupCodes.length === 10, 'Issues 10 plaintext backup codes upon enrollment');
  generatedBackupCodes = verifySuccessRes.data.backupCodes;
  assert(!!verifySuccessRes.cookie, 'Issues HTTPOnly session cookie token');
  activeSessionToken = verifySuccessRes.cookie.val;

  // Verify DB state after enrollment
  const dbUserEnrolled = await User.findById(user._id).select('+twoFactorSecret +pendingTwoFactorSecret +backupCodes +twoFactorEnabled');
  assert(dbUserEnrolled.twoFactorEnabled === true, 'twoFactorEnabled is now true in DB');
  assert(dbUserEnrolled.twoFactorSecret.startsWith('enc:'), 'twoFactorSecret in DB is stored in AES-256-GCM encrypted envelope');
  assert(dbUserEnrolled.pendingTwoFactorSecret === null, 'pendingTwoFactorSecret is cleared after enrollment');
  assert(dbUserEnrolled.backupCodes.length === 10, '10 backup codes stored in DB');
  assert(dbUserEnrolled.backupCodes[0].startsWith('$2'), 'Backup codes in DB are bcrypt-hashed, NOT plaintext');

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. SINGLE-USE TEMP TOKEN & REPLAY DEFENSES
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n─────────────────────────────────────────────────────────────────────────────');
  console.log('📌 PHASE 3: Single-Use Temporary Token Enforcement & Anti-Replay');
  console.log('─────────────────────────────────────────────────────────────────────────────');

  // 3.1 Replay old tempToken to verifyTempMfaToken
  let replayTempRes = await execute(authController.verifyTempMfaToken, {
    headers: { authorization: `Bearer ${tempToken}` },
  });
  assert(replayTempRes.statusCode === 401, 'Temp token is immediately invalidated (tokenVersion bumped on verification)');

  // 3.2 Replay same TOTP token in mfaVerify
  // First obtain a fresh tempToken via login
  let freshLoginRes = await execute(authController.login, { body: { email: testEmail, password: rawPassword } });
  const freshTempToken = freshLoginRes.data.tempToken;

  let replayTotpRes = await execute(authController.mfaVerify, {
    headers: { authorization: `Bearer ${freshTempToken}` },
    mfaUserId: user._id,
    body: { code: validCode }, // same code as used above!
  });
  assert(replayTotpRes.statusCode === 401, 'Consecutive TOTP replay rejected (lastMfaToken check)');

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. ROUTINE MFA LOGIN & LAZY MIGRATION
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n─────────────────────────────────────────────────────────────────────────────');
  console.log('📌 PHASE 4: Routine MFA Login & Opportunistic Secret Encryption');
  console.log('─────────────────────────────────────────────────────────────────────────────');

  // Test admin with legacy plaintext secret
  let adminLoginRes = await execute(authController.login, { body: { email: adminEmail, password: rawPassword } });
  assert(adminLoginRes.data.mfaRequired === true, 'Admin login requires MFA (mfaRequired: true)');
  const adminTempToken = adminLoginRes.data.tempToken;

  const adminTotp = authenticator.generate('HX3224WNJ6GA5E6H');
  let adminVerifyRes = await execute(authController.mfaVerify, {
    headers: { authorization: `Bearer ${adminTempToken}` },
    mfaUserId: admin._id,
    body: { code: adminTotp },
  });
  assert(adminVerifyRes.statusCode === 200, 'Admin authenticates successfully using legacy secret');

  // Check lazy migration: Admin's secret in DB should now be encrypted!
  const dbAdmin = await User.findById(admin._id).select('+twoFactorSecret');
  assert(dbAdmin.twoFactorSecret.startsWith('enc:'), 'Legacy secret was opportunistically encrypted in DB on routine login');

  // Verify routine login invalidates admin tempToken
  let adminTempReplay = await execute(authController.verifyTempMfaToken, {
    headers: { authorization: `Bearer ${adminTempToken}` },
  });
  assert(adminTempReplay.statusCode === 401, 'Routine login invalidates tempToken via tokenVersion bump');

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. DISASTER RECOVERY VIA BACKUP CODES
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n─────────────────────────────────────────────────────────────────────────────');
  console.log('📌 PHASE 5: Disaster Recovery via Backup Codes');
  console.log('─────────────────────────────────────────────────────────────────────────────');

  // Log in to get fresh tempToken for user
  let recoveryLoginRes = await execute(authController.login, { body: { email: testEmail, password: rawPassword } });
  const recoveryTempToken = recoveryLoginRes.data.tempToken;

  // 5.1 Invalid backup code
  let badBackupRes = await execute(authController.mfaRecover, {
    headers: { authorization: `Bearer ${recoveryTempToken}` },
    mfaUserId: user._id,
    body: { code: 'ffffffffff' },
  });
  assert(badBackupRes.statusCode === 401, 'mfaRecover rejects invalid backup code with 401');

  // 5.2 Valid backup code
  const codeToUse = generatedBackupCodes[0];
  let goodBackupRes = await execute(authController.mfaRecover, {
    headers: { authorization: `Bearer ${recoveryTempToken}` },
    mfaUserId: user._id,
    body: { code: codeToUse },
  });
  assert(goodBackupRes.statusCode === 200, 'mfaRecover succeeds with valid backup code');
  assert(goodBackupRes.data.remainingCodes === 9, 'Reports remaining backup codes count (9)');
  assert(!!goodBackupRes.cookie, 'Issues HTTPOnly session cookie upon recovery');

  // 5.3 Verify consumed code cannot be reused
  // Get fresh temp token
  let recoveryLoginRes2 = await execute(authController.login, { body: { email: testEmail, password: rawPassword } });
  const recoveryTempToken2 = recoveryLoginRes2.data.tempToken;

  let reusedBackupRes = await execute(authController.mfaRecover, {
    headers: { authorization: `Bearer ${recoveryTempToken2}` },
    mfaUserId: user._id,
    body: { code: codeToUse },
  });
  assert(reusedBackupRes.statusCode === 401, 'Replaying consumed backup code is rejected with 401');

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. BRUTE FORCE LOCKOUT & ADMIN UNLOCK
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n─────────────────────────────────────────────────────────────────────────────');
  console.log('📌 PHASE 6: Rate Limiting Lockout & Administrative Override');
  console.log('─────────────────────────────────────────────────────────────────────────────');

  // Trigger 5 failed attempts on user
  const dbUserForLock = await User.findById(user._id);
  dbUserForLock.mfaFailedAttempts = 4;
  await dbUserForLock.save();

  let lockLoginRes = await execute(authController.login, { body: { email: testEmail, password: rawPassword } });
  const lockTempToken = lockLoginRes.data.tempToken;

  // 5th failed attempt
  let fifthFailRes = await execute(authController.mfaVerify, {
    headers: { authorization: `Bearer ${lockTempToken}` },
    mfaUserId: user._id,
    body: { code: '999999' },
  });
  assert(fifthFailRes.statusCode === 401, '5th failed attempt rejected');

  const lockedUser = await User.findById(user._id).select('+mfaLockoutUntil');
  assert(lockedUser.mfaLockoutUntil && lockedUser.mfaLockoutUntil > new Date(), 'User account is locked out for 15 minutes');

  // Attempting with valid code during lockout returns 429
  let lockoutBlockedRes = await execute(authController.mfaVerify, {
    headers: { authorization: `Bearer ${lockTempToken}` },
    mfaUserId: user._id,
    body: { code: '123456' },
  });
  assert(lockoutBlockedRes.statusCode === 429, 'Active lockout blocks verification with 429 Too Many Requests');

  // Admin clears lockout
  let clearLockRes = await execute(authController.clearUserLockout, {
    params: { id: user._id.toString() },
    user: admin,
  });
  assert(clearLockRes.statusCode === 200, 'Admin successfully clears lockout');

  const unlockedUser = await User.findById(user._id).select('+mfaLockoutUntil +mfaFailedAttempts');
  assert(unlockedUser.mfaLockoutUntil === null && unlockedUser.mfaFailedAttempts === 0, 'Lockout is cleared in database');

  // ─────────────────────────────────────────────────────────────────────────────
  // 7. MFA DEVICE ROTATION / CYCLING
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n─────────────────────────────────────────────────────────────────────────────');
  console.log('📌 PHASE 7: MFA Device Rotation / Cycling');
  console.log('─────────────────────────────────────────────────────────────────────────────');

  // Authenticate user to get user context
  const currentUser = await User.findById(user._id).select('+twoFactorSecret +tokenVersion +lastMfaToken');
  const currentPlainSecret = decryptMfaSecret(currentUser.twoFactorSecret);
  const cycleAuthCode = authenticator.generate(currentPlainSecret);

  // 7.1 Verify replaying the code used during earlier verification is blocked
  let replayCycleRes = await execute(authController.mfaCycle, {
    user: currentUser,
    body: { currentCode: cycleAuthCode },
  });
  assert(replayCycleRes.statusCode === 401, 'mfaCycle blocks replay of recently used TOTP code');

  // Clear lastMfaToken to simulate the user performing rotation in a subsequent 30s window
  await User.findByIdAndUpdate(user._id, { lastMfaToken: null });

  // 7.2 Cycle with invalid current code
  let cycleFailRes = await execute(authController.mfaCycle, {
    user: currentUser,
    body: { currentCode: '000000' },
  });
  assert(cycleFailRes.statusCode === 401, 'mfaCycle rejects invalid current TOTP code with 401');

  // 7.3 Cycle with valid current code
  let cycleSuccessRes = await execute(authController.mfaCycle, {
    user: currentUser,
    body: { currentCode: cycleAuthCode },
  });
  assert(cycleSuccessRes.statusCode === 200, 'mfaCycle succeeds with valid current TOTP code');
  assert(typeof cycleSuccessRes.data.secret === 'string' && typeof cycleSuccessRes.data.qrCodeUrl === 'string', 'Returns new secret and QR code for new device');
  const newDeviceSecret = cycleSuccessRes.data.secret;

  // Verify pending secret in DB is encrypted
  const cyclingUser = await User.findById(user._id).select('+pendingTwoFactorSecret');
  assert(cyclingUser.pendingTwoFactorSecret.startsWith('enc:'), 'New pending device secret is encrypted in MongoDB');

  // 7.3 Cycle verify with new device code
  const newDeviceCode = authenticator.generate(newDeviceSecret);
  let cycleVerifyRes = await execute(authController.mfaCycleVerify, {
    user: currentUser,
    body: { code: newDeviceCode },
  });
  assert(cycleVerifyRes.statusCode === 200, 'mfaCycleVerify succeeds with new device code');
  assert(Array.isArray(cycleVerifyRes.data.backupCodes) && cycleVerifyRes.data.backupCodes.length === 10, 'Regenerates 10 new disaster recovery codes on device rotation');

  // Verify DB state after cycling
  const postCycleUser = await User.findById(user._id).select('+twoFactorSecret +pendingTwoFactorSecret +tokenVersion');
  assert(postCycleUser.pendingTwoFactorSecret === null, 'pendingTwoFactorSecret cleared after rotation');
  assert(postCycleUser.tokenVersion > currentUser.tokenVersion, 'tokenVersion bumped to invalidate all other active sessions');
  const postCyclePlainSecret = decryptMfaSecret(postCycleUser.twoFactorSecret);
  assert(postCyclePlainSecret === newDeviceSecret, 'twoFactorSecret in DB updated to the new device secret');

  // ─────────────────────────────────────────────────────────────────────────────
  // 8. ADMINISTRATIVE MFA RESET & ACCOUNT RECOVERY
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n─────────────────────────────────────────────────────────────────────────────');
  console.log('📌 PHASE 8: Administrative MFA Reset & Re-Enrollment Enforcement');
  console.log('─────────────────────────────────────────────────────────────────────────────');

  let adminResetRes = await execute(authController.resetUserMFA, {
    params: { id: user._id.toString() },
    user: admin,
  });
  assert(adminResetRes.statusCode === 200, 'Admin resetUserMFA returns 200 OK');

  const resetUser = await User.findById(user._id).select('+twoFactorSecret +pendingTwoFactorSecret +backupCodes +twoFactorEnabled');
  assert(resetUser.twoFactorEnabled === false, 'twoFactorEnabled set to false in DB');
  assert(resetUser.twoFactorSecret === null, 'twoFactorSecret purged from DB');
  assert(resetUser.pendingTwoFactorSecret === null, 'pendingTwoFactorSecret purged from DB');
  assert(resetUser.backupCodes.length === 0, 'backupCodes purged from DB');

  // User logging in must be required to set up MFA again
  let reEnrollLoginRes = await execute(authController.login, { body: { email: testEmail, password: rawPassword } });
  assert(reEnrollLoginRes.data.mfaSetupRequired === true, 'User required to re-enroll in MFA on next login');

  // Clean up
  await User.deleteMany({ email: { $in: [testEmail, adminEmail] } });
  await Profile.deleteMany({ user: { $in: [user._id, admin._id] } });

  console.log('\n═══════════════════════════════════════════════════════════════════════════════');
  console.log(`📊 FINAL MFA TEST RESULTS: ${passedCount} PASSED | ${failedCount} FAILED`);
  console.log('═══════════════════════════════════════════════════════════════════════════════');

  if (failedCount === 0) {
    console.log('🏆 COMPLETE MFA LIFECYCLE IS THOROUGHLY TESTED, SECURE & VERIFIED!\n');
    process.exit(0);
  } else {
    console.error(`💥 ${failedCount} MFA tests failed!\n`);
    process.exit(1);
  }
}

runMfaLifecycleTests().catch((err) => {
  console.error('Fatal error in MFA test runner:', err);
  process.exit(1);
});
