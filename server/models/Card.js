const mongoose = require('mongoose');

const cardSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [120, 'Title must not exceed 120 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: [1000, 'Description must not exceed 1000 characters'],
    },
    // MEDIUM-08 — Enforce unique serial numbers
    serialNumber: {
      type: String,
      required: [true, 'Serial number is required'],
      unique: true,
      trim: true,
    },
    complexity: {
      type: String,
      required: [true, 'Complexity level is required'],
      enum: {
        values: ['Basics', 'Medium', 'Hard'],
        message: 'Complexity must be Basics, Medium, or Hard',
      },
    },
    section: {
      type: String,
      required: [true, 'Section is required'],
      enum: {
        values: ['modules', 'projects'],
        message: 'Section must be modules or projects',
      },
    },
    githubUrl: {
      type: String,
      required: false,
      trim: true,
      default: '',
    },
    courseId: {
      type: String,
      required: [true, 'courseId is required'],
      default: 'windows',
      enum: {
        values: ['windows', 'android'],
        message: 'courseId must be either windows or android',
      },
      lowercase: true,
      trim: true,
      index: true,
    },
  },
  {
    timestamps: true,
    strict: true, // Reject any fields not in the schema
  }
);

// Compound index for fast course & section-based queries and ordering
cardSchema.index({ courseId: 1, section: 1, serialNumber: 1 });

module.exports = mongoose.model('Card', cardSchema);

