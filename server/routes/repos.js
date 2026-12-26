const express = require('express');
const { body, param, query } = require('express-validator');
const { auth, isAdmin } = require('../middleware/auth');
const reposController = require('../controllers/reposController');

const router = express.Router();

// ── ROUTES ──────────────────────────────────────────────────────────

router.get(
  '/',
  auth,
  reposController.listRepos
);

router.get(
  '/:slug',
  auth,
  [param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug')],
  reposController.getRepo
);

router.post(
  '/',
  auth,
  isAdmin,
  [
    body('name').notEmpty().withMessage('Name is required'),
    body('cardId').isMongoId().withMessage('Valid Card ID is required'),
  ],
  reposController.createRepo
);

router.put(
  '/:slug',
  auth,
  isAdmin,
  [param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug')],
  reposController.updateRepo
);

router.delete(
  '/:slug',
  auth,
  isAdmin,
  [param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug')],
  reposController.deleteRepo
);

// ── FILE MANAGEMENT ───────────────────────────────────────────────

router.get(
  '/:slug/media/*',
  auth,
  [param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug')],
  reposController.getFileMedia
);

router.put(
  '/:slug/media/*',
  auth,
  isAdmin,
  [param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug')],
  reposController.uploadVideo
);

router.get(
  '/:slug/file/*',
  auth,
  [param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug')],
  reposController.getFileContent
);

router.get(
  '/:slug/tree',
  auth,
  [param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug')],
  reposController.getDirectoryListing
);

router.post(
  '/:slug/files',
  auth,
  isAdmin,
  [
    param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug'),
    body('path').notEmpty().withMessage('Path is required').isLength({ max: 500 }),
    body('type').isIn(['file', 'directory']).withMessage('Type must be file or directory'),
    body('content').optional().isString(),
  ],
  reposController.createFileOrDirectory
);

router.put(
  '/:slug/files',
  auth,
  isAdmin,
  [
    param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug'),
    body('path').notEmpty().withMessage('Path is required'),
    body('content').isString().withMessage('Content is required'),
  ],
  reposController.updateFileContent
);

router.delete(
  '/:slug/files',
  auth,
  isAdmin,
  [
    param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug'),
    body('path').notEmpty().withMessage('Path is required'),
  ],
  reposController.deleteFileOrDirectory
);

router.put(
  '/:slug/files/rename',
  auth,
  isAdmin,
  [
    param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug'),
    body('oldPath').notEmpty().withMessage('Old path is required'),
    body('newPath').notEmpty().withMessage('New path is required'),
  ],
  reposController.renameFileOrDirectory
);

router.post(
  '/:slug/upload',
  auth,
  isAdmin,
  [
    param('slug').matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).withMessage('Invalid slug'),
    body('files').isArray({ min: 1, max: 50 }).withMessage('Files array required (1-50 items)'),
    body('files.*.path').notEmpty().withMessage('Each file must have a path'),
    body('files.*.content').isString().withMessage('Each file must have content'),
  ],
  reposController.batchUploadFiles
);

module.exports = router;
