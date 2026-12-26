const express = require('express');
const rateLimit = require('express-rate-limit');
const { MongoStore } = require('rate-limit-mongo');
const { body, param, query } = require('express-validator');
const { auth, isAdmin } = require('../middleware/auth');
const authController = require('../controllers/authController');
const { PASSWORD_REGEX, PASSWORD_MIN_LENGTH, PASSWORD_POLICY_MSG, VALID_ROLES } = require('../utils/validators');

const router = express.Router();
const isProd = process.env.NODE_ENV === 'production';

const buildStore = (collection, ttlMs) =>
  isProd
    ? new MongoStore({
      uri: process.env.MONGO_URI,
      collectionName: collection,
      expireTimeMs: ttlMs,
    })
    : undefined;

const isTest = process.env.NODE_ENV === 'test';

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 1000 : (isProd ? 50 : 200),
  standardHeaders: true,
  legacyHeaders: false,
  store: buildStore('rl_login', 15 * 60 * 1000),
  message: { message: 'Too many login attempts. Please try again in 15 minutes.' },
  skipSuccessfulRequests: true,
});

const mfaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 1000 : (isProd ? 20 : 100),
  standardHeaders: true,
  legacyHeaders: false,
  store: buildStore('rl_mfa', 15 * 60 * 1000),
  message: { message: 'Too many MFA attempts from this IP. Please try again later.' },
});

const inviteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: isTest ? 1000 : (isProd ? 20 : 100),
  store: buildStore('rl_invite', 60 * 60 * 1000),
  message: { message: 'Too many invite requests.' },
});

const verifyInviteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 1000 : (isProd ? 30 : 100),
  store: buildStore('rl_verify_invite', 15 * 60 * 1000),
  message: { message: 'Too many verification attempts.' },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: isTest ? 1000 : (isProd ? 10 : 100),
  store: buildStore('rl_register', 60 * 60 * 1000),
  message: { message: 'Too many registration attempts.' },
});

// Strict throttle on forgot-password: prevents large-scale email spam and account enumeration
// via timing. 3 requests/hr in prod is generous for a legitimate user.
const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: isTest ? 1000 : (isProd ? 3 : 100),
  store: buildStore('rl_forgot_password', 60 * 60 * 1000),
  message: { message: 'Too many password reset requests. Please try again in 1 hour.' },
  skipSuccessfulRequests: false, // Count every request regardless of response status
});

// Separate limiter for the token submission (prevents brute-force on token param)
const resetPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: isTest ? 1000 : (isProd ? 5 : 100),
  store: buildStore('rl_reset_password', 60 * 60 * 1000),
  message: { message: 'Too many password reset attempts. Please request a new link.' },
});

const passwordValidators = [
  body('password')
    .isLength({ min: PASSWORD_MIN_LENGTH })
    .withMessage(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
    // AUDIT FIX-7: Cap at 128 chars. bcrypt truncates at 72 bytes internally;
    // excessively long passwords waste CPU without adding security.
    .isLength({ max: 128 })
    .withMessage('Password must not exceed 128 characters')
    .matches(PASSWORD_REGEX)
    .withMessage(PASSWORD_POLICY_MSG),
];

const newPasswordValidators = [
  body('newPassword')
    .isLength({ min: PASSWORD_MIN_LENGTH })
    .withMessage(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
    .isLength({ max: 128 })
    .withMessage('Password must not exceed 128 characters')
    .matches(PASSWORD_REGEX)
    .withMessage(PASSWORD_POLICY_MSG),
];

// Prevent caching of responses containing secrets, temp tokens, QR codes, or recovery codes
const noStore = (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
};

// ── AUTHENTICATION ────────────────────────────────────────────────────────────

router.post(
  '/login',
  noStore,
  loginLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required').trim(),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  authController.login
);

router.post('/mfa/setup', noStore, mfaLimiter, authController.verifyTempMfaToken, authController.mfaSetup);

router.post(
  '/mfa/verify',
  noStore,
  mfaLimiter,
  authController.verifyTempMfaToken,
  [
    body('code')
      .isString()
      .trim()
      .matches(/^\d{6}$/)
      .withMessage('6-digit numeric TOTP code required'),
  ],
  authController.mfaVerify
);

router.post(
  '/mfa/recover',
  noStore,
  mfaLimiter,
  authController.verifyTempMfaToken,
  [
    body('code')
      .isString()
      .trim()
      .customSanitizer(v => (typeof v === 'string' ? v.replace(/[\s-]/g, '').toLowerCase() : v))
      .matches(/^[a-f0-9]{10}$/)
      .withMessage('10-character backup code required'),
  ],
  authController.mfaRecover
);

router.post(
  '/mfa/cycle',
  auth,
  noStore,
  mfaLimiter,
  [
    body('currentCode')
      .optional()
      .isString()
      .trim()
      .matches(/^\d{6}$/)
      .withMessage('6-digit numeric current TOTP code required'),
    body('backupCode')
      .optional()
      .isString()
      .trim()
      .customSanitizer(v => (typeof v === 'string' ? v.replace(/[\s-]/g, '').toLowerCase() : v))
      .matches(/^[a-f0-9]{10}$/)
      .withMessage('10-character backup code required'),
    body().custom((value, { req }) => {
      if (!req.body.currentCode && !req.body.backupCode) {
        throw new Error('Provide a current TOTP code or a backup code to rotate your authenticator');
      }
      return true;
    }),
  ],
  authController.mfaCycle
);

router.post(
  '/mfa/cycle-verify',
  auth,
  noStore,
  mfaLimiter,
  [
    body('code')
      .isString()
      .trim()
      .matches(/^\d{6}$/)
      .withMessage('6-digit numeric TOTP code required'),
  ],
  authController.mfaCycleVerify
);

router.post(
  '/mfa/backup-codes/regenerate',
  auth,
  noStore,
  mfaLimiter,
  [
    body('currentCode')
      .isString()
      .trim()
      .matches(/^\d{6}$/)
      .withMessage('6-digit numeric current TOTP code required'),
  ],
  authController.mfaRegenerateBackupCodes
);

router.post('/logout', auth, authController.logout);

// ── SELF-SERVICE ACCOUNT LIFECYCLE (Danger Zone) ─────────────────────────────

router.post(
  '/deactivate',
  auth,
  [body('password').notEmpty().withMessage('Password is required')],
  authController.deactivateSelf
);

router.post(
  '/delete-account',
  auth,
  [body('password').notEmpty().withMessage('Password is required')],
  authController.deleteSelf
);

router.get('/me', auth, authController.getMe);

// ── PASSWORD MANAGEMENT ──────────────────────────────────────────────────────

router.post(
  '/change-password',
  auth,
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    ...newPasswordValidators,
  ],
  authController.changePassword
);

router.post(
  '/users/:id/reset-password',
  auth,
  isAdmin,
  [
    param('id').isMongoId().withMessage('Invalid user ID'),
    ...newPasswordValidators,
  ],
  authController.adminResetPassword
);

// ── USER MANAGEMENT ─────────────────────────────────────────────────────────

router.post(
  '/invites/generate',
  auth,
  isAdmin,
  inviteLimiter,
  [
    // CRIT-04 fix: Removed normalizeEmail() — it mutates plus-addressed emails
    // (user+tag@company.com → user@company.com), silently binding the invite to
    // the wrong address. Manual lowercase normalization is used instead.
    body('email')
      .isEmail().withMessage('Valid email is required')
      .trim()
      .toLowerCase(),
    body('courseId').optional().isIn(['windows', 'android', 'both']).withMessage('courseId must be windows, android, or both'),
  ],
  authController.generateInvite
);

router.get('/invites', auth, isAdmin, authController.listInvites);

router.delete(
  '/invites/:id',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid invite ID')],
  authController.deleteInvite
);

router.get(
  '/invites/verify/:code',
  verifyInviteLimiter,
  [param('code').isString().isLength({ min: 64, max: 64 }).withMessage('Invalid code format')],
  authController.verifyInvite
);

// ─────────────────────────────────────────────────────────────────────────────
// LOW-03 — CSRF THREAT MODEL FOR REGISTRATION ENDPOINT
// ─────────────────────────────────────────────────────────────────────────────
//
// Q: Is POST /api/auth/register-invite vulnerable to Cross-Site Request Forgery?
//
// SHORT ANSWER: No — CSRF is not an applicable attack here. The route is
// comprehensively protected by a layered set of controls that together provide
// stronger-than-CSRF-token guarantees.
//
// MITIGATIONS IN DEPTH:
//
//  1. INVITE CODE SECRET (Primary Defense)
//     Every request must supply a cryptographically random 64-character hex code
//     (256-bit entropy, generated by crypto.randomBytes(32)). This code is
//     delivered exclusively via email and is single-use. A CSRF attacker
//     operating from a cross-origin page has no way to obtain this code —
//     it is never stored in a cookie, never in localStorage, and never returned
//     by any unauthenticated API endpoint. Without the correct code the request
//     is rejected at L686 of authController.js before any state is mutated.
//
//  2. Content-Type: application/json (Same-Origin Constraint)
//     This endpoint only processes JSON bodies (see `express.json()` in index.js).
//     A classic cross-site HTML form submission always sends
//     application/x-www-form-urlencoded or multipart/form-data — Express rejects
//     these with an empty body, so `body('code')` validation fails immediately.
//     The Fetch API with JSON body is blocked by browsers from cross-origin
//     contexts without an explicit CORS preflight that returns the caller's
//     origin in Access-Control-Allow-Origin (which our strict CORS policy does
//     not grant to arbitrary origins).
//
//  3. CORS Policy (index.js)
//     In production, `ALLOWED_ORIGINS` is an explicit whitelist. Cross-origin
//     fetch requests from non-whitelisted origins are rejected by the browser
//     before the request body reaches the server.
//
//  4. Rate Limiting (registerLimiter above)
//     Max 10 registration attempts per IP per hour in production, preventing
//     any automated cross-origin spray even if the above controls were bypassed.
//
//  5. No Ambient Credentials
//     This route does NOT require the caller to be authenticated (no `auth`
//     middleware). CSRF attacks exploit ambient credentials (session cookies,
//     HttpOnly tokens). Since registration is unauthenticated and the invite
//     code IS the proof of authorization, there are no ambient credentials
//     that could be silently attached to a forged cross-origin request.
//
// CONCLUSION: A traditional CSRF token (synchronizer token pattern) would add
// no meaningful security here. Adding one would require an extra server round-
// trip for a token fetch, complicate the stateless registration flow, and
// potentially break valid deep-link invite flows. The 64-byte invite code
// already provides stronger cross-request binding than a CSRF token, since
// it is single-use, cryptographically unpredictable, and email-bound.
//
// If this endpoint is ever modified to:
//  - Accept any unauthenticated state-changing action WITHOUT an invite code, OR
//  - Be served from a server-side rendered HTML form (not a React SPA),
// … then a CSRF token MUST be added at that point.
// ─────────────────────────────────────────────────────────────────────────────
router.post(
  '/register-invite',
  registerLimiter,
  [
    body('code').isString().isLength({ min: 64, max: 64 }).withMessage('Invalid invite code'),
    body('username')
      .isLength({ min: 3, max: 30 })
      .withMessage('Username must be 3–30 characters')
      .matches(/^[a-zA-Z0-9_]+$/)
      .withMessage('Username: letters, numbers, underscores only')
      .not().isIn(['system', 'admin', 'root', 'administrator', 'superuser', 'malforge'])
      .withMessage('This username is reserved and cannot be registered'),
    ...passwordValidators,
  ],
  authController.registerInvite
);

router.get('/users', auth, isAdmin, authController.listUsers);

router.patch(
  '/users/:id/toggle-active',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid user ID')],
  authController.toggleActive
);

router.patch(
  '/users/:id/unlock-password-reset',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid user ID')],
  authController.unlockAfterPasswordReset
);

router.patch(
  '/users/:id',
  auth,
  isAdmin,
  [
    param('id').isMongoId().withMessage('Invalid user ID'),
    body('role').optional().isIn(VALID_ROLES).withMessage(`Role must be one of: ${VALID_ROLES.join(', ')}`),
    body('adminNotes').optional().isString().isLength({ max: 500 }).withMessage('Admin notes must not exceed 500 characters').trim().escape(),
    body('sidebarPermissions').optional().isArray({ max: 8 }).withMessage('Sidebar permissions must be an array'),
    body('sidebarPermissions.*').optional().isIn(['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support']),
  ],
  authController.updateUser
);

router.delete(
  '/users/:id',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid user ID')],
  authController.deleteUser
);

router.patch(
  '/users/:id/reset-mfa',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid user ID')],
  authController.resetUserMFA
);

router.patch(
  '/users/:id/clear-lockout',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid user ID')],
  authController.clearUserLockout
);

router.post(
  '/users/:id/invalidate-sessions',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid user ID')],
  authController.invalidateUserSessions
);

router.post('/invalidate-all-sessions', auth, isAdmin, authController.invalidateAllSessions);

router.get(
  '/audit-logs',
  auth,
  isAdmin,
  [
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 200 }).toInt(),
    query('action').optional().isString().trim(),
    query('actor').optional().isString().trim().isLength({ max: 100 }),
  ],
  authController.listAuditLogs
);

router.get('/my-audit-logs', auth, [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 200 }).toInt(),
], authController.listMyAuditLogs);

// ── PASSWORD RESET ────────────────────────────────────────────────────────────────

// POST /api/auth/forgot-password
// Public endpoint — no auth required.
// Always returns 200 with a generic message to prevent user enumeration.
router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  [
    // Validate email but do NOT normalizeEmail() — see CRIT-04 audit note.
    // We manually lowercase+trim in the controller instead.
    body('email')
      .isEmail().withMessage('Valid email address is required')
      .trim(),
  ],
  authController.forgotPassword
);

// POST /api/auth/reset-password
// Public endpoint — no auth required.
// AUDIT FIX-4: Token moved from URL param (:token) to request body to prevent
// plaintext tokens from appearing in server access logs, reverse proxy logs,
// and log aggregation systems (Datadog/Elastic/etc.).
router.post(
  '/reset-password',
  resetPasswordLimiter,
  [
    body('token')
      .isString()
      .isLength({ min: 64, max: 64 })
      .matches(/^[a-f0-9]{64}$/)
      .withMessage('Invalid reset token format'),
    body('password')
      .isLength({ min: PASSWORD_MIN_LENGTH })
      .withMessage(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
      .isLength({ max: 128 })
      .withMessage('Password must not exceed 128 characters')
      .matches(PASSWORD_REGEX)
      .withMessage(PASSWORD_POLICY_MSG),
  ],
  authController.resetPassword
);

module.exports = router;
