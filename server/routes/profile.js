const express = require('express');
const { body, param } = require('express-validator');
const { auth, isAdmin } = require('../middleware/auth');
const profileController = require('../controllers/profileController');

const router = express.Router();

const profileUpdateValidators = [
  body('fullName').optional().isString().trim().isLength({ max: 100 }).withMessage('Full name must not exceed 100 characters'),
  body('headline').optional().isString().trim().isLength({ max: 120 }).withMessage('Headline must not exceed 120 characters'),
  body('bio').optional().isString().trim().isLength({ max: 500 }).withMessage('Bio must not exceed 500 characters'),
  body('dateOfBirth')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Date of birth must be a valid date')
    .bail()
    .custom((value) => {
      if (new Date(value) > new Date()) {
        throw new Error('Date of birth cannot be in the future');
      }
      return true;
    }),
  body('avatar')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 700000 })
    .withMessage('Avatar image must not exceed 700 KB after optimization')
    .custom((val) => {
      if (!val) return true;
      if (
        /^https?:\/\//i.test(val) ||
        /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(val)
      ) {
        return true;
      }
      throw new Error('Avatar must be an HTTP/HTTPS URL or a valid image data URI');
    }),
  body('contact.email')
    .optional({ checkFalsy: true })
    .isString()
    .withMessage('Contact email must be a string')
    .bail()
    .trim()
    .isLength({ max: 254 })
    .withMessage('Contact email must not exceed 254 characters')
    .bail()
    .isEmail()
    .withMessage('Contact email must be a valid email address'),
  body('contact.phone').optional().isString().trim().isLength({ max: 30 }),
  body('contact.country').optional().isString().trim().isLength({ max: 100 }),
  body('contact.location').optional().isString().trim().isLength({ max: 100 }),
  body('contact.organization').optional().isString().trim().isLength({ max: 100 }),
  body('contact.website')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 200 })
    .withMessage('Website URL must not exceed 200 characters')
    .custom((val) => {
      if (!val) return true;
      if (/^(javascript|vbscript|data):/i.test(val)) {
        throw new Error('Invalid URL protocol for website');
      }
      return true;
    }),
  body('contact.github').optional().isString().trim().isLength({ max: 100 }),
  body('contact.linkedin').optional().isString().trim().isLength({ max: 100 }),
  body('contact.discord').optional().isString().trim().isLength({ max: 100 }),
  body('contact.twitter').optional().isString().trim().isLength({ max: 100 }),
  body('preferences.theme').optional().isString(),
  body('preferences.preferredLanguage').optional().isString().isIn(['C/C++', 'PowerShell', 'C#', 'Assembly', 'Python', 'Go', 'Rust', 'Java/Kotlin']),
  body('preferences.experienceLevel').optional().isString().isIn(['Beginner', 'Intermediate', 'Advanced', 'Red Teamer']),
  body('customFields').optional().isObject().withMessage('customFields must be a valid key-value object'),
];

// User self-service
router.get('/me', auth, profileController.getMyProfile);
router.patch('/me', auth, profileUpdateValidators, profileController.updateMyProfile);

// Admin-only user profile inspection and course-access management
router.get(
  '/user/:id',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid user ID')],
  profileController.getUserProfile
);

router.patch(
  '/user/:id/courses',
  auth,
  isAdmin,
  [
    param('id').isMongoId().withMessage('Invalid user ID'),
    body('enrolledTracks').isArray().withMessage('enrolledTracks must be an array'),
    body('enrolledTracks.*.trackId')
      .isString()
      .trim()
      .notEmpty()
      .isLength({ max: 50 })
      .withMessage('Track ID is required and must be at most 50 characters'),
    body('enrolledTracks.*.courseId')
      .isString()
      .trim()
      .toLowerCase()
      .isIn(['windows', 'android'])
      .withMessage('Course ID must be windows or android'),
    body('enrolledTracks.*.status')
      .optional()
      .isIn(['Active', 'In Progress', 'Completed', 'Paused'])
      .withMessage('Invalid track status'),
    body('enrolledTracks.*.level')
      .optional()
      .isIn(['Fundamentals', 'Intermediate', 'Advanced', 'Expert'])
      .withMessage('Invalid track level'),
  ],
  profileController.adminUpdateUserCourses
);

router.patch(
  '/user/:id',
  auth,
  isAdmin,
  [
    param('id').isMongoId().withMessage('Invalid user ID'),
    ...profileUpdateValidators,
  ],
  profileController.adminUpdateUserProfile
);

module.exports = router;
