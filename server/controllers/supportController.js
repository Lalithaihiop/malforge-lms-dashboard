const SupportQuery = require('../models/SupportQuery');
const User = require('../models/User');
const Profile = require('../models/Profile');
const Notification = require('../models/Notification');
const supportEvents = require('../utils/supportEvents');

const senderDetails = async (user) => {
  const profile = await Profile.findOne({ user: user._id }).select('avatar').lean();
  return {
    sender: user._id,
    senderRole: user.role,
    senderName: user.username,
    senderEmail: user.email,
    avatar: profile?.avatar || '',
  };
};

const isParticipant = (query, user) => user.role === 'admin' || (query.user?._id || query.user).toString() === user._id.toString();

exports.listMine = async (req, res, next) => {
  try {
    const queries = await SupportQuery.find({ user: req.user._id }).sort({ lastMessageAt: -1 }).lean();
    res.json({ queries });
  } catch (err) { next(err); }
};

exports.listAll = async (_req, res, next) => {
  try {
    const queries = await SupportQuery.find().populate('user', 'username email').sort({ lastMessageAt: -1 }).lean();
    const profileIds = queries.map(q => q.user?._id).filter(Boolean);
    const profiles = await Profile.find({ user: { $in: profileIds } }).select('user avatar fullName').lean();
    const profileByUser = new Map(profiles.map(p => [p.user.toString(), p]));
    res.json({ queries: queries.map(q => {
      const profile = q.user ? profileByUser.get(q.user._id.toString()) : null;
      return { ...q, user: q.user ? { ...q.user, avatar: profile?.avatar || '', fullName: profile?.fullName || '' } : null };
    }) });
  } catch (err) { next(err); }
};

exports.create = async (req, res, next) => {
  try {
    const subject = String(req.body.subject || '').trim();
    const message = String(req.body.message || '').trim();
    if (!subject || subject.length > 160) return res.status(400).json({ message: 'Subject is required and must be at most 160 characters.' });
    if (!message || message.length > 5000) return res.status(400).json({ message: 'Message is required and must be at most 5000 characters.' });
    const sender = await senderDetails(req.user);
    const query = await SupportQuery.create({ user: req.user._id, subject, messages: [{ ...sender, message }] });
    supportEvents.publish(query._id, 'new-query');
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
    if (admins.length) {
      await Notification.insertMany(admins.map(admin => ({
        recipient: admin._id,
        type: 'admin',
        channel: 'all',
        title: `New support query: ${subject}`,
        message: `${req.user.username} (${req.user.email}) submitted a support request.`,
        createdBy: req.user._id,
      })));
    }
    res.status(201).json({ query });
  } catch (err) { next(err); }
};

exports.getOne = async (req, res, next) => {
  try {
    const query = await SupportQuery.findById(req.params.id).populate('user', 'username email').lean();
    if (!query) return res.status(404).json({ message: 'Support query not found.' });
    if (!isParticipant(query, req.user)) return res.status(403).json({ message: 'You cannot view this support query.' });
    if (req.user.role === 'admin' && query.user) {
      const profile = await Profile.findOne({ user: query.user._id }).select('avatar fullName').lean();
      query.user.avatar = profile?.avatar || '';
      query.user.fullName = profile?.fullName || '';
    }
    res.json({ query });
  } catch (err) { next(err); }
};

exports.reply = async (req, res, next) => {
  try {
    const message = String(req.body.message || '').trim();
    if (!message || message.length > 5000) return res.status(400).json({ message: 'Reply is required and must be at most 5000 characters.' });
    const query = await SupportQuery.findById(req.params.id);
    if (!query) return res.status(404).json({ message: 'Support query not found.' });
    if (!isParticipant(query, req.user)) return res.status(403).json({ message: 'You cannot reply to this support query.' });
    const sender = await senderDetails(req.user);
    query.messages.push({ ...sender, message });
    query.lastMessageAt = new Date();
    if (req.user.role === 'admin' && query.status === 'Open') query.status = 'In Progress';
    if (req.user.role !== 'admin' && query.status === 'Resolved') query.status = 'Open';
    await query.save();
    supportEvents.publish(query._id, 'new-message');
    if (req.user.role === 'admin') {
      await Notification.create({ recipient: query.user, type: 'admin', channel: 'all', title: `Support replied: ${query.subject}`, message: 'An administrator replied to your support query.', createdBy: req.user._id });
    } else {
      const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
      if (admins.length) await Notification.insertMany(admins.map(admin => ({ recipient: admin._id, type: 'admin', channel: 'all', title: `Student replied: ${query.subject}`, message: `${req.user.username} (${req.user.email}) sent a new message.`, createdBy: req.user._id })));
    }
    res.json({ query });
  } catch (err) { next(err); }
};

exports.setStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['Open', 'In Progress', 'Resolved'].includes(status)) return res.status(400).json({ message: 'Invalid support status.' });
    const query = await SupportQuery.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!query) return res.status(404).json({ message: 'Support query not found.' });
    supportEvents.publish(query._id, 'status-changed');
    res.json({ query });
  } catch (err) { next(err); }
};
