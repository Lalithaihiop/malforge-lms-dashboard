const express = require('express');
const router = express.Router();
const c = require('../controllers/notificationController');
const { auth, isAdmin } = require('../middleware/auth');

router.post('/', auth, isAdmin, c.create);
router.get('/sent', auth, isAdmin, c.listSent);
router.get('/unread-count', auth, c.unreadCount);
router.post('/read-all', auth, c.markAllRead);
router.get('/', auth, c.listForUser);
router.post('/:id/read', auth, c.markRead);
router.delete('/:id', auth, isAdmin, c.remove);

module.exports = router;
