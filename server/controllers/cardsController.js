const { validationResult } = require('express-validator');
const Card = require('../models/Card');
const User = require('../models/User');
const Profile = require('../models/Profile');
const Repository = require('../models/Repository');
const RepoFile = require('../models/RepoFile');
const logAudit = require('../utils/logAudit');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/AppError');

exports.listCards = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const rawCourse = req.query.courseId || req.query.course;
  const requestedCourse = rawCourse ? rawCourse.toLowerCase().trim() : null;

  const filter = {};
  if (req.query.section) filter.section = req.query.section;
  if (req.query.complexity) filter.complexity = req.query.complexity;

  // Strict RBAC & Enrollment Check
  if (req.user.role === 'admin') {
    // Admin can query all courses by omitting courseId or passing 'all'
    if (requestedCourse && requestedCourse !== 'all') {
      if (requestedCourse === 'windows') {
        filter.$or = [{ courseId: 'windows' }, { courseId: { $exists: false } }, { courseId: null }];
      } else {
        filter.courseId = requestedCourse;
      }
    }
  } else {
    const permission = req.query.section === 'projects' ? 'projects' : 'modules';
    if (!(req.user.sidebarPermissions || ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support']).includes(permission)) {
      return res.status(403).json({ message: 'Access to this section has not been assigned.' });
    }
    // Non-admin students must access a course they are enrolled in
    const targetCourse = (!requestedCourse || requestedCourse === 'all') ? 'windows' : requestedCourse;

    const profile = await Profile.findOne({ user: req.user._id });
    if (!profile || !profile.isEnrolledIn(targetCourse)) {
      await logAudit({
        action: 'AUTHORIZATION_FAILED',
        req,
        actor: req.user,
        target: targetCourse,
        details: `Access denied: User not enrolled in course "${targetCourse}"`,
      });

      const courseTitle = targetCourse === 'android'
        ? 'Android Offensive Security Development Course'
        : 'Windows Offensive Security Development Course';

      return res.status(403).json({
        status: 'fail',
        code: 'COURSE_ACCESS_DENIED',
        message: `Access denied. You are not enrolled in the ${courseTitle}.`,
        courseId: targetCourse,
      });
    }

    if (targetCourse === 'windows') {
      filter.$or = [{ courseId: 'windows' }, { courseId: { $exists: false } }, { courseId: null }];
    } else {
      filter.courseId = targetCourse;
    }
  }

  const cards = await Card.aggregate([
    { $match: filter },
    {
      $lookup: {
        from: 'repositories',
        localField: '_id',
        foreignField: 'card',
        as: 'repo',
      },
    },
    {
      $addFields: {
        internalRepoSlug: { $arrayElemAt: ['$repo.slug', 0] },
        id: '$_id',
      },
    },
    { $project: { repo: 0 } },
    { $sort: { serialNumber: 1 } },
  ]);

  res.json(cards);
});

exports.getCard = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const card = await Card.findById(req.params.id);
  if (!card) {
    return next(new AppError('Card not found.', 404));
  }

  if (req.user.role !== 'admin') {
    const permission = card.section === 'projects' ? 'projects' : 'modules';
    if (!(req.user.sidebarPermissions || ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support']).includes(permission)) {
      return res.status(403).json({ message: 'Access to this section has not been assigned.' });
    }
  }

  // Non-admins must be enrolled in card's course
  if (req.user.role !== 'admin') {
    const profile = await Profile.findOne({ user: req.user._id });
    const cardCourse = (card.courseId || 'windows').toLowerCase();
    if (!profile || !profile.isEnrolledIn(cardCourse)) {
      return res.status(403).json({
        status: 'fail',
        code: 'COURSE_ACCESS_DENIED',
        message: `Access denied. You are not enrolled in this course.`,
        courseId: cardCourse,
      });
    }
  }

  res.json(card);
});

exports.toggleProgress = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const cardId = req.params.id;
  const card = await Card.findById(cardId);
  if (!card) {
    return next(new AppError('Card not found.', 404));
  }

  if (req.user.role !== 'admin') {
    const permission = card.section === 'projects' ? 'projects' : 'modules';
    if (!(req.user.sidebarPermissions || ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support']).includes(permission)) {
      return res.status(403).json({ message: 'Access to this section has not been assigned.' });
    }
  }

  // Non-admins must be enrolled in the card's course to record progress
  if (req.user.role !== 'admin') {
    const profile = await Profile.findOne({ user: req.user._id });
    const cardCourse = (card.courseId || 'windows').toLowerCase();
    if (!profile || !profile.isEnrolledIn(cardCourse)) {
      return res.status(403).json({
        status: 'fail',
        code: 'COURSE_ACCESS_DENIED',
        message: `Access denied. You are not enrolled in this course.`,
        courseId: cardCourse,
      });
    }
  }

  const user = await User.findById(req.user._id);
  if (!user) {
    return next(new AppError('User not found.', 404));
  }

  const isCompleted = user.completedCards.some((id) => id.toString() === cardId.toString());

  if (isCompleted) {
    user.completedCards = user.completedCards.filter((id) => id.toString() !== cardId.toString());
  } else {
    // SECURITY GATE: For modules, completion is strictly gated behind a passing quiz (>= 70%)
    if (card.section === 'modules') {
      const QuizAttempt = require('../models/QuizAttempt');
      const passedAttempt = await QuizAttempt.findOne({
        user: req.user._id,
        card: card._id,
        passed: true,
      });

      if (!passedAttempt) {
        await logAudit({
          action: 'ACCESS_DENIED',
          req,
          actor: req.user,
          target: card.serialNumber || card.title,
          details: 'Direct module completion blocked: Quiz must be passed with >= 70% first.',
        });

        return res.status(403).json({
          status: 'fail',
          code: 'QUIZ_REQUIRED',
          message: 'Quiz completion is mandatory. You must score at least 70% on the module quiz to mark this module as completed.',
          cardId: card._id,
          courseId: card.courseId,
        });
      }
    }

    user.completedCards.push(cardId);
  }

  await user.save();

  res.json({ completed: !isCompleted, completedCards: user.completedCards });
});

exports.createCard = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const { title, description, serialNumber, complexity, section, githubUrl, courseId } = req.body;
  const card = await Card.create({
    title,
    description,
    serialNumber,
    complexity,
    section,
    githubUrl,
    courseId: (courseId || 'windows').toLowerCase(),
  });

  // Enterprise LMS: Ensure every upcoming/new module has an associated quiz
  if (card.section === 'modules') {
    const { ensureModuleQuiz } = require('../utils/quizSeeder');
    await ensureModuleQuiz(card);
  }

  await logAudit({
    action: 'CARD_CREATED',
    req,
    actor: req.user,
    target: card.serialNumber,
    details: `${card.title} (${card.courseId}/${card.section}/${card.complexity})`,
  });

  res.status(201).json(card);
});

exports.updateCard = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const { title, description, serialNumber, complexity, section, githubUrl, courseId } = req.body;
  const updateFields = {};
  if (title !== undefined) updateFields.title = title;
  if (description !== undefined) updateFields.description = description;
  if (serialNumber !== undefined) updateFields.serialNumber = serialNumber;
  if (complexity !== undefined) updateFields.complexity = complexity;
  if (section !== undefined) updateFields.section = section;
  if (githubUrl !== undefined) updateFields.githubUrl = githubUrl;
  if (courseId !== undefined) updateFields.courseId = courseId.toLowerCase();

  const card = await Card.findByIdAndUpdate(req.params.id, updateFields, {
    new: true,
    runValidators: true,
  });

  if (!card) {
    return next(new AppError('Card not found.', 404));
  }

  await logAudit({
    action: 'CARD_UPDATED',
    req,
    actor: req.user,
    target: card.serialNumber,
    details: `Updated ${card.title} (${card.courseId})`,
  });

  res.json(card);
});

exports.deleteCard = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(new AppError(errors.array()[0].msg, 400));
  }

  const card = await Card.findById(req.params.id);
  if (!card) {
    return next(new AppError('Card not found.', 404));
  }

  // Clean up linked repository if exists
  const repo = await Repository.findOne({ card: card._id });
  if (repo) {
    await require('../utils/oracleVideo').removeRepository(repo._id);
    await repo.deleteOne();
    await RepoFile.deleteMany({ repository: repo._id });
  }

  await card.deleteOne();

  // Clean up associated quiz and attempt logs
  if (card.section === 'modules') {
    const Quiz = require('../models/Quiz');
    const QuizAttempt = require('../models/QuizAttempt');
    await Quiz.deleteMany({ card: card._id });
    await QuizAttempt.deleteMany({ card: card._id });
  }

  await logAudit({
    action: 'CARD_DELETED',
    req,
    actor: req.user,
    target: card.serialNumber,
    details: `Deleted ${card.title}`,
  });

  res.json({ message: 'Card deleted.' });
});
