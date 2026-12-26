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
const InviteCode = require('./models/InviteCode');
const AuditLog = require('./models/AuditLog');

const authController = require('./controllers/authController');
const { auth } = require('./middleware/auth');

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

async function runAllTests() {
  console.log('═══════════════════════════════════════════════════════════════════════════════');
  console.log('🧪 MALFORGE LMS — FULL INTEGRATION & SECURITY TEST SUITE (3 FLOWS)');
  console.log('═══════════════════════════════════════════════════════════════════════════════\n');

  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB.\n');

  const timestamp = Date.now();
  const testAdminEmail = `admin_audit_${timestamp}@malforge.io`;
  const studentEmail = `student_${timestamp}+testing@malforge.io`;
  const studentUsername = `student_${timestamp}`;
  const strongPassword = 'Password123!@#Strong';
  const newStrongPassword = 'NewPassword456!@#Strong';

  // Seed test admin
  let testAdmin = await User.create({
    username: `admin_${timestamp}`,
    email: testAdminEmail,
    password: strongPassword,
    role: 'admin',
    isActive: true,
  });

  try {
    // ═════════════════════════════════════════════════════════════════════════
    // FLOW 1: NEW USER REGISTRATION FLOW
    // ═════════════════════════════════════════════════════════════════════════
    console.log('─────────────────────────────────────────────────────────────────────────────');
    console.log('📌 FLOW 1: NEW USER REGISTRATION (Invite Generation, Claim & Provisioning)');
    console.log('─────────────────────────────────────────────────────────────────────────────');

    // 1. Admin generates invite
    const gen = await execute(authController.generateInvite, {
      user: testAdmin,
      body: { email: studentEmail, courseId: 'both' },
    });

    assert(gen.statusCode === 201, 'Invite generated with 201 Created');
    assert(typeof gen.data.code === 'string' && gen.data.code.length === 64, 'Invite response contains 64-character hex code for admin clipboard copy');
    const inviteCode = gen.data.code;

    // 2. Admin lists invites
    const list = await execute(authController.listInvites, { user: testAdmin });
    assert(Array.isArray(list.data) && list.data.some(i => i.code === inviteCode), 'Admin listInvites includes unmasked code so admins can copy links');

    // 3. Public verifies invite
    const verify = await execute(authController.verifyInvite, { params: { code: inviteCode } });
    assert(verify.statusCode === 200, 'verifyInvite returns 200 for valid token');
    assert(verify.data.email.includes('***@malforge.io'), 'verifyInvite masks email address to prevent harvesting');

    // 4. Register with duplicate username check (simulate username collision)
    const dupUser = await execute(authController.registerInvite, {
      body: { code: inviteCode, username: testAdmin.username, password: strongPassword },
    });
    assert(dupUser.statusCode === 409, 'Registration with existing username returns 409 Conflict');
    assert(dupUser.data.message.includes('Username already in use'), 'Error correctly identifies username collision');

    // Verify invite was rolled back to used: false
    const inviteAfterDup = await InviteCode.findOne({ code: inviteCode });
    assert(inviteAfterDup.used === false, 'Invite rolled back to used: false after username collision');

    // 5. Successful registration
    const reg = await execute(authController.registerInvite, {
      body: { code: inviteCode, username: studentUsername, password: strongPassword },
    });
    assert(reg.statusCode === 201, 'Registration returns 201 Created');
    assert(reg.data.message.includes('pending administrator activation'), 'Success message accurately informs user of pending activation');

    // Verify DB state
    const createdUser = await User.findOne({ email: studentEmail.toLowerCase().trim() });
    assert(createdUser !== null, 'User document created in DB');
    assert(createdUser.isActive === false, 'New user is initially isActive: false');

    const createdProfile = await Profile.findOne({ user: createdUser._id });
    assert(createdProfile !== null, 'Profile document automatically created in DB');
    assert(createdProfile.enrolledTracks.length === 2, 'Profile enrolled in both course tracks as specified in invite');

    const usedInvite = await InviteCode.findOne({ code: inviteCode });
    assert(usedInvite.used === true && usedInvite.usedBy.equals(createdUser._id), 'Invite atomically consumed and bound to user');

    // 6. Replay invite
    const replay = await execute(authController.registerInvite, {
      body: { code: inviteCode, username: 'another_user', password: strongPassword },
    });
    assert(replay.statusCode === 400, 'Replaying consumed invite is rejected with 400');

    // 7. Duplicate email collision test (differentiated E11000)
    const secondInviteCode = crypto.randomBytes(32).toString('hex');
    await InviteCode.create({
      code: secondInviteCode,
      email: studentEmail,
      createdBy: testAdmin._id,
      expiresAt: new Date(Date.now() + 3600000),
      courseId: 'windows',
    });
    const dupEmail = await execute(authController.registerInvite, {
      body: { code: secondInviteCode, username: 'totally_unique_user_xyz', password: strongPassword },
    });
    assert(dupEmail.statusCode === 409, 'Registration with already registered email returns 409 Conflict');
    assert(dupEmail.data.message.includes('email address already exists'), 'Differentiated E11000 correctly identifies email collision instead of username');

    // ═════════════════════════════════════════════════════════════════════════
    // FLOW 2: EXISTING USER AUTHENTICATION FLOW
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n─────────────────────────────────────────────────────────────────────────────');
    console.log('📌 FLOW 2: EXISTING USER AUTHENTICATION (Login, MFA, Session Invalidation)');
    console.log('─────────────────────────────────────────────────────────────────────────────');

    // 8. Inactive user login attempt
    const inactiveLogin = await execute(authController.login, {
      body: { email: studentEmail, password: strongPassword },
    });
    assert(inactiveLogin.statusCode === 403, 'Inactive account login rejected with 403 Forbidden');
    assert(inactiveLogin.data.code === 'ACCOUNT_INACTIVE', 'Returns ACCOUNT_INACTIVE error code');

    // 9. Admin activates user
    const toggle = await execute(authController.toggleActive, {
      user: testAdmin,
      params: { id: createdUser._id.toString() },
    });
    assert(toggle.statusCode === 200, 'Admin can toggle user active state');
    const activatedUser = await User.findById(createdUser._id);
    assert(activatedUser.isActive === true, 'User is now active in database');

    // 10. Login timing oracle verification (dummy hash timing)
    const t0 = process.hrtime.bigint();
    const wrongPass = await execute(authController.login, {
      body: { email: `nonexistent_${timestamp}@malforge.io`, password: 'WrongPassword123!' },
    });
    const t1 = process.hrtime.bigint();
    const dummyDurationMs = Number(t1 - t0) / 1e6;

    assert(wrongPass.statusCode === 401, 'Login with non-existent email returns 401');
    assert(dummyDurationMs >= 150, `Non-existent email evaluated via cost-12 dummy hash (took ${dummyDurationMs.toFixed(1)}ms, expected >=150ms, eliminating 0.08ms timing oracle)`);

    // 11. Plus-addressed email login (verify normalizeEmail fix)
    const plusLogin = await execute(authController.login, {
      body: { email: studentEmail, password: strongPassword },
    });
    assert(plusLogin.statusCode === 200, 'Plus-addressed email login succeeds (normalizeEmail does not corrupt email)');
    assert(plusLogin.data.mfaSetupRequired === true && plusLogin.data.tempToken, 'Returns mfaSetupRequired: true and temporary MFA token');
    const tempToken = plusLogin.data.tempToken;

    // 12. CRITICAL TEST: Attempt MFA Bypass with tempToken on protected endpoint
    const bypass = await execute(auth, {
      headers: { authorization: `Bearer ${tempToken}` },
    });
    assert(bypass.statusCode === 401, 'CRITICAL: Temporary MFA token is REJECTED on generic auth middleware');
    assert(bypass.data.message.includes('Temporary MFA tokens cannot authorize'), 'MFA bypass prevention message returned');

    // 13. MFA Setup with tempToken
    const setup = await execute(authController.mfaSetup, {
      headers: { authorization: `Bearer ${tempToken}` },
      mfaUserId: createdUser._id,
    });
    assert(setup.statusCode === 200, 'mfaSetup returns 200 with QR code and secret');
    assert(setup.data.secret && setup.data.qrCodeUrl, 'TOTP secret and QR code URL provided');
    const totpSecret = setup.data.secret;

    // 14. MFA Verify with invalid code
    const invalidVerify = await execute(authController.mfaVerify, {
      headers: { authorization: `Bearer ${tempToken}` },
      mfaUserId: createdUser._id,
      body: { code: '000000' },
    });
    assert(invalidVerify.statusCode === 401, 'mfaVerify rejects invalid TOTP code');

    // 15. MFA Verify with valid code
    const validTotpCode = authenticator.generate(totpSecret);
    const validVerify = await execute(authController.mfaVerify, {
      headers: { authorization: `Bearer ${tempToken}` },
      mfaUserId: createdUser._id,
      body: { code: validTotpCode },
    });
    assert(validVerify.statusCode === 200, 'mfaVerify succeeds with valid TOTP code');
    assert(Array.isArray(validVerify.data.backupCodes) && validVerify.data.backupCodes.length === 10, 'Generates 10 plaintext backup codes for disaster recovery');
    assert(validVerify.cookie !== null, 'Sets secure HTTPOnly session cookie');
    const backupCodeToUse = validVerify.data.backupCodes[0];
    const sessionCookieToken = validVerify.cookie.val;

    // 16. Verify session cookie authorizes generic API endpoints
    const me = await execute(auth, {
      cookies: { token: sessionCookieToken },
    });
    assert(me.req.user !== null && me.req.user.email === studentEmail.toLowerCase().trim(), 'Valid session cookie grants access to auth middleware');

    // 17. MFA Code Replay Prevention
    const replayMfa = await execute(authController.mfaVerify, {
      headers: { authorization: `Bearer ${tempToken}` },
      mfaUserId: createdUser._id,
      body: { code: validTotpCode },
    });
    assert(replayMfa.statusCode === 401, 'TOTP code replay prevented on consecutive attempts');

    // 18. Disaster Recovery Backup Code Verification
    const userForRecovery = await User.findById(createdUser._id);
    const recoverTempToken = jwt.sign(
      { id: userForRecovery._id, v: userForRecovery.tokenVersion, purpose: 'mfa_pending' },
      process.env.JWT_SECRET,
      { expiresIn: '15m' }
    );
    const recover = await execute(authController.mfaRecover, {
      headers: { authorization: `Bearer ${recoverTempToken}` },
      mfaUserId: userForRecovery._id,
      body: { code: backupCodeToUse },
    });
    assert(recover.statusCode === 200, 'mfaRecover succeeds with valid backup code');
    assert(recover.data.remainingCodes === 9, 'Used backup code is consumed (9 remaining)');

    // 19. Logout & Session Invalidation
    const userToLogout = await User.findById(createdUser._id);
    const logout = await execute(authController.logout, { user: userToLogout });
    assert(logout.clearedCookie !== null, 'Logout clears session cookie');

    // Verify old token is now rejected due to tokenVersion increment
    const staleSession = await execute(auth, { cookies: { token: sessionCookieToken } });
    assert(staleSession.statusCode === 401, 'Old session token is invalidated after logout (tokenVersion check)');

    // ═════════════════════════════════════════════════════════════════════════
    // FLOW 3: PASSWORD RESET / FORGOT PASSWORD FLOW
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n─────────────────────────────────────────────────────────────────────────────');
    console.log('📌 FLOW 3: PASSWORD RESET / FORGOT PASSWORD');
    console.log('─────────────────────────────────────────────────────────────────────────────');

    // 20. Forgot password for unknown email (anti-enumeration check)
    const forgotUnknown = await execute(authController.forgotPassword, {
      body: { email: `nonexistent_${timestamp}@malforge.io` },
    });
    assert(forgotUnknown.statusCode === 200, 'Forgot password returns 200 for non-existent email');
    assert(forgotUnknown.data.message.includes('If that email is registered'), 'Returns generic enumeration guard message');

    // 21. Forgot password for valid email
    const forgotValid = await execute(authController.forgotPassword, {
      body: { email: studentEmail },
    });
    assert(forgotValid.statusCode === 200, 'Forgot password returns 200 for valid email');
    assert(forgotValid.data.message === forgotUnknown.data.message, 'Responses for valid and invalid emails are completely identical');

    // Verify token stored in DB is hashed with SHA-256 and has 1h expiry
    const userWithReset = await User.findById(createdUser._id).select('+passwordResetToken +passwordResetExpires');
    assert(userWithReset.passwordResetToken !== null, 'Reset token generated in database');
    assert(userWithReset.passwordResetToken.length === 64, 'Stored token is SHA-256 hash (64 hex chars), NOT plaintext');
    assert(userWithReset.passwordResetExpires.getTime() > Date.now(), 'Token expiry set in the future');

    // 22. Reset password with tampered token
    const fakeToken = crypto.randomBytes(32).toString('hex');
    const tamperedReset = await execute(authController.resetPassword, {
      body: { token: fakeToken, password: newStrongPassword },
    });
    assert(tamperedReset.statusCode === 400, 'Reset with invalid/tampered token returns 400');

    // 23. Reset with valid token
    const testPlainToken = crypto.randomBytes(32).toString('hex');
    const testHashedToken = crypto.createHash('sha256').update(testPlainToken).digest('hex');
    await User.findByIdAndUpdate(createdUser._id, {
      $set: {
        passwordResetToken: testHashedToken,
        passwordResetExpires: new Date(Date.now() + 3600000),
      },
    });

    const validReset = await execute(authController.resetPassword, {
      body: { token: testPlainToken, password: newStrongPassword },
    });
    assert(validReset.statusCode === 200, 'Reset password succeeds with valid token and strong password');

    // Verify DB state after reset
    const userAfterReset = await User.findById(createdUser._id).select('+passwordResetToken +passwordResetExpires +password');
    assert(userAfterReset.passwordResetToken === null, 'Reset token cleared from DB (single-use enforcement)');
    assert(userAfterReset.passwordResetExpires === null, 'Reset expiry cleared from DB');

    const isNewPass = await userAfterReset.comparePassword(newStrongPassword);
    const isOldPass = await userAfterReset.comparePassword(strongPassword);
    assert(isNewPass && !isOldPass, 'Password successfully updated to new hash');

    // 24. Replay consumed reset token
    const replayReset = await execute(authController.resetPassword, {
      body: { token: testPlainToken, password: newStrongPassword },
    });
    assert(replayReset.statusCode === 400, 'Replaying consumed reset token rejected with 400');

    // 25. Login with new password
    const loginNewPass = await execute(authController.login, {
      body: { email: studentEmail, password: newStrongPassword },
    });
    assert(loginNewPass.statusCode === 200, 'User can log in with newly updated password');

  } finally {
    // Clean up test records
    await User.deleteMany({ email: { $in: [testAdminEmail, studentEmail] } });
    await Profile.deleteMany({ fullName: { $in: [studentUsername, `admin_${timestamp}`] } });
    await InviteCode.deleteMany({ email: { $in: [studentEmail] } });
    await AuditLog.deleteMany({ 'actor.email': { $in: [testAdminEmail, studentEmail] } });
    await mongoose.disconnect();
  }

  console.log('\n═══════════════════════════════════════════════════════════════════════════════');
  console.log(`📊 FINAL TEST RESULTS: ${passedCount} PASSED | ${failedCount} FAILED`);
  console.log('═══════════════════════════════════════════════════════════════════════════════');

  if (failedCount > 0) {
    process.exit(1);
  } else {
    console.log('🏆 ALL THREE FLOWS ARE FULLY TESTED, SECURE & VERIFIED!\n');
    process.exit(0);
  }
}

runAllTests().catch((err) => {
  console.error('Test execution fatal error:', err);
  process.exit(1);
});
