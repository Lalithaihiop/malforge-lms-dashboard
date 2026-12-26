const User = require('../models/User');
const Card = require('../models/Card');
const Profile = require('../models/Profile');
const Repository = require('../models/Repository');
const AuditLog = require('../models/AuditLog');
const catchAsync = require('../utils/catchAsync');

exports.getOverview = catchAsync(async (req, res) => {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  // Run all queries in parallel for maximum performance
  const [
    totalUsers,
    activeUsers,
    inactiveUsers,
    newUsersThisWeek,
    totalCards,
    modulesCount,
    projectsCount,
    windowsCardsCount,
    androidCardsCount,
    totalRepos,
    repoStats,
    recentLogs,
    recentLogsDanger,
    recentLogsWarning,
    allProfiles,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ isActive: true }),
    User.countDocuments({ isActive: false }),
    User.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),

    Card.countDocuments({}),
    Card.countDocuments({ section: 'modules' }),
    Card.countDocuments({ section: 'projects' }),
    Card.countDocuments({ courseId: 'windows' }),
    Card.countDocuments({ courseId: 'android' }),

    Repository.countDocuments({}),
    Repository.aggregate([
      {
        $group: {
          _id: null,
          totalFiles: { $sum: '$fileCount' },
          totalSize: { $sum: '$totalSize' },
        },
      },
    ]),

    AuditLog.find({})
      .sort({ createdAt: -1 })
      .limit(6)
      .select('action actorName target createdAt details ip')
      .lean(),

    AuditLog.countDocuments({
      createdAt: { $gte: thirtyDaysAgo },
      action: { $in: ['AUTHORIZATION_FAILED', 'ACCESS_DENIED', 'USER_DELETED', 'ALL_SESSIONS_INVALIDATED'] },
    }),

    AuditLog.countDocuments({
      createdAt: { $gte: thirtyDaysAgo },
      action: { $in: ['LOGIN_FAILED', 'MFA_RESET', 'USER_DEACTIVATED'] },
    }),

    Profile.find({}).select('user enrolledTracks').lean(),
  ]);

  // Compute course enrollment breakdown
  let windowsOnly = 0;
  let androidOnly = 0;
  let bothCourses = 0;
  let noneEnrolled = 0;

  for (const p of allProfiles) {
    const tracks = p.enrolledTracks || [];
    const hasWin = tracks.some((t) => (t.courseId === 'windows' || (t.trackId && t.trackId.startsWith('WIN'))) && t.status !== 'Paused');
    const hasAnd = tracks.some((t) => (t.courseId === 'android' || (t.trackId && t.trackId.startsWith('AND'))) && t.status !== 'Paused');

    if (hasWin && hasAnd) bothCourses++;
    else if (hasWin) windowsOnly++;
    else if (hasAnd) androidOnly++;
    else noneEnrolled++;
  }

  const aggregated = repoStats[0] || { totalFiles: 0, totalSize: 0 };

  res.json({
    users: {
      total: totalUsers,
      active: activeUsers,
      inactive: inactiveUsers,
      newThisWeek: newUsersThisWeek,
      distribution: {
        windowsOnly,
        androidOnly,
        bothCourses,
        noneEnrolled,
      },
    },
    cards: {
      total: totalCards,
      modules: modulesCount,
      projects: projectsCount,
      windows: windowsCardsCount,
      android: androidCardsCount,
    },
    repos: {
      total: totalRepos,
      totalFiles: aggregated.totalFiles,
      totalSize: aggregated.totalSize,
    },
    security: {
      dangerEvents30d: recentLogsDanger,
      warningEvents30d: recentLogsWarning,
    },
    recentActivity: recentLogs,
  });
});
