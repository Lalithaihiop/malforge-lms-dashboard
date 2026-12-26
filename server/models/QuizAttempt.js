const mongoose = require('mongoose');

const quizAnswerSchema = new mongoose.Schema(
  {
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
    selectedOptionId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      immutable: true,
    },
    isCorrect: {
      type: Boolean,
      required: true,
      immutable: true,
    },
    pointsAwarded: {
      type: Number,
      default: 0,
      immutable: true,
    },
  },
  { _id: false }
);

const quizAttemptSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
      immutable: true,
    },
    quiz: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      required: [true, 'Quiz reference is required'],
      index: true,
      immutable: true,
    },
    card: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Card',
      required: [true, 'Card reference is required'],
      index: true,
      immutable: true,
    },
    attemptNumber: {
      type: Number,
      required: [true, 'Attempt number is required'],
      min: 1,
      immutable: true,
    },
    answers: {
      type: [quizAnswerSchema],
      required: true,
      immutable: true,
    },
    totalQuestions: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
    },
    correctCount: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
    },
    score: {
      type: Number,
      required: true, // Percentage: 0 to 100
      min: 0,
      max: 100,
      immutable: true,
    },
    passingScore: {
      type: Number,
      default: 70, // 70% passing threshold standard
      immutable: true,
    },
    passed: {
      type: Boolean,
      required: true,
      index: true,
      immutable: true,
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
    submittedAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
    completedAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
    durationSeconds: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      immutable: true,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

// High-performance compound indexes for quick verification checks, history queries, and uniqueness
quizAttemptSchema.index({ user: 1, card: 1, passed: 1 });
quizAttemptSchema.index({ user: 1, quiz: 1, createdAt: -1 });
quizAttemptSchema.index({ user: 1, quiz: 1, attemptNumber: 1 }, { unique: true });

// Schema-level immutability enforcement: Prevent modification of existing attempts
quizAttemptSchema.pre('save', function (next) {
  if (!this.isNew) {
    const err = new Error('QuizAttempt documents are immutable and cannot be updated.');
    err.statusCode = 403;
    return next(err);
  }
  next();
});

quizAttemptSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne'], function (next) {
  const err = new Error('QuizAttempt documents are immutable and cannot be updated.');
  err.statusCode = 403;
  next(err);
});

module.exports = mongoose.model('QuizAttempt', quizAttemptSchema);
