const Notification = require('../models/Notification');

// admin create
exports.create = async (req, res, next) => {
  try {
    const { title, message, type, channel, broadcast, recipient } = req.body;
    if (!title || !title.trim()) return res.status(400).json({ message: 'Title is required' });
    if (!message || !message.trim()) return res.status(400).json({ message: 'Message is required' });

    const n = await Notification.create({
      recipient: broadcast || !recipient ? null : recipient,
      title: title.trim(),
      message: message.trim(),
      type: type === 'general' ? 'general' : 'admin',
      channel: ['all', 'android', 'windows'].includes(channel) ? channel : 'all',
      createdBy: req.user._id,
    });
    res.status(201).json({ notification: n });
  } catch (e) { next(e); }
};

exports.listSent = async (req, res, next) => {
  try {
    const { channel, type, q } = req.query;
    const filter = { createdBy: req.user._id };
    if (channel && channel !== 'all') filter.channel = channel;
    if (type && type !== 'all') filter.type = type;
    if (q && q.trim()) {
      filter.$or = [
        { title: { $regex: q.trim(), $options: 'i' } },
        { message: { $regex: q.trim(), $options: 'i' } },
      ];
    }
    const items = await Notification.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('createdBy', 'username');
    res.json({ notifications: items });
  } catch (e) { next(e); }
};

exports.listForUser = async (req, res, next) => {
  try {
    const { type, unread } = req.query;
    const filter = {
      isActive: true,
      $or: [{ recipient: null }, { recipient: req.user._id }],
    };
    if (type && type !== 'all') filter.type = type;
    if (unread === 'true' || unread === '1') {
      filter.readBy = { $nin: [req.user._id] };
    }
    const items = await Notification.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('createdBy', 'username');
    const data = items.map((n) => {
      const obj = n.toObject();
      obj.isRead = (n.readBy || []).some((id) => id.toString() === req.user._id.toString());
      return obj;
    });
    const unreadCount = await Notification.countDocuments({
      isActive: true,
      $or: [{ recipient: null }, { recipient: req.user._id }],
      readBy: { $nin: [req.user._id] },
    });
    res.json({ notifications: data, unreadCount });
  } catch (e) { next(e); }
};

exports.unreadCount = async (req, res, next) => {
  try {
    const count = await Notification.countDocuments({
      isActive: true,
      $or: [{ recipient: null }, { recipient: req.user._id }],
      readBy: { $nin: [req.user._id] },
    });
    res.json({ count });
  } catch (e) { next(e); }
};

exports.markRead = async (req, res, next) => {
  try {
    await Notification.updateOne(
      { _id: req.params.id },
      { $addToSet: { readBy: req.user._id } }
    );
    res.json({ ok: true });
  } catch (e) { next(e); }
};

exports.markAllRead = async (req, res, next) => {
  try {
    await Notification.updateMany(
      {
        isActive: true,
        $or: [{ recipient: null }, { recipient: req.user._id }],
        readBy: { $nin: [req.user._id] },
      },
      { $addToSet: { readBy: req.user._id } }
    );
    res.json({ ok: true });
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try {
    const n = await Notification.findOneAndDelete({ _id: req.params.id });
    if (!n) return res.status(404).json({ message: 'Notification not found' });
    res.json({ ok: true });
  } catch (e) { next(e); }
};
