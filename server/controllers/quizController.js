const { validationResult } = require('express-validator');
const mongoose = require('mongoose');
const Card = require('../models/Card');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const User = require('../models/User');
const Profile = require('../models/Profile');
const logAudit = require('../utils/logAudit');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/AppError');
const { ensureModuleQuiz } = require('../utils/quizSeeder');

/**
 * Helper: Verify enrollment for student accessing a card/course
 */
const verifyCourseEnrollment = async (user, courseId, req) => {
  if (user.role === 'admin') return true;

  const profile = await Profile.findOne({ user: user._id });
  const targetCourse = (courseId || 'windows').toLowerCase().trim();

  if (!profile || !profile.isEnrolledIn(targetCourse)) {
    await logAudit({
      action: 'AUTHORIZATION_FAILED',
      req,
      actor: user,
      target: targetCourse,
      details: `Quiz access denied: User not enrolled in course "${targetCourse}"`,
    });
    return false;
  }
  return true;
};

/**
 * GET /api/quizzes/module/:cardId
 * Returns quiz questions for a module card WITHOUT answer keys or explanations.
 * Includes user attempt history stats.
 */
exports.getModuleQuiz = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const { cardId } = req.params;
  const card = await Card.findById(cardId);
  if (!card) {
    return next(new AppError('Module card not found.', 404));
  }

  if (card.section !== 'modules') {
    return next(new AppError('Quizzes are only associated with curriculum modules.', 400));
  }

  // Enrollment check
  const isEnrolled = await verifyCourseEnrollment(req.user, card.courseId, req);
  if (!isEnrolled) {
    return res.status(403).json({
      status: 'fail',
      code: 'COURSE_ACCESS_DENIED',
      message: `Access denied. You are not enrolled in the ${card.courseId} course.`,
      courseId: card.courseId,
    });
  }

  // Retrieve active quiz, or auto-provision if missing
  let quiz = await Quiz.findOne({ card: card._id, isActive: true });
  if (!quiz) {
    quiz = await ensureModuleQuiz(card);
  }

  if (!quiz) {
    return next(new AppError('Quiz not found for this module.', 404));
  }

  // Retrieve user attempt statistics
  const attempts = await QuizAttempt.find({ user: req.user._id, quiz: quiz._id })
    .sort({ createdAt: -1 })
    .lean();

  const attemptsCount = attempts.length;
  const hasPassed = attempts.some((a) => a.passed === true);
  const bestAttempt = attempts.reduce(
    (best, cur) => (!best || cur.score > best.score ? cur : best),
    null
  );
  const latestAttempt = attempts[0] || null;

  // Max attempts validation
  const maxAttempts = quiz.maxAttempts;
  const canAttempt =
    !maxAttempts || maxAttempts === 0 || attemptsCount < maxAttempts || hasPassed;

  // Sanitize questions: STRICTLY remove correctOptionId & explanation
  const sanitizedQuestions = quiz.questions.map((q) => ({
    _id: q._id,
    prompt: q.prompt,
    points: q.points,
    options: q.options.map((opt) => ({
      _id: opt._id,
      text: opt.text,
    })),
  }));

  res.status(200).json({
    status: 'success',
    data: {
      quiz: {
        _id: quiz._id,
        cardId: card._id,
        courseId: quiz.courseId,
        title: quiz.title,
        description: quiz.description,
        passingScore: quiz.passingScore || 70,
        maxAttempts: quiz.maxAttempts,
        timeLimitMinutes: quiz.timeLimitMinutes,
        totalQuestions: sanitizedQuestions.length,
        questions: sanitizedQuestions,
      },
      userStats: {
        attemptsCount,
        hasPassed,
        bestScore: bestAttempt ? bestAttempt.score : null,
        latestScore: latestAttempt ? latestAttempt.score : null,
        canAttempt,
        passingScore: quiz.passingScore || 70,
      },
    },
  });
});

/**
 * POST /api/quizzes/module/:cardId/attempt
 * Grades submitted answers server-side, records attempt, and awards completion on pass (>= 70%).
 */
exports.submitQuizAttempt = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const { cardId } = req.params;
  const { answers, startedAt } = req.body;

  if (!Array.isArray(answers)) {
    return next(new AppError('Answers must be provided as an array.', 400));
  }

  const card = await Card.findById(cardId);
  if (!card) {
    return next(new AppError('Module card not found.', 404));
  }

  if (card.section !== 'modules') {
    return next(new AppError('Quizzes are only associated with curriculum modules.', 400));
  }

  // Enrollment check
  const isEnrolled = await verifyCourseEnrollment(req.user, card.courseId, req);
  if (!isEnrolled) {
    return res.status(403).json({
      status: 'fail',
      code: 'COURSE_ACCESS_DENIED',
      message: `Access denied. You are not enrolled in the ${card.courseId} course.`,
      courseId: card.courseId,
    });
  }

  // Fetch quiz WITH hidden correct answers & explanations for server-side evaluation
  const quiz = await Quiz.findOne({ card: card._id, isActive: true })
    .select('+questions.correctOptionId +questions.explanation');

  if (!quiz) {
    return next(new AppError('Active quiz not found for this module.', 404));
  }

  // Anti-duplicate protection: prevent concurrent / rapid duplicate submissions within 1.5 seconds
  const recentDuplicate = await QuizAttempt.findOne({
    user: req.user._id,
    quiz: quiz._id,
    submittedAt: { $gte: new Date(Date.now() - 1500) },
  });
  if (recentDuplicate) {
    return res.status(409).json({
      status: 'fail',
      code: 'DUPLICATE_SUBMISSION',
      message: 'A quiz submission is currently being processed. Please wait a moment before attempting again.',
    });
  }

  // Count existing attempts & determine strictly sequential attemptNumber
  const latestAttempt = await QuizAttempt.findOne({
    user: req.user._id,
    quiz: quiz._id,
  }).sort({ attemptNumber: -1 });

  const attemptsCount = latestAttempt ? latestAttempt.attemptNumber : 0;
  const attemptNumber = attemptsCount + 1;

  // Check attempt limit if configured
  if (quiz.maxAttempts && quiz.maxAttempts > 0 && attemptsCount >= quiz.maxAttempts) {
    return res.status(403).json({
      status: 'fail',
      code: 'MAX_ATTEMPTS_EXCEEDED',
      message: `You have reached the maximum allowed attempts (${quiz.maxAttempts}) for this quiz.`,
    });
  }

  // Timestamp and attempt duration calculation
  const submittedAt = new Date();
  let validStartTime = startedAt ? new Date(startedAt) : submittedAt;
  if (isNaN(validStartTime.getTime()) || validStartTime > submittedAt) {
    validStartTime = submittedAt;
  }
  const durationSeconds = Math.max(0, Math.round((submittedAt.getTime() - validStartTime.getTime()) / 1000));

  // Server-Side Grading
  const questionMap = new Map();
  quiz.questions.forEach((q) => {
    questionMap.set(q._id.toString(), q);
  });

  const gradedAnswers = [];
  let totalPoints = 0;
  let earnedPoints = 0;

  for (const question of quiz.questions) {
    const qIdStr = question._id.toString();
    const qPoints = question.points || 1;
    totalPoints += qPoints;

    const submitted = answers.find(
      (a) => a && a.questionId && a.questionId.toString() === qIdStr
    );

    const selectedOptionId = submitted ? submitted.selectedOptionId : null;
    const isCorrect =
      selectedOptionId &&
      question.correctOptionId &&
      selectedOptionId.toString() === question.correctOptionId.toString();

    const pointsAwarded = isCorrect ? qPoints : 0;
    earnedPoints += pointsAwarded;

    gradedAnswers.push({
      questionId: question._id,
      selectedOptionId: selectedOptionId ? new mongoose.Types.ObjectId(selectedOptionId) : null,
      isCorrect: !!isCorrect,
      pointsAwarded,
      correctOptionId: question.correctOptionId,
      explanation: question.explanation || '',
    });
  }

  // Score calculation with consistent rounding rules
  const score = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  const passingScore = quiz.passingScore || 70;
  const passed = score >= passingScore;

  // Persist immutable QuizAttempt record
  const attempt = await QuizAttempt.create({
    user: req.user._id,
    quiz: quiz._id,
    card: card._id,
    attemptNumber,
    answers: gradedAnswers.map((a) => ({
      questionId: a.questionId,
      selectedOptionId: a.selectedOptionId,
      isCorrect: a.isCorrect,
      pointsAwarded: a.pointsAwarded,
    })),
    totalQuestions: quiz.questions.length,
    correctCount: gradedAnswers.filter((a) => a.isCorrect).length,
    score,
    passingScore,
    passed,
    startedAt: validStartTime,
    submittedAt,
    completedAt: submittedAt,
    durationSeconds,
  });

  // If passed (score >= 70%), automatically mark module card as completed in User model
  let moduleCompleted = false;
  if (passed) {
    await User.findByIdAndUpdate(req.user._id, {
      $addToSet: { completedCards: card._id },
    });
    moduleCompleted = true;

    await logAudit({
      action: 'QUIZ_PASSED',
      req,
      actor: req.user,
      target: card.serialNumber || card.title,
      details: `Passed quiz for "${card.title}" with score ${score}% (Threshold: ${passingScore}%, Attempt #${attemptNumber})`,
    });

    await logAudit({
      action: 'MODULE_COMPLETED',
      req,
      actor: req.user,
      target: card.serialNumber || card.title,
      details: `Module completed automatically via passing quiz score (${score}%)`,
    });
  } else {
    await logAudit({
      action: 'QUIZ_FAILED',
      req,
      actor: req.user,
      target: card.serialNumber || card.title,
      details: `Failed quiz for "${card.title}" with score ${score}% (Threshold: ${passingScore}%, Attempt #${attemptNumber})`,
    });
  }

  // Response includes score, pass status, and feedback with explanations
  res.status(200).json({
    status: 'success',
    data: {
      attemptId: attempt._id,
      attemptNumber,
      score,
      passingScore,
      passed,
      correctCount: attempt.correctCount,
      totalQuestions: attempt.totalQuestions,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      durationSeconds: attempt.durationSeconds,
      canRetry: !quiz.maxAttempts || attemptNumber < quiz.maxAttempts || !passed,
      moduleCompleted,
      feedback: gradedAnswers.map((a) => ({
        questionId: a.questionId,
        selectedOptionId: a.selectedOptionId,
        isCorrect: a.isCorrect,
        correctOptionId: a.correctOptionId,
        explanation: a.explanation,
      })),
    },
  });
});

/**
 * GET /api/quizzes/module/:cardId/history
 * Returns user's attempt history for a module quiz.
 */
exports.getQuizHistory = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const { cardId } = req.params;
  const card = await Card.findById(cardId);
  if (!card) {
    return next(new AppError('Module card not found.', 404));
  }

  const attempts = await QuizAttempt.find({ user: req.user._id, card: card._id })
    .select('attemptNumber score passingScore passed totalQuestions correctCount startedAt submittedAt completedAt durationSeconds')
    .sort({ attemptNumber: -1 })
    .lean();

  res.status(200).json({
    status: 'success',
    data: {
      cardId: card._id,
      attempts,
    },
  });
});

/**
 * GET /api/quizzes/admin/:cardId
 * Admin only: retrieves full quiz details including answer keys and explanations.
 */
exports.getAdminQuiz = catchAsync(async (req, res, next) => {
  const { cardId } = req.params;
  const card = await Card.findById(cardId);
  if (!card) {
    return next(new AppError('Module card not found.', 404));
  }

  const quiz = await Quiz.findOne({ card: card._id })
    .select('+questions.correctOptionId +questions.explanation');

  if (!quiz) {
    return next(new AppError('Quiz not found for this card.', 404));
  }

  res.status(200).json({
    status: 'success',
    data: { quiz },
  });
});

/**
 * PUT /api/quizzes/admin/:cardId
 * Admin only: updates or creates a custom quiz for a module card.
 */
exports.upsertAdminQuiz = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const { cardId } = req.params;
  const card = await Card.findById(cardId);
  if (!card) {
    return next(new AppError('Module card not found.', 404));
  }

  const { title, description, passingScore, maxAttempts, timeLimitMinutes, questions, isActive } =
    req.body;

  let quiz = await Quiz.findOne({ card: card._id });

  if (quiz) {
    if (title !== undefined) quiz.title = title;
    if (description !== undefined) quiz.description = description;
    if (passingScore !== undefined) quiz.passingScore = passingScore;
    if (maxAttempts !== undefined) quiz.maxAttempts = maxAttempts;
    if (timeLimitMinutes !== undefined) quiz.timeLimitMinutes = timeLimitMinutes;
    if (isActive !== undefined) quiz.isActive = isActive;
    if (questions !== undefined) quiz.questions = questions;

    await quiz.save();

    await logAudit({
      action: 'QUIZ_UPDATED',
      req,
      actor: req.user,
      target: card.serialNumber || card.title,
      details: `Updated quiz for module ${card.title} (${quiz.questions.length} questions, passingScore: ${quiz.passingScore}%)`,
    });
  } else {
    quiz = await Quiz.create({
      card: card._id,
      courseId: card.courseId,
      title: title || `${card.title} Quiz`,
      description: description || '',
      passingScore: passingScore || 70,
      maxAttempts: maxAttempts !== undefined ? maxAttempts : null,
      timeLimitMinutes: timeLimitMinutes !== undefined ? timeLimitMinutes : null,
      isActive: isActive !== undefined ? isActive : true,
      questions,
    });

    await logAudit({
      action: 'QUIZ_CREATED',
      req,
      actor: req.user,
      target: card.serialNumber || card.title,
      details: `Created new quiz for module ${card.title} (${quiz.questions.length} questions, passingScore: ${quiz.passingScore}%)`,
    });
  }

  res.status(200).json({
    status: 'success',
    data: { quiz },
  });
});
