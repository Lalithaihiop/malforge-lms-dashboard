const crypto = require('crypto');
const Certificate = require('../models/Certificate');
const Profile = require('../models/Profile');
const User = require('../models/User');
const { ensureProfile } = require('../utils/profileProvisioning');

exports.list = async (req, res, next) => {
  try {
    const certificates = await Certificate.find().sort({ createdAt: -1 }).lean();
    res.json({ certificates });
  } catch (err) { next(err); }
};

exports.listIssued = async (req, res, next) => {
  try {
    const profiles = await Profile.find({ 'certifications.0': { $exists: true } }).select('user fullName certifications').populate('user', 'username email').lean();
    const assignments = profiles.flatMap(profile => (profile.certifications || []).map(cert => ({ ...cert, user: profile.user ? { ...profile.user, fullName: profile.fullName || '' } : null })));
    assignments.sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt));
    res.json({ assignments });
  } catch (err) { next(err); }
};

exports.create = async (req, res, next) => {
  try {
    const title = String(req.body.title || '').trim();
    const course = String(req.body.course || '').toLowerCase();
    const certificateUrl = String(req.body.certificateUrl || '').trim();
    if (!title || title.length > 120) return res.status(400).json({ message: 'Certificate title is required and must be at most 120 characters.' });
    if (!['windows', 'android'].includes(course)) return res.status(400).json({ message: 'Choose a valid course.' });
    if (certificateUrl && !/^https:\/\//i.test(certificateUrl)) return res.status(400).json({ message: 'Certificate link must use HTTPS.' });
    const certificate = await Certificate.create({ title, course, certificateUrl, createdBy: req.user._id });
    res.status(201).json({ certificate });
  } catch (err) { next(err); }
};

exports.assign = async (req, res, next) => {
  try {
    const { userId, certificateId } = req.body;
    if (!userId || !certificateId) return res.status(400).json({ message: 'Choose a student and certificate.' });
    const [student, certificate] = await Promise.all([
      User.findById(userId).select('_id username role'),
      Certificate.findById(certificateId),
    ]);
    if (!student || student.role === 'admin') return res.status(404).json({ message: 'Student not found.' });
    if (!certificate) return res.status(404).json({ message: 'Certificate template not found.' });
    const { profile } = await ensureProfile(student, { reason: 'certificate assignment' });
    const credentialId = `MF-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    profile.certifications.push({
      title: certificate.title,
      credentialId,
      issuedAt: new Date(),
      badgeIcon: 'shield',
      course: certificate.course,
      certificateUrl: certificate.certificateUrl,
    });
    await profile.save();
    res.status(201).json({ certification: profile.certifications[profile.certifications.length - 1] });
  } catch (err) { next(err); }
};
