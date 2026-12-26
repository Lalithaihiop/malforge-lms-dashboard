const AuditLog = require('../models/AuditLog');
const logger = require('./logger');

/**
 * Log an audit event.
 *
 * @param {Object} opts
 * @param {string} opts.action     — enum from AuditLog schema
 * @param {Object} [opts.req]      — Express request (extracts IP + user-agent + requestId)
 * @param {Object} [opts.actor]    — user doc or { _id, username }
 * @param {string} [opts.target]   — what was affected (e.g. user email, card title)
 * @param {string} [opts.details]  — extra info
 */
async function logAudit({ action, req, actor, target, details }) {
  try {
    await AuditLog.create({
      action,
      actor: actor?._id || null,
      actorName: actor?.username || 'system',
      target: target || null,
      details: details || '',
      ip: req?.ip || req?.connection?.remoteAddress || null,
      userAgent: req?.get?.('user-agent')?.slice(0, 500) || null,
      requestId: req?.id || null,
    });
  } catch (err) {
    // Audit logging should never crash the main flow
    logger.error({ err: err.message, action }, '[AUDIT] Failed to log');
  }
}

module.exports = logAudit;
