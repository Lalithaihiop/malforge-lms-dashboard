const jwt = require('jsonwebtoken');
const User = require('../models/User');
const logAudit = require('../utils/logAudit');
const logger = require('../utils/logger');

/**
 * Verify JWT, check user exists, is active, and tokenVersion matches.
 * If tokenVersion in JWT doesn't match the DB, the token is stale
 * (password was changed, sessions were invalidated, etc.).
 */
const auth = async (req, res, next) => {
  try {
    let token = null;

    // Prioritize HTTPOnly cookie
    if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    } else {
      // Fallback to Bearer token string
      const header = req.headers.authorization;
      if (header && header.startsWith('Bearer ')) {
        token = header.split(' ')[1];
      }
    }

    if (!token) {
      return res.status(401).json({ message: 'Access denied. No session token provided.' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

    // ── CRITICAL SECURITY PATCH: Prevent MFA Bypass ─────
    if (decoded.mfa || decoded.purpose === 'mfa_pending' || decoded.purpose) {
      return res.status(401).json({
        message: 'Access denied. Temporary MFA tokens cannot authorize generic API endpoints.'
      });
    }

    // Requires physical execution of the select query incase DB changes between sessions
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({ message: 'User no longer exists.' });
    }

    // ── GATE: Active account check ──────────────────────
    if (!user.isActive) {
      await logAudit({
        action: 'ACCESS_DENIED',
        req,
        actor: user,
        details: 'Inactive account attempted API access',
      });
      return res.status(403).json({
        message: 'Account deactivated. Contact your administrator.',
        code: 'ACCOUNT_INACTIVE',
      });
    }

    // ── GATE: Session invalidation check ────────────────
    if (decoded.v !== undefined && decoded.v !== user.tokenVersion) {
      await logAudit({
        action: 'ACCESS_DENIED',
        req,
        actor: user,
        details: 'Stale token (session invalidated)',
      });
      return res.status(401).json({
        message: 'Session expired. Please log in again.',
        code: 'SESSION_INVALIDATED',
      });
    }

    req.user = user;
    next();
  } catch (err) {
    logger.warn({ reqId: req.id, err: err.message }, 'JWT verification failed');
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }
};

/**
 * Restrict route to admin role only
 */
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    logAudit({
      action: 'ACCESS_DENIED',
      req,
      actor: req.user,
      details: 'Non-admin attempted admin route',
    });
    return res.status(403).json({ message: 'Admin access required.' });
  }
  next();
};

module.exports = { auth, isAdmin };
