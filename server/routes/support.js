const express = require('express');
const { body, param } = require('express-validator');
const { auth, isAdmin } = require('../middleware/auth');
const controller = require('../controllers/supportController');
const SupportQuery = require('../models/SupportQuery');
const { subscribe } = require('../utils/supportEvents');

const router = express.Router();
const studentOnly = (req, res, next) => req.user.role === 'admin'
  ? res.status(403).json({ message: 'Administrators manage student tickets from the support inbox.' })
  : next();
router.get('/mine', auth, studentOnly, controller.listMine);
router.post('/', auth, studentOnly, [body('subject').isString().trim().notEmpty().isLength({ max: 160 }), body('message').isString().trim().notEmpty().isLength({ max: 5000 })], controller.create);
router.get('/admin/all', auth, isAdmin, controller.listAll);
router.get('/events', auth, async (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
  startEventStream(res, 'admins');
});
router.get('/:id/events', auth, async (req, res, next) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(400).end();
    const query = await SupportQuery.findById(req.params.id).select('user').lean();
    if (!query) return res.status(404).end();
    if (req.user.role !== 'admin' && query.user.toString() !== req.user._id.toString()) return res.status(403).end();
    startEventStream(res, `query:${query._id}`);
  } catch (err) { next(err); }
});
router.get('/:id', auth, [param('id').isMongoId()], controller.getOne);
router.post('/:id/messages', auth, [param('id').isMongoId(), body('message').isString().trim().notEmpty().isLength({ max: 5000 })], controller.reply);
router.patch('/:id/status', auth, isAdmin, [param('id').isMongoId(), body('status').isIn(['Open', 'In Progress', 'Resolved'])], controller.setStatus);

function startEventStream(res, channel) {
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write(': connected\n\n');
  const unsubscribe = subscribe(channel, res);
  const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 25000);
  res.on('close', () => { clearInterval(heartbeat); unsubscribe(); });
}
module.exports = router;
