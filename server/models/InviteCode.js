const mongoose = require('mongoose');

const inviteCodeSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    used: {
      type: Boolean,
      default: false,
    },
    usedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    courseId: {
      type: String,
      enum: ['windows', 'android', 'both'],
      default: 'windows',
    },
  },
  { timestamps: true }
);

// MED-04: Compound index for fast verification and atomic registration queries ({ code, used, expiresAt })
inviteCodeSchema.index({ code: 1, used: 1, expiresAt: 1 });

// ─────────────────────────────────────────────────────────────────────────────
// LOW-04 — TTL INDEX — OPERATIONS TEAM DOCUMENTATION
// ─────────────────────────────────────────────────────────────────────────────
//
// PURPOSE:
//   Automatically removes expired, UNUSED invite documents from the
//   `invitecodes` collection once the `expiresAt` timestamp has passed.
//
// BEHAVIOR & TIMING:
//   MongoDB's TTL Monitor thread runs approximately every 60 seconds.
//   A document is eligible for deletion when:
//     (current server time) >= document.expiresAt
//   expireAfterSeconds: 0 means "delete at exactly expiresAt, no grace period."
//
//   IMPORTANT: MongoDB does NOT guarantee deletion at exactly expiresAt.
//   There is typically a 0–60 second lag between eligibility and actual removal,
//   depending on the mongod TTL thread cycle. Under heavy cluster load this lag
//   can stretch to several minutes. Do NOT design business logic that assumes
//   immediate deletion.
//
// SCOPE — WHAT IS DELETED:
//   The TTL index applies to ALL documents in the collection, including:
//     - Invites that were never used (user never registered) ← primary case
//     - Invites that were used (used: true)                ← also cleaned up
//   If you need to retain used invite records for audit purposes, consider:
//     (a) Moving them to a separate audit collection after use, OR
//     (b) Increasing the TTL expiry period (change JWT_EXPIRY + expiresAt logic
//         in generateInvite) before deletion is appropriate.
//
// MONITORING / OPS:
//   - To count active (non-expired, non-used) invites:
//       db.invitecodes.countDocuments({ used: false, expiresAt: { $gt: new Date() } })
//
//   - To manually purge all expired documents immediately (emergency use only):
//       db.invitecodes.deleteMany({ expiresAt: { $lte: new Date() } })
//
//   - To check index health in Atlas or mongosh:
//       db.invitecodes.getIndexes()
//     Look for: { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: "expiresAt_1" }
//
//   - The TTL background thread can be paused on a replica set secondary during
//     maintenance by setting `disableTTLIndex=true` in mongod config. Re-enable
//     before promoting the secondary to primary.
//
// RELATIONSHIP TO THE COMPOUND INDEX (MED-04 above):
//   MongoDB supports having both a single-field TTL index on `expiresAt` AND
//   a compound index on `{ code, used, expiresAt }` simultaneously. The TTL
//   index (single-field only) drives automatic deletion. The compound index
//   drives query performance. They do NOT conflict.
//
// COROLLARY — INVITE EXPIRY WINDOW:
//   Current setting: invites expire 7 days after generation (set in
//   authController.js → generateInvite: `expiresAt = Date.now() + 7 * 24 * 3600 * 1000`).
//   To change the window, update that calculation. The TTL index does not need
//   to be dropped and recreated — it always uses the document's own `expiresAt`.
// ─────────────────────────────────────────────────────────────────────────────
inviteCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('InviteCode', inviteCodeSchema);
