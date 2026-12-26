const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { PASSWORD_MIN_LENGTH } = require('../utils/validators');

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, 'Username is required'],
      unique: true,
      trim: true,
      minlength: [3, 'Username must be at least 3 characters'],
      maxlength: [30, 'Username must not exceed 30 characters'],
    },
    // CRITICAL-06 — Email format validation at model level
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email format'],
    },
    // CRITICAL-02 — Strong password policy (min 8 chars, enforced at route level
    // with complexity regex; model stores minimum length constraint)
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`],
      select: false,
    },
    role: {
      type: String,
      enum: {
        values: ['admin', 'user'],
        message: 'Role must be either admin or user',
      },
      default: 'user',
    },
    sidebarPermissions: {
      type: [{ type: String, enum: ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support'] }],
      default: ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support'],
    },

    // ── ACCESS CONTROL ──────────────────────────────────
    isActive: {
      type: Boolean,
      default: false,
    },

    // ── PROGRESS TRACKING ───────────────────────────────
    completedCards: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Card',
      },
    ],
    activatedAt: {
      type: Date,
      default: null,
    },
    adminNotes: {
      type: String,
      default: '',
      maxlength: [500, 'Admin notes must not exceed 500 characters'],
    },

    // ── MULTI-FACTOR AUTHENTICATION ─────────────────────
    twoFactorSecret: {
      type: String,
      default: null,
      select: false, // strictly hide from standard queries
    },
    pendingTwoFactorSecret: {
      type: String,
      default: null,
      select: false,
    },
    mfaFailedAttempts: {
      type: Number,
      default: 0,
    },
    mfaLockoutUntil: {
      type: Date,
      default: null,
    },
    backupCodes: {
      type: [String],
      select: false,
      default: [],
    },
    twoFactorEnabled: {
      type: Boolean,
      default: false,
    },
    lastMfaToken: {
      type: String,
      default: null,
      select: false,
    },

    // ── SESSION INVALIDATION ────────────────────────────
    // Embedded in JWT. Incrementing this invalidates ALL
    // existing tokens for this user instantly.
    tokenVersion: {
      type: Number,
      default: 0,
    },

    // ── TRACKING ────────────────────────────────────────
    lastLoginAt: {
      type: Date,
      default: null,
    },
    lastLoginIp: {
      type: String,
      default: null,
    },
    loginCount: {
      type: Number,
      default: 0,
    },

    // ── PASSWORD RESET ───────────────────────────────────────
    // SECURITY: Only the SHA-256 hash of the token is persisted here.
    // The plaintext token is sent to the user's email ONLY — it is NEVER
    // stored in the database. This means a DB breach cannot reveal usable tokens.
    // Both fields are excluded from all standard queries (select: false).
    passwordResetToken: {
      type: String,
      default: null,
      select: false,
    },
    passwordResetExpires: {
      type: Date,
      default: null,
      select: false,
    },
    passwordResetPendingUnlock: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    strict: true, // Reject any fields not in the schema
  }
);

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Compare password method
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

// Invalidate all tokens for this user
userSchema.methods.invalidateSessions = function () {
  this.tokenVersion += 1;
  return this.save();
};

// ── INDEXES ──────────────────────────────────────────────────
// AUDIT FIX-2: Compound index for reset-password token lookup.
// Without this, findOne({passwordResetToken, passwordResetExpires: {$gt}}) does
// a full COLLSCAN. This makes it an indexed lookup and prevents DoS via token flood.
userSchema.index({ passwordResetToken: 1, passwordResetExpires: 1 });

module.exports = mongoose.model('User', userSchema);
