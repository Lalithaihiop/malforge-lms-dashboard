const mongoose = require('mongoose');

const courseSchema = new mongoose.Schema(
  {
    courseId: {
      type: String,
      required: [true, 'courseId is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    trackId: {
      type: String,
      required: [true, 'trackId is required'],
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: [true, 'Course title is required'],
      trim: true,
      maxlength: [120, 'Title must not exceed 120 characters'],
    },
    shortTitle: {
      type: String,
      required: [true, 'Short title is required'],
      trim: true,
      maxlength: [40, 'Short title must not exceed 40 characters'],
    },
    description: {
      type: String,
      required: [true, 'Course description is required'],
      trim: true,
      maxlength: [1000, 'Description must not exceed 1000 characters'],
    },
    category: {
      type: String,
      required: true,
      trim: true,
      default: 'Offensive Security Development',
    },
    icon: {
      type: String,
      default: '📦',
    },
    accentColor: {
      type: String,
      default: 'var(--accent-primary)',
    },
    level: {
      type: String,
      enum: ['Fundamentals', 'Intermediate', 'Advanced', 'Expert'],
      default: 'Intermediate',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    order: {
      type: Number,
      default: 1,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

module.exports = mongoose.model('Course', courseSchema);
