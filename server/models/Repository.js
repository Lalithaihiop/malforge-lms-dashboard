const mongoose = require('mongoose');

const repositorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Repository name is required'],
      trim: true,
      maxlength: [120, 'Name must not exceed 120 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Slug is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be URL-safe (lowercase alphanumeric + hyphens)'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description must not exceed 500 characters'],
      default: '',
    },
    card: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Card',
      required: [true, 'A linked card is required'],
      unique: true, // 1:1 — one repo per card
    },
    visibility: {
      type: String,
      enum: ['private'],
      default: 'private',
    },
    defaultBranch: {
      type: String,
      default: 'main',
      trim: true,
    },
    // Cached stats (updated on file mutations)
    fileCount: { type: Number, default: 0 },
    totalSize: { type: Number, default: 0 },
    lastFileUpdate: { type: Date, default: null },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

// Indexes — only non-inline indexes go here
// slug and card are already indexed via unique:true on their field definitions
repositorySchema.index({ createdBy: 1 });

module.exports = mongoose.model('Repository', repositorySchema);
