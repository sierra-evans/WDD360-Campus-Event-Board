const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema({
  title:         { type: String, required: true, maxlength: 100, trim: true },
  description:   { type: String, required: true, maxlength: 2000 },
  category:      { type: String, required: true,
                   enum: ['academic', 'social', 'tech', 'sports', 'arts', 'other'] },
  location:      { type: String, required: true },
  startTime:     { type: Date, required: true },
  capacity:      { type: Number, required: true, min: 1 },
  organizerName: { type: String, required: true, trim: true },
  rsvpCount:     { type: Number, default: 0, min: 0 },
  passcodeHash:  { type: String, required: true, select: false },
  createdAt:     { type: Date, default: Date.now }
});

module.exports = mongoose.model('Event', eventSchema);