const express = require('express');
const rateLimit = require('express-rate-limit');
const { MongoStore } = require('rate-limit-mongo');
const { body, param } = require('express-validator');
const { auth, isAdmin } = require('../middleware/auth');
const quizController = require('../controllers/quizController');

const router = express.Router();
const isProd = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

const buildStore = (collection, ttlMs) =>
  isProd
    ? new MongoStore({
      uri: process.env.MONGO_URI,
      collectionName: collection,
      expireTimeMs: ttlMs,
    })
    : undefined;

// Quiz attempt submission rate limiter (anti-brute-force)
const quizAttemptLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: isTest ? 1000 : (isProd ? 40 : 200),
  standardHeaders: true,
  legacyHeaders: false,
  store: buildStore('rl_quiz_attempt', 10 * 60 * 1000),
  message: {
    status: 'fail',
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many quiz submissions in a short period. Please take a break and try again in 10 minutes.',
  },
});

// ── STUDENT / AUTHENTICATED ROUTES ──────────────────────────

// GET /api/quizzes/module/:cardId — Get questions without answers
router.get(
  '/module/:cardId',
  auth,
  [param('cardId').isMongoId().withMessage('Invalid card ID format')],
  quizController.getModuleQuiz
);

// POST /api/quizzes/module/:cardId/attempt — Submit answers & grade
router.post(
  '/module/:cardId/attempt',
  auth,
  quizAttemptLimiter,
  [
    param('cardId').isMongoId().withMessage('Invalid card ID format'),
    body('answers').isArray().withMessage('Answers must be provided as an array'),
    body('answers.*.questionId').isMongoId().withMessage('Each answer must reference a valid question ID'),
    body('answers.*.selectedOptionId').isMongoId().withMessage('Each answer must reference a valid option ID'),
  ],
  quizController.submitQuizAttempt
);

// GET /api/quizzes/module/:cardId/history — Get attempt records for current user
router.get(
  '/module/:cardId/history',
  auth,
  [param('cardId').isMongoId().withMessage('Invalid card ID format')],
  quizController.getQuizHistory
);

// ── ADMIN ROUTES ───────────────────────────────────────────

// GET /api/quizzes/admin/:cardId — Full quiz with answer keys and explanations
router.get(
  '/admin/:cardId',
  auth,
  isAdmin,
  [param('cardId').isMongoId().withMessage('Invalid card ID format')],
  quizController.getAdminQuiz
);

// PUT /api/quizzes/admin/:cardId — Upsert/customize quiz configuration
router.put(
  '/admin/:cardId',
  auth,
  isAdmin,
  [
    param('cardId').isMongoId().withMessage('Invalid card ID format'),
    body('title').optional().isLength({ min: 1, max: 160 }).withMessage('Title must be between 1 and 160 chars'),
    body('passingScore').optional().isInt({ min: 1, max: 100 }).withMessage('Passing score must be between 1 and 100'),
    body('maxAttempts').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Max attempts must be 0 or greater'),
    body('questions').optional().isArray({ min: 1 }).withMessage('Questions must be an array with at least 1 question'),
  ],
  quizController.upsertAdminQuiz
);

module.exports = router;
