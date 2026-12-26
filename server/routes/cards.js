const express = require('express');
const { body, param, query } = require('express-validator');
const { auth, isAdmin } = require('../middleware/auth');
const cardsController = require('../controllers/cardsController');
const { VALID_SECTIONS, VALID_COMPLEXITY, GITHUB_URL_REGEX } = require('../utils/validators');

const router = express.Router();

// ── Shared card field validators ────────────────────────────
const cardFieldValidators = (isUpdate = false) => {
  const wrapper = isUpdate ? (v) => v.optional() : (v) => v;
  return [
    wrapper(body('title'))
      .notEmpty()
      .withMessage('Title is required')
      .isLength({ max: 120 })
      .withMessage('Title must not exceed 120 characters'),
    wrapper(body('description'))
      .notEmpty()
      .withMessage('Description is required')
      .isLength({ max: 1000 })
      .withMessage('Description must not exceed 1000 characters'),
    wrapper(body('serialNumber')).notEmpty().withMessage('Serial number is required'),
    wrapper(body('complexity'))
      .isIn(VALID_COMPLEXITY)
      .withMessage(`Complexity must be one of: ${VALID_COMPLEXITY.join(', ')}`),
    wrapper(body('section'))
      .isIn(VALID_SECTIONS)
      .withMessage(`Section must be one of: ${VALID_SECTIONS.join(', ')}`),
    wrapper(body('courseId'))
      .optional()
      .isIn(['windows', 'android'])
      .withMessage('courseId must be either windows or android'),
    // githubUrl is optional — cards can use internal repos instead
    body('githubUrl')
      .optional({ values: 'falsy' })
      .isURL()
      .withMessage('Valid URL is required')
      .matches(GITHUB_URL_REGEX)
      .withMessage('Must be a valid GitHub URL starting with https://github.com/'),
  ];
};

// ── ROUTES ──────────────────────────────────────────────────────────

router.get(
  '/',
  auth,
  [
    query('section').optional().isIn(VALID_SECTIONS).withMessage(`section must be one of: ${VALID_SECTIONS.join(', ')}`),
    query('complexity').optional().isIn(VALID_COMPLEXITY).withMessage(`complexity must be one of: ${VALID_COMPLEXITY.join(', ')}`),
    query('courseId').optional().isIn(['windows', 'android', 'all']).withMessage('courseId must be windows, android, or all'),
    query('course').optional().isIn(['windows', 'android', 'all']).withMessage('course must be windows, android, or all'),
  ],
  cardsController.listCards
);

router.get(
  '/:id',
  auth,
  [param('id').isMongoId().withMessage('Invalid card ID')],
  cardsController.getCard
);

router.post(
  '/:id/progress',
  auth,
  [param('id').isMongoId().withMessage('Invalid card ID')],
  cardsController.toggleProgress
);

router.post(
  '/',
  auth,
  isAdmin,
  cardFieldValidators(false),
  cardsController.createCard
);

router.put(
  '/:id',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid card ID'), ...cardFieldValidators(true)],
  cardsController.updateCard
);

router.delete(
  '/:id',
  auth,
  isAdmin,
  [param('id').isMongoId().withMessage('Invalid card ID')],
  cardsController.deleteCard
);

module.exports = router;
