const express = require('express');
const { auth, isAdmin } = require('../middleware/auth');
const controller = require('../controllers/certificateController');

const router = express.Router();
router.get('/', auth, isAdmin, controller.list);
router.get('/issued', auth, isAdmin, controller.listIssued);
router.post('/', auth, isAdmin, controller.create);
router.post('/assign', auth, isAdmin, controller.assign);

module.exports = router;
