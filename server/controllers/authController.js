const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const qrcode = require('qrcode');
const { authenticator } = require('otplib');
const { validationResult } = require('express-validator');

const User = require('../models/User');
const Profile = require('../models/Profile');
const AuditLog = require('../models/AuditLog');
const InviteCode = require('../models/InviteCode');
const logAudit = require('../utils/logAudit');
const { sendMail } = require('../utils/mailer');
const emailTemplates = require('../utils/emailTemplates');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const { escapeRegex, clampPagination } = require('../utils/validators');
const { encryptMfaSecret, decryptMfaSecret } = require('../utils/mfaCrypto');
const {
  ensureProfile,
  ensureProfileSafe,
  buildRegistrationProfile,
} = require('../utils/profileProvisioning');

authenticator.options = { window: 1, algorithm: 'sha1' };

const TOKEN_EXPIRY = process.env.JWT_EXPIRY || '24h';
const MFA_LOCKOUT_MS = 15 * 60 * 1000;
const MFA_MAX_ATTEMPTS = 5;
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

if (!process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is not set.');
}

const signToken = (user) =>
  jwt.sign(
    { id: user._id, v: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );

const getCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/',
  maxAge: 24 * 60 * 60 * 1000,
});

const signTempMfaToken = (user) =>
  jwt.sign(
    { id: user._id, v: user.tokenVersion, purpose: 'mfa_pending' },
    process.env.JWT_SECRET,
    { expiresIn: '15m' }
  );

const resolveUserCourses = async (user) => {
  if (!user) return [];
  if (user.role === 'admin') return ['windows', 'android'];
  const { profile } = await ensureProfileSafe(user, { reason: 'auto-provisioning during course resolution' });
  const tracks = profile?.enrolledTracks || [];
  const courses = [];
  if (tracks.some((t) => (t.courseId === 'windows' || (t.trackId && t.trackId.startsWith('WIN'))) && t.status !== 'Paused')) {
    courses.push('windows');
  }
  if (tracks.some((t) => (t.courseId === 'android' || (t.trackId && t.trackId.startsWith('AND'))) && t.status !== 'Paused')) {
    courses.push('android');
  }
  return courses;
};

exports.verifyTempMfaToken = async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return next(new AppError('Temp token required.', 401));
    }
    const token = header.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

    if (decoded.purpose !== 'mfa_pending') {
      return next(new AppError('Invalid token type.', 401));
    }

    const user = await User.findById(decoded.id).select('+tokenVersion +isActive');
    if (!user || user.tokenVersion !== decoded.v) {
      return next(new AppError('Session expired or invalidated. Please log in again.', 401));
    }
    if (!user.isActive) {
      return next(new AppError('Your account is not active. Please contact the administrator.', 403));
    }
    req.mfaUserId = user._id;
    next();
  } catch (err) {
    return next(new AppError('Invalid or expired temporary session.', 401));
  }
};

const validate = (req, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    next(new AppError(errors.array()[0].msg, 400));
    return false;
  }
  return true;
};

// â”€â”€ AUTHENTICATION â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

exports.login = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const email = (req.body.email || '').toLowerCase().trim();
  const { password } = req.body;

  const user = await User.findOne({ email })
    .select('+password +tokenVersion +twoFactorEnabled +twoFactorSecret');

  // Pre-computed valid cost-12 bcrypt hash for constant-time comparison (AUDIT FIX-TIMING)
  const DUMMY_HASH = '$2a$12$xBVu31rrHxcFBEzNQiwit.qUE5//hRwM3Dv7aqDV8CyiNVpACeScu';
  const passwordMatch = user
    ? await user.comparePassword(password)
    : await bcrypt.compare(password, DUMMY_HASH);

  if (!user || !passwordMatch) {
    await logAudit({
      action: 'LOGIN_FAILED',
      req,
      target: email,
      details: !user ? 'Unknown email' : 'Wrong password',
    });
    return next(new AppError('Invalid email or password.', 401));
  }

  if (user.role !== 'admin' && user.passwordResetPendingUnlock) {
    await logAudit({
      action: 'LOGIN_FAILED',
      req,
      actor: user,
      target: email,
      details: 'Password reset completed; waiting for administrator unlock',
    });
    return res.status(403).json({
      message: 'Your password was reset, but your account is locked until an administrator unlocks it. Please contact the administrator using your registered email address.',
      code: 'PASSWORD_RESET_PENDING_ADMIN_UNLOCK',
    });
  }

  if (!user.isActive) {
    await logAudit({
      action: 'LOGIN_FAILED',
      req,
      actor: user,
      target: email,
      details: 'Inactive account',
    });
    return res.status(403).json({
      message: 'Your account is not yet activated. Please contact the administrator.',
      code: 'ACCOUNT_INACTIVE',
    });
  }

  await logAudit({
    action: 'LOGIN_PASSWORD_VERIFIED',
    req,
    actor: user,
    target: email,
    details: 'Password verified; awaiting MFA challenge',
  });

  const tempToken = signTempMfaToken(user);

  if (!user.twoFactorEnabled || !user.twoFactorSecret) {
    return res.json({ mfaSetupRequired: true, tempToken });
  }
  return res.json({ mfaRequired: true, tempToken });
});

// â”€â”€ MFA â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//
// Concurrency model
// -----------------
// Every security-relevant state transition below (attempt counting, lockout, TOTP
// single-use, backup-code redemption, secret rotation) is a SINGLE atomic MongoDB
// operation. Read-modify-write via document.save() is deliberately avoided on these
// paths because parallel requests would all read the same stale counters, allowing an
// attacker to evaluate unlimited guesses or replay one code many times.

/** A user is enrolled only when the flag AND the secret are both present. */
const isMfaEnrolled = (user) => !!(user.twoFactorEnabled && user.twoFactorSecret);

const isMfaLocked = (user) => !!(user.mfaLockoutUntil && user.mfaLockoutUntil > Date.now());

const generateBackupCodes = async () => {
  const plain = Array.from({ length: 10 }, () => crypto.randomBytes(5).toString('hex'));
  const hashed = await Promise.all(plain.map((c) => bcrypt.hash(c, 10)));
  return { plain, hashed };
};

/** Returns the stored bcrypt hash that matches the supplied backup code, or null. */
const findMatchingBackupHash = async (code, hashes) => {
  if (!code || !Array.isArray(hashes) || hashes.length === 0) return null;
  const results = await Promise.all(hashes.map((h) => bcrypt.compare(code, h).then((ok) => ({ ok, h }))));
  const hit = results.find((r) => r.ok);
  return hit ? hit.h : null;
};

/**
 * Atomically reserves ONE verification attempt BEFORE the secret is evaluated.
 *  - Refuses (allowed:false) while a lockout is active.
 *  - Increments the failure counter; the attempt that reaches MFA_MAX_ATTEMPTS arms the lockout.
 * Because the counter moves in one aggregation-pipeline update, N parallel requests can never
 * evaluate more than MFA_MAX_ATTEMPTS guesses per lockout window. Success paths reset the
 * counter inside their own atomic update.
 */
async function reserveMfaAttempt(userId) {
  const now = new Date();
  const lockUntil = new Date(now.getTime() + MFA_LOCKOUT_MS);
  const doc = await User.findOneAndUpdate(
    { _id: userId, $or: [{ mfaLockoutUntil: null }, { mfaLockoutUntil: { $lte: now } }] },
    [
      { $set: { _mfaAttempt: { $add: [{ $ifNull: ['$mfaFailedAttempts', 0] }, 1] } } },
      {
        $set: {
          mfaLockoutUntil: { $cond: [{ $gte: ['$_mfaAttempt', MFA_MAX_ATTEMPTS] }, lockUntil, null] },
          mfaFailedAttempts: { $cond: [{ $gte: ['$_mfaAttempt', MFA_MAX_ATTEMPTS] }, 0, '$_mfaAttempt'] },
        },
      },
      { $unset: '_mfaAttempt' },
    ],
    { new: true, updatePipeline: true }
  ).select('mfaFailedAttempts mfaLockoutUntil');

  if (!doc) return { allowed: false };
  const lockedNow = !!(doc.mfaLockoutUntil && doc.mfaLockoutUntil > now);
  return { allowed: true, lockedNow, attempts: lockedNow ? MFA_MAX_ATTEMPTS : doc.mfaFailedAttempts };
}

const auditMfaLockoutActive = (req, user, actor, context) =>
  logAudit({
    action: 'AUTHORIZATION_FAILED',
    req,
    actor,
    target: user.email,
    details: `MFA Brute-force Lockout Active${context ? ` (${context})` : ''}`,
  });

const auditMfaFailure = (req, user, actor, attempt, label) =>
  logAudit({
    action: 'AUTHORIZATION_FAILED',
    req,
    actor,
    target: user.email,
    details: attempt.lockedNow
      ? `MFA Lockout Triggered (${MFA_MAX_ATTEMPTS} consecutive failures) â€” ${label}`
      : `${label} (attempt ${attempt.attempts}/${MFA_MAX_ATTEMPTS})`,
  });

const TOO_MANY_ATTEMPTS = 'Too many authentication attempts. Please try again later.';

exports.mfaSetup = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.mfaUserId)
    .select('+twoFactorEnabled +twoFactorSecret +pendingTwoFactorSecret');
  if (!user) return next(new AppError('User not found.', 404));

  if (isMfaEnrolled(user)) {
    await logAudit({
      action: 'AUTHORIZATION_FAILED',
      req,
      target: user.email,
      details: 'Prevented TOTP Secret Overwrite Binding Attack',
    });
    return next(new AppError('MFA is already bound. Cannot reinitialise setup.', 403));
  }

  const secret = authenticator.generateSecret();
  const issuer = process.env.APP_NAME || 'MalForge Platform';
  const otpauth = authenticator.keyuri(user.email, issuer, secret);
  const qrCodeUrl = await qrcode.toDataURL(otpauth);

  await User.updateOne({ _id: user._id }, { $set: { pendingTwoFactorSecret: encryptMfaSecret(secret) } });

  await logAudit({
    action: 'MFA_SETUP_INITIATED',
    req,
    actor: user,
    target: user.email,
    details: 'Initiated TOTP enrollment and issued QR code',
  });

  return res.json({ secret, qrCodeUrl });
});

exports.mfaVerify = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { code } = req.body;
  const user = await User.findById(req.mfaUserId).select(
    '+twoFactorSecret +pendingTwoFactorSecret +lastMfaToken ' +
    '+mfaLockoutUntil +mfaFailedAttempts +twoFactorEnabled'
  );
  if (!user) return next(new AppError('User not found.', 404));

  // Cheap fast-path; the authoritative gate is reserveMfaAttempt() below.
  if (isMfaLocked(user)) {
    await auditMfaLockoutActive(req, user);
    return next(new AppError(TOO_MANY_ATTEMPTS, 429));
  }

  const enrolled = isMfaEnrolled(user);
  const storedSecret = enrolled ? user.twoFactorSecret : user.pendingTwoFactorSecret;
  if (!storedSecret) {
    return next(new AppError('MFA not configured or pending setup not initialised.', 400));
  }

  const attempt = await reserveMfaAttempt(user._id);
  if (!attempt.allowed) {
    await auditMfaLockoutActive(req, user, undefined, 'concurrent');
    return next(new AppError(TOO_MANY_ATTEMPTS, 429));
  }

  const plainSecret = decryptMfaSecret(storedSecret);
  if (!authenticator.verify({ token: code, secret: plainSecret })) {
    await auditMfaFailure(req, user, undefined, attempt, 'Invalid MFA TOTP Code');
    return next(new AppError('Invalid authentication code.', 401));
  }

  // Atomic finalisation: the `lastMfaToken: { $ne: code }` predicate makes the code
  // single-use even when identical requests race; the secret predicate guarantees the
  // secret we verified against was not rotated/replaced in the meantime.
  const $set = {
    lastMfaToken: code,
    mfaFailedAttempts: 0,
    mfaLockoutUntil: null,
    pendingTwoFactorSecret: null,
    lastLoginAt: new Date(),
    lastLoginIp: req.ip,
  };
  const filter = { _id: user._id, lastMfaToken: { $ne: code } };
  let backup = null;

  if (!enrolled) {
    filter.pendingTwoFactorSecret = storedSecret;
    backup = await generateBackupCodes();
    $set.twoFactorEnabled = true;
    $set.twoFactorSecret = storedSecret; // already encrypted at /mfa/setup
    $set.backupCodes = backup.hashed;
  } else {
    filter.twoFactorSecret = storedSecret;
    // Opportunistic lazy migration: encrypt legacy plaintext secret if present
    if (!storedSecret.startsWith('enc:')) $set.twoFactorSecret = encryptMfaSecret(storedSecret);
  }

  // tokenVersion is bumped on EVERY successful verification to burn the temp token.
  const updated = await User.findOneAndUpdate(
    filter,
    { $set, $inc: { tokenVersion: 1, loginCount: 1 } },
    { new: true }
  );

  if (!updated) {
    await logAudit({ action: 'AUTHORIZATION_FAILED', req, target: user.email, details: 'TOTP Replay Attack Prevented' });
    return next(new AppError('Invalid authentication code. Wait for the next cycle.', 401));
  }

  const token = signToken(updated);
  res.cookie('token', token, getCookieOptions());

  await ensureProfileSafe(updated, { req, reason: 'login MFA verification' });
  const enrolledCourses = await resolveUserCourses(updated);

  if (!enrolled) {
    await logAudit({ action: 'MFA_ENABLED', req, actor: updated, target: updated.email, details: 'TOTP enrollment completed; backup codes issued' });
  }
  await logAudit({ action: 'LOGIN_SUCCESS', req, actor: updated, target: updated.email, details: enrolled ? 'MFA verified' : 'MFA enrolled and verified' });

  const responsePayload = {
    message: 'Authentication successful.',
    user: {
      id: updated._id,
      username: updated.username,
      email: updated.email,
      role: updated.role,
      sidebarPermissions: updated.sidebarPermissions || ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support'],
      enrolledCourses,
    },
  };

  if (backup) {
    responsePayload.backupCodes = backup.plain;
    responsePayload.message =
      'Authentication successful. Store these backup codes securely â€” they will NOT be shown again.';
  }

  return res.json(responsePayload);
});

exports.mfaRecover = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { code } = req.body;
  const user = await User.findById(req.mfaUserId).select(
    '+backupCodes +mfaLockoutUntil +mfaFailedAttempts +twoFactorSecret +twoFactorEnabled'
  );

  if (!user || !isMfaEnrolled(user)) {
    return next(new AppError('MFA not configured.', 400));
  }

  if (isMfaLocked(user)) {
    await auditMfaLockoutActive(req, user, undefined, 'Recovery');
    return next(new AppError(TOO_MANY_ATTEMPTS, 429));
  }

  if (!user.backupCodes || user.backupCodes.length === 0) {
    return next(new AppError('No backup codes remaining. Please contact support.', 400));
  }

  const attempt = await reserveMfaAttempt(user._id);
  if (!attempt.allowed) {
    await auditMfaLockoutActive(req, user, undefined, 'Recovery, concurrent');
    return next(new AppError(TOO_MANY_ATTEMPTS, 429));
  }

  const matchedHash = await findMatchingBackupHash(code, user.backupCodes);
  if (!matchedHash) {
    await auditMfaFailure(req, user, undefined, attempt, 'Invalid Backup Code');
    return next(new AppError('Invalid backup code.', 401));
  }

  // Atomic redemption: only the request that actually removes the hash wins.
  const updated = await User.findOneAndUpdate(
    { _id: user._id, backupCodes: matchedHash },
    {
      $pull: { backupCodes: matchedHash },
      $set: { mfaFailedAttempts: 0, mfaLockoutUntil: null, lastLoginAt: new Date(), lastLoginIp: req.ip },
      $inc: { tokenVersion: 1, loginCount: 1 },
    },
    { new: true }
  ).select('+backupCodes');

  if (!updated) {
    await logAudit({ action: 'AUTHORIZATION_FAILED', req, target: user.email, details: 'Backup Code Replay Prevented' });
    return next(new AppError('Invalid backup code.', 401));
  }

  await logAudit({
    action: 'LOGIN_SUCCESS',
    req,
    actor: updated,
    target: updated.email,
    details: `Logged in via Backup Code (${updated.backupCodes.length} remaining)`,
  });

  const token = signToken(updated);
  res.cookie('token', token, getCookieOptions());

  await ensureProfileSafe(updated, { req, reason: 'login backup code recovery' });
  const enrolledCourses = await resolveUserCourses(updated);

  return res.json({
    message: 'Authentication successful. Note: this backup code has been consumed.',
    remainingCodes: updated.backupCodes.length,
    user: {
      id: updated._id,
      username: updated.username,
      email: updated.email,
      role: updated.role,
      sidebarPermissions: updated.sidebarPermissions || ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support'],
      enrolledCourses,
    },
  });
});

/**
 * Device rotation, step 1. Proof of possession of the CURRENT factor is required:
 *   - currentCode : a TOTP from the existing authenticator, or
 *   - backupCode  : a recovery code (lost / replaced device). Consumed on success.
 */
exports.mfaCycle = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { currentCode, backupCode } = req.body;
  if (!currentCode && !backupCode) {
    return next(new AppError('Provide a current TOTP code or a backup code to rotate your authenticator.', 400));
  }

  const user = await User.findById(req.user._id).select(
    '+twoFactorSecret +pendingTwoFactorSecret +lastMfaToken +backupCodes ' +
    '+mfaLockoutUntil +mfaFailedAttempts +twoFactorEnabled'
  );
  if (!user) return next(new AppError('User not found.', 404));

  if (!isMfaEnrolled(user)) {
    return next(new AppError('MFA not currently enabled on this account.', 400));
  }

  if (isMfaLocked(user)) {
    await auditMfaLockoutActive(req, user, req.user, 'Cycle');
    return next(new AppError('Too many attempts. Please try again later.', 429));
  }

  const attempt = await reserveMfaAttempt(user._id);
  if (!attempt.allowed) {
    await auditMfaLockoutActive(req, user, req.user, 'Cycle, concurrent');
    return next(new AppError('Too many attempts. Please try again later.', 429));
  }

  const secret = authenticator.generateSecret();
  const reset = {
    mfaFailedAttempts: 0,
    mfaLockoutUntil: null,
    pendingTwoFactorSecret: encryptMfaSecret(secret),
  };

  let claimed;
  if (backupCode) {
    const matchedHash = await findMatchingBackupHash(backupCode, user.backupCodes);
    if (!matchedHash) {
      await auditMfaFailure(req, user, req.user, attempt, 'Invalid backup code during MFA cycle attempt');
      return next(new AppError('Invalid backup code. Cycle request denied.', 401));
    }
    claimed = await User.findOneAndUpdate(
      { _id: user._id, backupCodes: matchedHash },
      { $pull: { backupCodes: matchedHash }, $set: reset },
      { new: true }
    );
    if (!claimed) return next(new AppError('Invalid backup code. Cycle request denied.', 401));
  } else {
    const plainSecret = decryptMfaSecret(user.twoFactorSecret);
    if (!authenticator.verify({ token: currentCode, secret: plainSecret })) {
      await auditMfaFailure(req, user, req.user, attempt, 'Invalid TOTP code during MFA cycle attempt');
      return next(new AppError('Invalid current TOTP code. Cycle request denied.', 401));
    }
    claimed = await User.findOneAndUpdate(
      { _id: user._id, lastMfaToken: { $ne: currentCode } },
      { $set: { ...reset, lastMfaToken: currentCode } },
      { new: true }
    );
    if (!claimed) return next(new AppError('Code already used. Wait for the next cycle.', 401));
  }

  const issuer = process.env.APP_NAME || 'MalForge Platform';
  const otpauth = authenticator.keyuri(user.email, issuer, secret);
  const qrCodeUrl = await qrcode.toDataURL(otpauth);

  await logAudit({
    action: 'MFA_CYCLE_INITIATED',
    req,
    actor: req.user,
    target: user.email,
    details: backupCode
      ? 'User initiated MFA device rotation using a backup code and received new QR code'
      : 'User initiated MFA device rotation and received new QR code',
  });

  return res.json({ secret, qrCodeUrl });
});

exports.mfaCycleVerify = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { code } = req.body;
  const user = await User.findById(req.user._id).select(
    '+twoFactorSecret +pendingTwoFactorSecret +lastMfaToken ' +
    '+mfaLockoutUntil +mfaFailedAttempts +twoFactorEnabled'
  );
  if (!user) return next(new AppError('User not found.', 404));

  if (!isMfaEnrolled(user)) {
    return next(new AppError('MFA not currently enabled on this account.', 400));
  }

  if (!user.pendingTwoFactorSecret) {
    return next(new AppError('No pending MFA configuration. Start with /mfa/cycle.', 400));
  }

  if (isMfaLocked(user)) {
    await auditMfaLockoutActive(req, user, req.user, 'Cycle Verify');
    return next(new AppError(TOO_MANY_ATTEMPTS, 429));
  }

  const attempt = await reserveMfaAttempt(user._id);
  if (!attempt.allowed) {
    await auditMfaLockoutActive(req, user, req.user, 'Cycle Verify, concurrent');
    return next(new AppError(TOO_MANY_ATTEMPTS, 429));
  }

  const pending = user.pendingTwoFactorSecret;
  const plainPending = decryptMfaSecret(pending);
  if (!authenticator.verify({ token: code, secret: plainPending })) {
    await auditMfaFailure(req, user, req.user, attempt, 'Invalid MFA cycle TOTP Code');
    return next(new AppError('Invalid authentication code.', 401));
  }

  const backup = await generateBackupCodes();

  // Single-use: only the request that still sees the SAME pending secret can finalise.
  const updated = await User.findOneAndUpdate(
    { _id: user._id, pendingTwoFactorSecret: pending },
    {
      $set: {
        twoFactorEnabled: true,
        twoFactorSecret: pending, // already encrypted
        pendingTwoFactorSecret: null,
        backupCodes: backup.hashed,
        lastMfaToken: code,
        mfaFailedAttempts: 0,
        mfaLockoutUntil: null,
      },
      $inc: { tokenVersion: 1 },
    },
    { new: true }
  );
  if (!updated) {
    return next(new AppError('No pending MFA configuration. Start with /mfa/cycle.', 400));
  }

  await logAudit({
    action: 'MFA_RESET',
    req,
    actor: req.user,
    target: user.email,
    details: 'User successfully cycled their Authenticator device. Other sessions invalidated.',
  });

  const token = signToken(updated);
  res.cookie('token', token, getCookieOptions());

  return res.json({
    message: 'Authenticator device successfully cycled. Store these recovery codes securely.',
    backupCodes: backup.plain,
  });
});

/**
 * Self-service regeneration of the 10 single-use recovery codes (e.g. when few remain).
 * Requires a fresh TOTP from the enrolled authenticator. Existing codes are invalidated.
 */
exports.mfaRegenerateBackupCodes = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { currentCode } = req.body;
  const user = await User.findById(req.user._id).select(
    '+twoFactorSecret +lastMfaToken +mfaLockoutUntil +mfaFailedAttempts +twoFactorEnabled'
  );
  if (!user) return next(new AppError('User not found.', 404));

  if (!isMfaEnrolled(user)) {
    return next(new AppError('MFA not currently enabled on this account.', 400));
  }

  if (isMfaLocked(user)) {
    await auditMfaLockoutActive(req, user, req.user, 'Backup Code Regeneration');
    return next(new AppError('Too many attempts. Please try again later.', 429));
  }

  const attempt = await reserveMfaAttempt(user._id);
  if (!attempt.allowed) {
    await auditMfaLockoutActive(req, user, req.user, 'Backup Code Regeneration, concurrent');
    return next(new AppError('Too many attempts. Please try again later.', 429));
  }

  const storedSecret = user.twoFactorSecret;
  const plainSecret = decryptMfaSecret(storedSecret);
  if (!authenticator.verify({ token: currentCode, secret: plainSecret })) {
    await auditMfaFailure(req, user, req.user, attempt, 'Invalid TOTP code during backup code regeneration');
    return next(new AppError('Invalid current TOTP code.', 401));
  }

  const backup = await generateBackupCodes();
  const updated = await User.findOneAndUpdate(
    { _id: user._id, twoFactorSecret: storedSecret, lastMfaToken: { $ne: currentCode } },
    {
      $set: {
        backupCodes: backup.hashed,
        lastMfaToken: currentCode,
        mfaFailedAttempts: 0,
        mfaLockoutUntil: null,
      },
    },
    { new: true }
  );
  if (!updated) {
    return next(new AppError('Code already used. Wait for the next cycle.', 401));
  }

  await logAudit({
    action: 'MFA_BACKUP_CODES_REGENERATED',
    req,
    actor: req.user,
    target: user.email,
    details: 'User regenerated MFA backup codes; previous codes invalidated.',
  });

  return res.json({
    message: 'New backup codes generated. Previous codes are no longer valid. Store these securely â€” they will NOT be shown again.',
    backupCodes: backup.plain,
  });
});

/**
 * Self-service account deactivation.
 * Sets isActive=false and bumps tokenVersion so all other sessions are
 * invalidated immediately. The user is logged out here too.
 */
exports.deactivateSelf = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { password } = req.body;
  if (!password) {
    return next(new AppError('Password is required to deactivate your account.', 400));
  }

  const user = await User.findById(req.user._id).select('+password +tokenVersion');
  if (!user) return next(new AppError('User not found.', 404));

  if (!(await user.comparePassword(password))) {
    await logAudit({
      action: 'ACCESS_DENIED',
      req,
      actor: user,
      details: 'Wrong password during self-deactivation',
    });
    return next(new AppError('Password is incorrect.', 401));
  }

  user.isActive = false;
  user.activatedAt = null;
  user.tokenVersion += 1;
  await user.save();

  await logAudit({
    action: 'USER_DEACTIVATED',
    req,
    actor: user,
    target: user.email,
    details: 'Self-initiated account deactivation â€” sessions invalidated',
  });

  res.clearCookie('token', getCookieOptions());
  return res.json({ message: 'Account deactivated. You have been logged out.' });
});

/**
 * Self-service permanent account deletion.
 * Permanently purges the User document AND the linked Profile document.
 * Irreversible â€” all enrolled progress, certifications, and data are removed.
 */
exports.deleteSelf = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { password } = req.body;
  if (!password) {
    return next(new AppError('Password is required to permanently delete your account.', 400));
  }

  const user = await User.findById(req.user._id).select('+password');
  if (!user) return next(new AppError('User not found.', 404));

  if (!(await user.comparePassword(password))) {
    await logAudit({
      action: 'ACCESS_DENIED',
      req,
      actor: user,
      details: 'Wrong password during self-account deletion',
    });
    return next(new AppError('Password is incorrect.', 401));
  }

  const { email, username, _id } = user;
  await User.findByIdAndDelete(_id);
  await Profile.findOneAndDelete({ user: _id });

  await logAudit({
    action: 'USER_DELETED',
    req,
    actor: user,
    target: email,
    details: `Self-initiated permanent account deletion for ${username}`,
  });

  res.clearCookie('token', getCookieOptions());
  return res.json({ message: 'Your account and all associated data have been permanently deleted.' });
});

exports.logout = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user._id).select('+tokenVersion');
  if (user) {
    user.tokenVersion += 1;
    await user.save();
  }
  res.clearCookie('token', getCookieOptions());
  return res.json({ message: 'Logged out. All sessions have been invalidated.' });
});

exports.getMe = catchAsync(async (req, res) => {
  const { profile } = await ensureProfile(req.user, { req, reason: 'session verification getMe' });
  const enrolledTracks = profile?.enrolledTracks || [];
  const enrolledCourses = [];

  if (req.user.role === 'admin') {
    enrolledCourses.push('windows', 'android');
  } else {
    if (enrolledTracks.some((t) => (t.courseId === 'windows' || (t.trackId && t.trackId.startsWith('WIN'))) && t.status !== 'Paused')) {
      enrolledCourses.push('windows');
    }
    if (enrolledTracks.some((t) => (t.courseId === 'android' || (t.trackId && t.trackId.startsWith('AND'))) && t.status !== 'Paused')) {
      enrolledCourses.push('android');
    }
  }

  return res.json({
    user: {
      id: req.user._id,
      username: req.user.username,
      email: req.user.email,
      role: req.user.role,
      sidebarPermissions: req.user.sidebarPermissions || ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support'],
      completedCards: req.user.completedCards || [],
      lastLoginAt: req.user.lastLoginAt,
      lastLoginIp: req.user.lastLoginIp || null,
      loginCount: req.user.loginCount || 0,
      isActive: req.user.isActive,
      twoFactorEnabled: req.user.twoFactorEnabled,
      enrolledCourses,
      enrolledTracks,
    },
  });
});

// â”€â”€ PASSWORD MANAGEMENT â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

exports.changePassword = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { currentPassword, newPassword } = req.body;

  if (currentPassword === newPassword) {
    return next(new AppError('New password must differ from current password.', 400));
  }

  const user = await User.findById(req.user._id).select('+password +tokenVersion');
  if (!user) return next(new AppError('User not found.', 404));

  if (!(await user.comparePassword(currentPassword))) {
    await logAudit({
      action: 'ACCESS_DENIED',
      req,
      actor: user,
      details: 'Wrong current password during password change',
    });
    return next(new AppError('Current password is incorrect.', 401));
  }

  user.password = newPassword;
  user.tokenVersion += 1;
  // AUDIT FIX-5: Clear any pending reset token so it can't be used after password change
  user.passwordResetToken = null;
  user.passwordResetExpires = null;
  await user.save();

  await logAudit({
    action: 'PASSWORD_CHANGED',
    req,
    actor: user,
    target: user.email,
    details: 'Self-initiated password change',
  });

  const token = signToken(user);
  res.cookie('token', token, getCookieOptions());
  return res.json({
    message: 'Password changed. All other sessions have been logged out.',
    token,
  });
});

exports.adminResetPassword = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  if (req.params.id === req.user._id.toString()) {
    return next(new AppError('Use /change-password to update your own password.', 400));
  }

  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) return next(new AppError('User not found.', 404));

  user.password = req.body.newPassword;
  user.tokenVersion += 1;
  // AUDIT FIX-5: Clear any pending reset token so it can't be used after admin reset
  user.passwordResetToken = null;
  user.passwordResetExpires = null;
  await user.save();

  await logAudit({
    action: 'PASSWORD_RESET',
    req,
    actor: req.user,
    target: user.email,
    details: `Admin reset password for ${user.username}`,
  });

  return res.json({ message: `Password reset for ${user.username}. All their sessions invalidated.` });
});

// â”€â”€ USER MANAGEMENT â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

exports.generateInvite = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { email, courseId = 'windows' } = req.body;

  const exists = await User.findOne({ email });
  if (exists) return next(new AppError('A user already exists with this email.', 409));

  const pendingInvite = await InviteCode.findOne({
    email,
    used: false,
    expiresAt: { $gt: new Date() },
  });
  if (pendingInvite) {
    return next(new AppError('An active invite for this email already exists.', 409));
  }

  const code = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

  await InviteCode.create({ code, email, createdBy: req.user._id, expiresAt, courseId });

  const appUrl = process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',')[0] : `http://localhost:3000`;
  const fullInviteUrl = `${appUrl}/invite?token=${code}`;

  let mailDelivered = true;
  await sendMail({
    to: email,
    subject: 'MalForge LMS - Your Invitation',
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
        <h2 style="color: #e94560;">Welcome to MalForge LMS</h2>
        <p>You have been invited to join the platform.</p>
        <p>Click the link below to verify your email and complete your registration:</p>
        <div style="margin: 30px 0;">
          <a href="${fullInviteUrl}" style="background-color: #e94560; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold;">Complete Registration</a>
        </div>
        <p style="font-size: 0.9em; color: #666;">Or copy and paste this URL into your browser:<br/>
        <a href="${fullInviteUrl}">${fullInviteUrl}</a></p>
        <p style="font-size: 0.85em; color: #888;">This invite is valid for a single use and expires in 7 days.</p>
      </div>
    `
  }).catch(err => {
    mailDelivered = false;
    logger.warn({ err: err.message, email, reqId: req.id }, '[INVITE] Failed to send invite email â€” delivery failed');
  });

  await logAudit({
    action: 'INVITE_CREATED',
    req,
    actor: req.user,
    target: email,
    details: 'Generated email-bound invite code',
  });

  // Return code upon creation so the authorized administrator can copy the link
  return res.status(201).json({
    code,
    email,
    expiresAt,
    courseId,
    mailDelivered,
    message: mailDelivered ? 'Invitation sent successfully.' : 'Invite generated. Email delivery failed â€” please share the link manually.',
  });
});

exports.listInvites = catchAsync(async (req, res, next) => {
  // Allow admins to view invite codes to support students whose email deliveries fail
  const invites = await InviteCode.find()
    .populate('createdBy', 'username email')
    .sort({ createdAt: -1 })
    .lean();
  return res.json(invites);
});

exports.deleteInvite = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const invite = await InviteCode.findByIdAndDelete(req.params.id);
  if (!invite) return next(new AppError('Invite not found.', 404));

  await logAudit({
    action: 'INVITE_DELETED',
    req,
    actor: req.user,
    target: invite.email,
    details: 'Revoked email-bound invite code',
  });

  return res.json({ message: 'Invite revoked.' });
});

exports.verifyInvite = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const invite = await InviteCode.findOne({
    code: req.params.code,
    used: false,
    expiresAt: { $gt: new Date() },
  }).lean();

  if (!invite) return next(new AppError('Invalid or expired invite.', 404));

  // HIGH-01 fix: Return a masked email instead of the full address.
  // The full email exposed here becomes an email-harvesting oracle â€” anyone who
  // intercepts an invite URL can call this endpoint to learn the victim's email
  // without registering. A masked form (u***@domain.com) confirms the right
  // recipient without enabling phishing enumeration.
  const [localPart, domain] = invite.email.split('@');
  const maskedLocal = localPart.slice(0, Math.min(2, localPart.length)) + '***';
  const maskedEmail = `${maskedLocal}@${domain}`;

  return res.json({ email: maskedEmail });
});

exports.registerInvite = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { code, username, password } = req.body;

  // â”€â”€ CRIT-03 fix: Removed TOCTOU pre-check username findOne.
  // The unique index on User.username is the authoritative uniqueness guarantee.
  // A pre-check creates a race window where two concurrent requests with the same
  // username can both pass before either has committed to the DB.
  // We rely solely on the E11000 at User.create() instead.

  // Atomically claim the invite. If this succeeds, we own the invite exclusively.
  const invite = await InviteCode.findOneAndUpdate(
    { code, used: false, expiresAt: { $gt: new Date() } },
    { $set: { used: true } },
    { new: false }
  );
  if (!invite) {
    return next(new AppError('Invalid or expired invite link.', 400));
  }

  // â”€â”€ CRIT-02 fix: try/finally ensures the invite is ALWAYS restored to used:false
  // on ANY failure path (not just E11000). This prevents orphaned invites and
  // permanent email lockouts when User.create() or Profile.create() fails.
  // MED-02 fix: rollback uses invite._id (the fetched document's authoritative key)
  // rather than req.body.code (user-controlled input).
  let user = null;
  try {
    user = await User.create({
      username,
      email: invite.email,
      password,
      role: 'user',
      isActive: false,
      activatedAt: null,
    });

    // Determine tracks to provision based on invite's target course
    const targetCourse = invite.courseId || 'windows';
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

    // HIGH-04 fix: 'Java/Kotlin' is the correct language key for android students.
    // It is now included in the route validator and ProfilePage dropdown.
    const preferredLanguage = (targetCourse === 'android' || targetCourse === 'both')
      ? 'Java/Kotlin'
      : 'C/C++';

    // Profile creation â€” atomic and idempotent via ensureProfile
    const registrationProfile = buildRegistrationProfile(username, targetCourse);
    await ensureProfile(user, {
      defaults: registrationProfile,
      req,
      reason: 'self-registration via invite',
    });

    // Mark the invite as consumed by the newly created user
    await InviteCode.findByIdAndUpdate(invite._id, { $set: { usedBy: user._id } });

    await logAudit({
      action: 'USER_CREATED',
      req,
      actor: user,
      target: user.email,
      details: 'Self-registered via invite code',
    });

    await logAudit({
      action: 'INVITE_CONSUMED',
      req,
      actor: user,
      target: invite.email,
      details: `Invite consumed by ${username}`,
    });

    // HIGH-05 fix: Notify all admins that a new account is pending activation.
    // Without this, admins have no signal that a registration occurred and
    // accounts silently accumulate as isActive:false indefinitely.
    // This notification is fire-and-forget â€” failure must not block registration.
    User.find({ role: 'admin', isActive: true })
      .select('email username')
      .lean()
      .then((admins) => {
        const adminEmails = admins.map((a) => a.email).filter(Boolean);
        if (!adminEmails.length) return;
        const appUrl = process.env.ALLOWED_ORIGINS
          ? process.env.ALLOWED_ORIGINS.split(',')[0].trim()
          : 'http://localhost:3000';
        return sendMail({
          to: adminEmails.join(','),
          subject: 'MalForge LMS â€” New User Registration Pending Activation',
          html: emailTemplates.adminActivationNotification({
            username,
            email: invite.email,
            courseId: invite.courseId || 'windows',
            registeredAt: new Date().toUTCString(),
            adminUrl: `${appUrl}/admin`,
          }),
        });
      })
      .catch((err) => {
        logger.warn({ err: err.message, username }, '[REGISTER] Admin notification email failed â€” non-critical');
      });

    return res.status(201).json({ message: 'Registration successful. Your account is pending administrator activation.' });
  } catch (err) {
    // â”€â”€ Transactional rollback: prevent orphaned User or permanently burned Invite â”€â”€
    if (user && user._id) {
      // User was created but Profile.create() or subsequent setup failed.
      // Roll back the created user to prevent orphaned / unprovisioned accounts.
      await User.findByIdAndDelete(user._id).catch((rbUserErr) => {
        logger.error({ err: rbUserErr.message, userId: user._id }, '[REGISTER] User rollback failed');
      });
    }

    // Always restore the invite so it remains usable
    await InviteCode.findByIdAndUpdate(invite._id, { $set: { used: false, usedBy: null } }).catch((rbErr) => {
      logger.error({ err: rbErr.message, inviteId: invite._id }, '[REGISTER] Invite rollback failed â€” manual intervention required');
    });

    if (err.code === 11000) {
      const isEmailCollision = err.keyPattern && err.keyPattern.email;
      return next(new AppError(
        isEmailCollision
          ? 'An account with this email address already exists.'
          : 'Username already in use. Please choose a different username.',
        409
      ));
    }

    return next(err);
  }
});

exports.listUsers = catchAsync(async (req, res, next) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 50));
  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find()
      .select('-__v -password -twoFactorSecret -pendingTwoFactorSecret -backupCodes')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(),
  ]);

  // Enrich users with their enrolled course tracks for Admin inspection & filtering
  const userIds = users.map((u) => u._id);
  const profiles = await Profile.find({ user: { $in: userIds } }).select('user enrolledTracks').lean();
  const profileMap = new Map();
  profiles.forEach((p) => profileMap.set(p.user.toString(), p.enrolledTracks || []));

  const enrichedUsers = users.map((u) => {
    const tracks = profileMap.get(u._id.toString()) || [];
    const enrolledCourses = [];
    if (u.role === 'admin') {
      enrolledCourses.push('windows', 'android');
    } else {
      if (tracks.some((t) => (t.courseId === 'windows' || (t.trackId && t.trackId.startsWith('WIN'))) && t.status !== 'Paused')) {
        enrolledCourses.push('windows');
      }
      if (tracks.some((t) => (t.courseId === 'android' || (t.trackId && t.trackId.startsWith('AND'))) && t.status !== 'Paused')) {
        enrolledCourses.push('android');
      }
    }
    return {
      ...u,
      enrolledCourses,
      enrolledTracks: tracks,
    };
  });

  return res.json({ users: enrichedUsers, total, page, pages: Math.ceil(total / limit) });
});

exports.toggleActive = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  if (req.params.id === req.user._id.toString()) {
    return next(new AppError('Cannot deactivate your own account.', 400));
  }

  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) return next(new AppError('User not found.', 404));

  const wasActive = user.isActive;
  user.isActive = !user.isActive;
  user.activatedAt = user.isActive ? new Date() : null;

  if (wasActive && !user.isActive) {
    user.tokenVersion += 1;
  }

  await user.save();

  await logAudit({
    action: user.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    req,
    actor: req.user,
    target: user.email,
    details: user.isActive
      ? `Activated by ${req.user.username}`
      : `Deactivated by ${req.user.username} â€” sessions invalidated`,
  });

  return res.json({
    user: {
      id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      activatedAt: user.activatedAt,
    },
  });
});

exports.unlockAfterPasswordReset = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const user = await User.findById(req.params.id);
  if (!user) return next(new AppError('User not found.', 404));
  if (user.role === 'admin') return next(new AppError('This recovery unlock is only for student accounts.', 400));
  if (!user.passwordResetPendingUnlock) {
    return next(new AppError('This student account is not waiting for a password-reset unlock.', 409));
  }

  user.passwordResetPendingUnlock = false;
  await user.save();

  await logAudit({
    action: 'USER_ACTIVATED',
    req,
    actor: req.user,
    target: user.email,
    details: `Password-reset account lock cleared by ${req.user.username}`,
  });

  return res.json({ message: `Account unlocked for ${user.username}. They can now sign in with their new password.` });
});

exports.updateUser = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  if (req.params.id === req.user._id.toString() && req.body.role && req.body.role !== req.user.role) {
    return next(new AppError('Admins cannot change their own role via this endpoint.', 400));
  }

  const user = await User.findById(req.params.id);
  if (!user) return next(new AppError('User not found.', 404));

  const { role, adminNotes, sidebarPermissions } = req.body;
  if (role) {
    user.role = role;
    if (role === 'admin') user.passwordResetPendingUnlock = false;
  }
  if (adminNotes !== undefined) user.adminNotes = adminNotes;
  if (sidebarPermissions !== undefined) user.sidebarPermissions = sidebarPermissions;
  await user.save();

  await logAudit({
    action: 'USER_UPDATED',
    req,
    actor: req.user,
    target: user.email,
    details: [role ? `role=${role}` : '', adminNotes !== undefined ? 'notes updated' : '', sidebarPermissions !== undefined ? `sidebar permissions=${sidebarPermissions.join(',')}` : '']
      .filter(Boolean).join(', '),
  });

  return res.json({ user });
});

exports.deleteUser = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  if (req.params.id === req.user._id.toString()) {
    return next(new AppError('Cannot delete your own account.', 400));
  }

  const user = await User.findById(req.params.id);
  if (!user) return next(new AppError('User not found.', 404));

  const { email, username } = user;
  await User.findByIdAndDelete(req.params.id);
  await Profile.findOneAndDelete({ user: req.params.id });

  await logAudit({
    action: 'USER_DELETED',
    req,
    actor: req.user,
    target: email,
    details: `Deleted user ${username}`,
  });

  return res.json({ message: 'User deleted.' });
});

exports.resetUserMFA = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  if (req.user && req.user._id && req.user._id.toString() === req.params.id.toString()) {
    return next(new AppError('Administrators cannot reset MFA on their own account via this endpoint. Use device rotation instead.', 400));
  }

  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) return next(new AppError('User not found.', 404));

  user.twoFactorEnabled = false;
  user.twoFactorSecret = null;
  user.pendingTwoFactorSecret = null;
  user.backupCodes = [];
  user.mfaFailedAttempts = 0;
  user.mfaLockoutUntil = null;
  user.tokenVersion += 1;
  await user.save();

  await logAudit({
    action: 'MFA_RESET',
    req,
    actor: req.user,
    target: user.email,
    details: 'Administrator stripped MFA binding. Sessions invalidated.',
  });

  return res.json({ message: `MFA reset for ${user.username}. They must set it up again on next login.` });
});

exports.clearUserLockout = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const user = await User.findById(req.params.id);
  if (!user) return next(new AppError('User not found.', 404));

  user.mfaFailedAttempts = 0;
  user.mfaLockoutUntil = null;
  await user.save();

  await logAudit({
    action: 'MFA_LOCKOUT_CLEARED',
    req,
    actor: req.user,
    target: user.email,
    details: 'Administrator cleared MFA rate-limit lockout.',
  });

  return res.json({ message: `Lockout cleared for ${user.username}.` });
});

exports.invalidateUserSessions = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) return next(new AppError('User not found.', 404));

  user.tokenVersion += 1;
  await user.save();

  await logAudit({
    action: 'SESSIONS_INVALIDATED',
    req,
    actor: req.user,
    target: user.email,
    details: `All sessions invalidated for ${user.username}`,
  });

  return res.json({ message: `All sessions invalidated for ${user.username}.` });
});

exports.invalidateAllSessions = catchAsync(async (req, res, next) => {
  await User.updateMany(
    { _id: { $ne: req.user._id } },
    { $inc: { tokenVersion: 1 } }
  );

  await logAudit({
    action: 'ALL_SESSIONS_INVALIDATED',
    req,
    actor: req.user,
    details: 'All user sessions invalidated (admin self excluded)',
  });

  return res.json({ message: 'All user sessions invalidated. They will need to log in again.' });
});

// â”€â”€ AUDIT LOGS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

exports.listAuditLogs = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { page = 1, limit = 50, action, actor } = req.query;
  const { safePage, safeLimit } = clampPagination(page, limit);

  const filter = {};
  if (action) filter.action = action;
  if (actor) filter.actorName = { $regex: escapeRegex(actor), $options: 'i' };

  const skip = (safePage - 1) * safeLimit;
  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return res.json({ logs, total, page: safePage, pages: Math.ceil(total / safeLimit) });
});

exports.listMyAuditLogs = catchAsync(async (req, res) => {
  const { safePage, safeLimit } = clampPagination(req.query.page || 1, req.query.limit || 50);
  const filter = { actor: req.user._id };
  const skip = (safePage - 1) * safeLimit;
  const [logs, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  return res.json({ logs, total, page: safePage, pages: Math.ceil(total / safeLimit) });
});

// â”€â”€ PASSWORD RESET â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * POST /api/auth/forgot-password
 *
 * SECURITY DESIGN:
 *  - Always returns HTTP 200 with an identical generic message regardless of
 *    whether the email exists. This prevents user-enumeration attacks where an
 *    attacker could probe which emails are registered.
 *  - The token is generated with crypto.randomBytes(32) = 256-bit entropy.
 *  - ONLY the SHA-256 hash of the token is stored in the DB. The plaintext is
 *    sent via email and never persisted. A DB breach cannot reveal usable tokens.
 *  - Token expires in 1 hour (PASSWORD_RESET_TTL_MS).
 *  - If an active unexpired token already exists for this user it is overwritten,
 *    preventing token accumulation attacks.
 */
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

exports.forgotPassword = catchAsync(async (req, res) => {
  if (!validate(req, () => { })) {
    // Even on validation failure return generic 200 to avoid email enumeration
    return res.status(200).json({
      message: 'If that email is registered, a reset link has been sent.'
    });
  }

  const { email } = req.body;
  const GENERIC_OK = { message: 'If that email is registered, a reset link has been sent.' };

  // â”€â”€ Find user (select reset token fields which are normally excluded) â”€â”€â”€â”€â”€â”€
  const user = await User.findOne({ email: email.toLowerCase().trim() })
    .select('+passwordResetToken +passwordResetExpires');

  if (!user) {
    // SECURITY: Do NOT reveal whether this email is registered.
    // Introduce a small constant-time delay to mitigate timing oracle attacks.
    await new Promise((r) => setTimeout(r, 200 + Math.floor(Math.random() * 100)));
    await logAudit({
      action: 'PASSWORD_RESET',
      req,
      target: email,
      details: 'Forgot-password request for non-existent email (enumeration guard)',
    });
    return res.status(200).json(GENERIC_OK);
  }

  if (!user.isActive) {
    // AUDIT FIX-1: Add artificial delay to match non-existent-email path.
    // Without this, inactive accounts returned instantly (~15ms) while non-existent
    // emails had a 200-300ms delay, leaking account activation status.
    await new Promise((r) => setTimeout(r, 200 + Math.floor(Math.random() * 100)));
    // Do not reveal account existence but also don't send email to inactive accounts.
    await logAudit({
      action: 'PASSWORD_RESET',
      req,
      target: email,
      details: 'Forgot-password blocked: account inactive',
    });
    return res.status(200).json(GENERIC_OK);
  }

  // â”€â”€ Generate token (plaintext for email, hash for DB) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const plainToken = crypto.randomBytes(32).toString('hex');  // 64-char hex, 256-bit
  const hashedToken = crypto.createHash('sha256').update(plainToken).digest('hex');
  const expires = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

  user.passwordResetToken = hashedToken;
  user.passwordResetExpires = expires;
  // Save without running the full password pre-save hook (password not modified)
  await user.save({ validateBeforeSave: false });

  // â”€â”€ Build reset URL â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const appUrl = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',')[0].trim()
    : 'http://localhost:3000';
  const resetUrl = `${appUrl}/reset-password/${plainToken}`;

  // â”€â”€ AUDIT FIX-1: Send email asynchronously to eliminate timing oracle â”€â”€â”€â”€â”€â”€
  // Previously `await sendMail()` blocked the HTTP response for 1-4 seconds on
  // valid accounts (full SMTP TLS handshake) while non-existent emails returned in
  // ~300ms â€” completely defeating the anti-enumeration defense. Now email dispatch
  // is non-blocking so all code paths return in similar time.
  const userId = user._id;
  const userEmail = user.email;
  sendMail({
    to: userEmail,
    subject: 'MalForge LMS â€” Password Reset Request',
    html: emailTemplates.passwordResetRequest({
      username: user.username,
      resetUrl,
      ip: req.ip,
      expiresIn: '1 hour',
    }),
  }).then(() => {
    logger.info({ userId, reqId: req.id }, '[PASSWORD_RESET] Reset email dispatched');
  }).catch(async (mailErr) => {
    // Roll back token if email cannot be delivered â€” better to force a retry
    // than to have a DB token with no email sent.
    logger.error({ err: mailErr.message, userId }, '[PASSWORD_RESET] Email delivery failed â€” rolling back token');
    try {
      await User.updateOne(
        { _id: userId },
        { $set: { passwordResetToken: null, passwordResetExpires: null } }
      );
    } catch (rollbackErr) {
      logger.error({ err: rollbackErr.message, userId }, '[PASSWORD_RESET] Token rollback also failed');
    }
  });

  await logAudit({
    action: 'PASSWORD_RESET',
    req,
    actor: user,
    target: userEmail,
    details: 'Password reset email dispatched',
  });

  return res.status(200).json(GENERIC_OK);
});

/**
 * POST /api/auth/reset-password
 *
 * SECURITY DESIGN:
 *  - AUDIT FIX-4: Token is now in the request body (not URL) to prevent
 *    plaintext tokens from leaking into server/proxy access logs.
 *  - Looks up user by SHA-256 hash of the token.
 *  - Checks expiry atomically in the DB query (never trusts a stale document).
 *  - Uses constant-time comparison (crypto.timingSafeEqual) to compare hashes.
 *  - Clears token fields BEFORE writing the new password to ensure the token
 *    is single-use even if the password update fails partway.
 *  - Bumps tokenVersion to invalidate ALL existing JWT sessions.
 *  - MFA is NOT reset â€” user must still pass 2FA on next login.
 *  - Sends a confirmation email so the user is alerted if they didn't initiate this.
 */
exports.resetPassword = catchAsync(async (req, res, next) => {
  if (!validate(req, next)) return;

  const { token, password } = req.body;

  // â”€â”€ Hash the incoming token to match what's stored in DB â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

  // â”€â”€ Find user with a valid (non-expired) token â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // We query by hash AND expiry so an expired token never matches.
  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: new Date() },
  }).select('+password +passwordResetToken +passwordResetExpires +tokenVersion');

  if (!user) {
    return next(new AppError('Reset link is invalid or has expired. Please request a new one.', 400));
  }

  // â”€â”€ Constant-time comparison guard (defence-in-depth vs timing attacks) â”€â”€â”€
  const storedBuf = Buffer.from(user.passwordResetToken, 'utf8');
  const incomingBuf = Buffer.from(hashedToken, 'utf8');
  if (storedBuf.length !== incomingBuf.length || !crypto.timingSafeEqual(storedBuf, incomingBuf)) {
    return next(new AppError('Reset link is invalid or has expired. Please request a new one.', 400));
  }

  // â”€â”€ Clear token FIRST (single-use enforcement) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // This is done before writing the new password so even a partial failure
  // invalidates the token â€” the user can request a fresh one.
  user.passwordResetToken = null;
  user.passwordResetExpires = null;

  // â”€â”€ Set new password + invalidate all existing sessions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  user.password = password;        // Pre-save hook hashes this
  if (user.role !== 'admin') user.passwordResetPendingUnlock = true;
  user.tokenVersion += 1;          // Invalidates ALL JWTs signed before this moment
  // Save: triggers password pre-save hash hook
  await user.save();

  await logAudit({
    action: 'PASSWORD_RESET',
    req,
    actor: user,
    target: user.email,
    details: 'Password successfully reset via email token; all sessions invalidated',
  });

  logger.info({ userId: user._id, reqId: req.id }, '[PASSWORD_RESET] Password reset complete, sessions invalidated');

  // â”€â”€ Send confirmation email (fire-and-forget â€” don't block the response) â”€â”€
  const appUrl = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',')[0].trim()
    : 'http://localhost:3000';

  sendMail({
    to: user.email,
    subject: 'MalForge LMS â€” Password Reset Confirmation',
    html: emailTemplates.passwordResetSuccess({
      username: user.username,
      ip: req.ip,
      resetAt: new Date().toUTCString(),
      loginUrl: `${appUrl}/login`,
    }),
  }).catch((err) => {
    logger.warn({ err: err.message, userId: user._id }, '[PASSWORD_RESET] Confirmation email failed â€” non-critical');
  });

  return res.status(200).json({
    message: user.role === 'admin'
      ? 'Password reset successful. All sessions have been invalidated. Please log in with your new password.'
      : 'Password reset successful. Your account is locked until an administrator unlocks it. Please contact the administrator using your registered email address.',
  });
});
