const mongoose = require('mongoose');

/**
 * AuditLog — records every significant action in the system.
 * Retained for compliance, forensics and admin visibility.
 */
const auditLogSchema = new mongoose.Schema(
  {
    // What happened
    action: {
      type: String,
      required: true,
      enum: [
        'LOGIN_SUCCESS',
        'LOGIN_PASSWORD_VERIFIED',
        'LOGIN_FAILED',
        'LOGOUT',
        'PASSWORD_CHANGED',
        'PASSWORD_RESET',
        'USER_CREATED',
        'USER_ACTIVATED',
        'USER_DEACTIVATED',
        'USER_DELETED',
        'USER_UPDATED',
        'SESSIONS_INVALIDATED',
        'ALL_SESSIONS_INVALIDATED',
        'CARD_CREATED',
        'CARD_UPDATED',
        'CARD_DELETED',
        'ACCESS_DENIED',
        'AUTHORIZATION_FAILED',
        'MFA_ENABLED',
        'MFA_RESET',
        'MFA_LOCKOUT_CLEARED',
        'MFA_SETUP_INITIATED',
        'MFA_CYCLE_INITIATED',
        'MFA_BACKUP_CODES_REGENERATED',
        'INVITE_CREATED',
        'INVITE_DELETED',
        'INVITE_CONSUMED',
        'REPO_CREATED',
        'REPO_UPDATED',
        'REPO_DELETED',
        'REPO_FILE_CREATED',
        'REPO_FILE_UPDATED',
        'REPO_FILE_DELETED',
        'REPO_FILE_RENAMED',
        'REPO_BATCH_UPLOAD',
        'PROFILE_CREATED',
        'PROFILE_UPDATED',
        'QUIZ_ATTEMPT_SUBMITTED',
        'QUIZ_PASSED',
        'QUIZ_FAILED',
        'MODULE_COMPLETED',
        'QUIZ_CREATED',
        'QUIZ_UPDATED'
      ],
      index: true,
    },

    // Who did it (null for failed logins from unknown users)
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    actorName: {
      type: String,
      default: 'system',
    },

    // What/who was affected
    target: {
      type: String,
      default: null,
    },

    // Extra details (free-form)
    details: {
      type: String,
      default: '',
      maxlength: 1000,
    },

    // Request metadata
    ip: {
      type: String,
      default: null,
    },
    userAgent: {
      type: String,
      default: null,
      maxlength: 500,
    },

    // HIGH-07 — Request correlation
    requestId: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for admin queries
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

// MEDIUM-07 — Auto-expire logs after 90 days
// This TTL index tells MongoDB to automatically delete documents
// whose createdAt is older than 90 days.
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
