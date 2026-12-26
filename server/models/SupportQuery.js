const mongoose = require('mongoose');

const supportMessageSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  senderRole: { type: String, enum: ['admin', 'user'], required: true },
  senderName: { type: String, required: true, maxlength: 80 },
  senderEmail: { type: String, required: true, maxlength: 254 },
  avatar: { type: String, default: '' },
  message: { type: String, required: true, trim: true, maxlength: 5000 },
}, { timestamps: true });

const supportQuerySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  subject: { type: String, required: true, trim: true, maxlength: 160 },
  status: { type: String, enum: ['Open', 'In Progress', 'Resolved'], default: 'Open', index: true },
  messages: { type: [supportMessageSchema], default: [] },
  lastMessageAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

supportQuerySchema.index({ lastMessageAt: -1 });
module.exports = mongoose.model('SupportQuery', supportQuerySchema);
