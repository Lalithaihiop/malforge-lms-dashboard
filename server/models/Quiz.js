const mongoose = require('mongoose');

const optionSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: [true, 'Option text is required'],
      trim: true,
      maxlength: [500, 'Option text must not exceed 500 characters'],
    },
  },
  { _id: true }
);

const questionSchema = new mongoose.Schema(
  {
    prompt: {
      type: String,
      required: [true, 'Question prompt is required'],
      trim: true,
      maxlength: [1000, 'Question prompt must not exceed 1000 characters'],
    },
    options: {
      type: [optionSchema],
      validate: {
        validator: function (opts) {
          return Array.isArray(opts) && opts.length >= 2 && opts.length <= 6;
        },
        message: 'Each question must have between 2 and 6 options',
      },
    },
    correctOptionId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Correct option ID is required'],
      select: false, // Security: Strictly hidden from default database queries
    },
    explanation: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1500, 'Explanation must not exceed 1500 characters'],
      select: false, // Security: Hidden during question delivery, revealed only after submission
    },
    points: {
      type: Number,
      default: 1,
      min: 1,
      max: 10,
    },
  },
  { _id: true }
);

const quizSchema = new mongoose.Schema(
  {
    card: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Card',
      required: [true, 'Card reference is required'],
      unique: true,
      index: true,
    },
    courseId: {
      type: String,
      required: [true, 'courseId is required'],
      enum: ['windows', 'android'],
      lowercase: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Quiz title is required'],
      trim: true,
      maxlength: [160, 'Quiz title must not exceed 160 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Description must not exceed 1000 characters'],
    },
    passingScore: {
      type: Number,
      default: 70, // 70% minimum score requirement
      min: [1, 'Passing score must be at least 1%'],
      max: [100, 'Passing score cannot exceed 100%'],
    },
    maxAttempts: {
      type: Number,
      default: null, // null or 0 = unlimited retries
      min: [0, 'Max attempts cannot be negative'],
    },
    timeLimitMinutes: {
      type: Number,
      default: null, // null or 0 = untimed
      min: [0, 'Time limit cannot be negative'],
    },
    questions: {
      type: [questionSchema],
      validate: {
        validator: function (q) {
          return Array.isArray(q) && q.length >= 1;
        },
        message: 'Quiz must contain at least one question',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

quizSchema.index({ card: 1, isActive: 1 });
quizSchema.index({ courseId: 1, isActive: 1 });

module.exports = mongoose.model('Quiz', quizSchema);
