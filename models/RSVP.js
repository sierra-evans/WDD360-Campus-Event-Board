const mongoose = require('mongoose');

const rsvpSchema = new mongoose.Schema({
    event: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Event',
        required: true
    },
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

// Prevent the same email from registering for the same event twice.
rsvpSchema.index({ event: 1, email: 1 }, { unique: true });

module.exports = mongoose.model('RSVP', rsvpSchema);