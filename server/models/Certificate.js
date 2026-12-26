const mongoose = require('mongoose');

const certificateSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  course: { type: String, enum: ['windows', 'android'], required: true },
  certificateUrl: { type: String, default: '', maxlength: 2048 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

module.exports = mongoose.model('Certificate', certificateSchema);
