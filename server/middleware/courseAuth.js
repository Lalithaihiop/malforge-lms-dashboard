const Profile = require('../models/Profile');
const AppError = require('../utils/AppError');
const logAudit = require('../utils/logAudit');
const { ensureProfileSafe } = require('../utils/profileProvisioning');

/**
 * Resolves a list of course IDs the user is currently enrolled in with an active track.
 * Admins are implicitly enrolled in all courses.
 */
async function getUserEnrolledCourses(user) {
  if (!user) return [];
  if (user.role === 'admin') {
    return ['windows', 'android'];
  }

  const { profile } = await ensureProfileSafe(user, { reason: 'getUserEnrolledCourses' });
  if (!profile || !Array.isArray(profile.enrolledTracks)) {
    return [];
  }

  const courses = new Set();
  for (const track of profile.enrolledTracks) {
    if (track.status === 'Paused') continue;
    if (track.courseId) {
      courses.add(track.courseId.toLowerCase());
    } else if (track.trackId && track.trackId.startsWith('WIN')) {
      courses.add('windows');
    } else if (track.trackId && track.trackId.startsWith('AND')) {
      courses.add('android');
    }
  }

  return Array.from(courses);
}

/**
 * Middleware factory that enforces enrollment in a specific course.
 * @param {Function|string} courseResolver - A courseId string or a function (req) => courseId
 */
function requireCourseAccess(courseResolver = 'windows') {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return next(new AppError('Authentication required.', 401));
      }

      // Admins have unrestricted access to all courses
      if (req.user.role === 'admin') {
        return next();
      }

      const targetCourse = typeof courseResolver === 'function'
        ? courseResolver(req)
        : (req.params.courseId || req.query.courseId || courseResolver || 'windows');

      const normalizedCourse = (targetCourse || 'windows').toLowerCase();

      const profile = await Profile.findOne({ user: req.user._id });
      if (!profile || !profile.isEnrolledIn(normalizedCourse)) {
        await logAudit({
          action: 'AUTHORIZATION_FAILED',
          req,
          actor: req.user,
          target: normalizedCourse,
          details: `User ${req.user.username} attempted to access unenrolled course "${normalizedCourse}"`,
        });

        const courseTitle = normalizedCourse === 'android'
          ? 'Android Offensive Security Development Course'
          : 'Windows Offensive Security Development Course';

        return res.status(403).json({
          status: 'fail',
          code: 'COURSE_ACCESS_DENIED',
          message: `Access denied. You are not enrolled in the ${courseTitle}.`,
          courseId: normalizedCourse,
        });
      }

      req.courseId = normalizedCourse;
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  getUserEnrolledCourses,
  requireCourseAccess,
};
