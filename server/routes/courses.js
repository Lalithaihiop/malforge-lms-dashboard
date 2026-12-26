const express = require('express');
const { param } = require('express-validator');
const { auth } = require('../middleware/auth');
const coursesController = require('../controllers/coursesController');

const router = express.Router();

router.get('/', auth, coursesController.listCourses);

router.get(
  '/:courseId',
  auth,
  [param('courseId').isSlug().withMessage('Invalid course ID')],
  coursesController.getCourse
);

module.exports = router;
