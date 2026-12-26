const mongoose = require('mongoose');

const repoFileSchema = new mongoose.Schema(
  {
    repository: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
    },
    path: {
      type: String,
      required: [true, 'File path is required'],
      trim: true,
      maxlength: [500, 'Path must not exceed 500 characters'],
    },
    name: {
      type: String,
      required: [true, 'File name is required'],
      trim: true,
      maxlength: [255, 'File name must not exceed 255 characters'],
    },
    type: {
      type: String,
      required: true,
      enum: {
        values: ['file', 'directory'],
        message: 'Type must be file or directory',
      },
    },
    storageType: {
      type: String,
      enum: ['local', 's3', 'oci'],
      default: 'local',
    },
    storagePath: {
      type: String,
      default: '',
    },
    size: {
      type: Number,
      default: 0,
    },
    language: {
      type: String,
      default: 'text',
      trim: true,
    },
    lastModifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

// Unique file path within a repo
repoFileSchema.index({ repository: 1, path: 1 }, { unique: true });
// For directory listing queries
repoFileSchema.index({ repository: 1, type: 1 });

module.exports = mongoose.model('RepoFile', repoFileSchema);
