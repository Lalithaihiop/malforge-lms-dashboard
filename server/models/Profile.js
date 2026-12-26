const mongoose = require('mongoose');

const profileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'A user reference is required for the profile'],
      unique: true,
      index: true,
    },
    fullName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Full name must not exceed 100 characters'],
    },
    avatar: {
      type: String,
      default: '',
    },
    headline: {
      type: String,
      trim: true,
      default: 'Offensive Security Researcher',
      maxlength: [120, 'Headline must not exceed 120 characters'],
    },
    bio: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Bio must not exceed 500 characters'],
    },
    dateOfBirth: {
      type: Date,
      default: null,
    },

    // ── CONTACT INFORMATION ──────────────────────────────
    contact: {
      email: {
        type: String,
        trim: true,
        lowercase: true,
        default: '',
        maxlength: [254, 'Contact email must not exceed 254 characters'],
      },
      phone: {
        type: String,
        trim: true,
        default: '',
        maxlength: [30, 'Phone number must not exceed 30 characters'],
      },
      country: {
        type: String,
        trim: true,
        default: '',
        maxlength: [100, 'Country must not exceed 100 characters'],
      },
      location: {
        type: String,
        trim: true,
        default: '',
        maxlength: [100, 'Location must not exceed 100 characters'],
      },
      organization: {
        type: String,
        trim: true,
        default: '',
        maxlength: [100, 'Organization must not exceed 100 characters'],
      },
      website: {
        type: String,
        trim: true,
        default: '',
        maxlength: [200, 'Website URL must not exceed 200 characters'],
      },
      github: {
        type: String,
        trim: true,
        default: '',
        maxlength: [100, 'GitHub handle must not exceed 100 characters'],
      },
      linkedin: {
        type: String,
        trim: true,
        default: '',
        maxlength: [100, 'LinkedIn profile must not exceed 100 characters'],
      },
      discord: {
        type: String,
        trim: true,
        default: '',
        maxlength: [100, 'Discord handle must not exceed 100 characters'],
      },
      twitter: {
        type: String,
        trim: true,
        default: '',
        maxlength: [100, 'Twitter/X handle must not exceed 100 characters'],
      },
    },

    // ── COURSE ENROLLMENT DETAILS ────────────────────────
    enrolledTracks: [
      {
        trackId: {
          type: String,
          required: true,
          default: 'WIN-OFFSEC-01',
        },
        courseId: {
          type: String,
          required: true,
          default: 'windows',
          lowercase: true,
          trim: true,
        },
        title: {
          type: String,
          required: true,
          default: 'Windows Offensive Security & Malware Engineering',
        },
        description: {
          type: String,
          default: 'Core curriculum covering Windows Internals, Privilege Escalation, Active Directory Attacks, and Weaponization.',
        },
        enrolledAt: {
          type: Date,
          default: Date.now,
        },
        status: {
          type: String,
          enum: ['Active', 'In Progress', 'Completed', 'Paused'],
          default: 'Active',
        },
        level: {
          type: String,
          enum: ['Fundamentals', 'Intermediate', 'Advanced', 'Expert'],
          default: 'Intermediate',
        },
      },
    ],

    // Certifications or achievements awarded
    certifications: [
      {
        title: { type: String, required: true },
        credentialId: { type: String, required: true },
        issuedAt: { type: Date, default: Date.now },
        badgeIcon: { type: String, default: 'shield' },
        course: { type: String, enum: ['windows', 'android'], default: 'windows' },
        certificateUrl: { type: String, default: '' },
      },
    ],

    // ── LMS PREFERENCES & SETTINGS ───────────────────────
    preferences: {
      theme: {
        type: String,
        default: 'dark',
      },
      emailNotifications: {
        type: Boolean,
        default: true,
      },
      securityAlerts: {
        type: Boolean,
        default: true,
      },
      newsletter: {
        type: Boolean,
        default: false,
      },
      preferredLanguage: {
        type: String,
        default: 'C/C++',
      },
      experienceLevel: {
        type: String,
        enum: ['Beginner', 'Intermediate', 'Advanced', 'Red Teamer'],
        default: 'Intermediate',
      },
    },

    // ── FUTURE EXTENSIBILITY ─────────────────────────────
    // Allows arbitrary additional profile properties without schema migration
    // MED-05: Strict schema-level validation (max 20 entries, alphanumeric keys, primitive values only)
    customFields: {
      type: Map,
      of: mongoose.Schema.Types.Mixed,
      default: {},
      validate: {
        validator: function (m) {
          if (!m) return true;
          if (m.size > 20) return false;
          const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
          for (const [k, v] of m.entries()) {
            if (typeof k !== 'string' || !/^[a-zA-Z0-9_]{1,40}$/.test(k) || FORBIDDEN.has(k)) {
              return false;
            }
            const t = typeof v;
            if (t !== 'string' && t !== 'number' && t !== 'boolean') return false;
            if (t === 'string' && v.length > 500) return false;
            if (t === 'number' && !Number.isFinite(v)) return false;
          }
          return true;
        },
        message: 'customFields violates constraints (max 20 entries, alphanumeric keys up to 40 chars, primitive values only, max 500 chars per string)',
      },
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

/**
 * Checks if the user is enrolled with an active (non-paused) track for a given course.
 * Handles both explicit courseId property and trackId prefix matching ('WIN-' / 'AND-').
 */
profileSchema.methods.isEnrolledIn = function (courseId) {
  if (!courseId) return false;
  const target = courseId.toLowerCase();
  return (this.enrolledTracks || []).some((track) => {
    if (track.status === 'Paused') return false;
    if (track.courseId && track.courseId.toLowerCase() === target) return true;
    if (target === 'windows' && track.trackId && track.trackId.startsWith('WIN')) return true;
    if (target === 'android' && track.trackId && track.trackId.startsWith('AND')) return true;
    return false;
  });
};

module.exports = mongoose.model('Profile', profileSchema);
