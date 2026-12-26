const Course = require('../models/Course');
const Card = require('../models/Card');
const Profile = require('../models/Profile');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/AppError');
const { getUserEnrolledCourses } = require('../middleware/courseAuth');

exports.listCourses = catchAsync(async (req, res, next) => {
  const courses = await Course.find({ isActive: true }).sort({ order: 1 }).lean();

  const enrolledCourseIds = req.user ? await getUserEnrolledCourses(req.user) : [];

  // Compute card counts per course in parallel
  const enriched = await Promise.all(
    courses.map(async (course) => {
      const [modulesCount, projectsCount] = await Promise.all([
        Card.countDocuments({ courseId: course.courseId, section: 'modules' }),
        Card.countDocuments({ courseId: course.courseId, section: 'projects' }),
      ]);

      const isEnrolled = req.user?.role === 'admin'
        ? true
        : enrolledCourseIds.includes(course.courseId.toLowerCase());

      return {
        ...course,
        modulesCount,
        projectsCount,
        totalCards: modulesCount + projectsCount,
        isEnrolled,
      };
    })
  );

  res.json(enriched);
});

exports.getCourse = catchAsync(async (req, res, next) => {
  const { courseId } = req.params;
  const course = await Course.findOne({ courseId: courseId.toLowerCase() }).lean();

  if (!course) {
    return next(new AppError('Course not found', 404));
  }

  const enrolledCourseIds = req.user ? await getUserEnrolledCourses(req.user) : [];
  const isEnrolled = req.user?.role === 'admin'
    ? true
    : enrolledCourseIds.includes(course.courseId.toLowerCase());

  const [modulesCount, projectsCount] = await Promise.all([
    Card.countDocuments({ courseId: course.courseId, section: 'modules' }),
    Card.countDocuments({ courseId: course.courseId, section: 'projects' }),
  ]);

  res.json({
    ...course,
    modulesCount,
    projectsCount,
    totalCards: modulesCount + projectsCount,
    isEnrolled,
  });
});
