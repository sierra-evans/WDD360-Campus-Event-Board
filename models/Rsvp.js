"use strict";

const mongoose = require("mongoose");

const rsvpSchema = new mongoose.Schema({
  event: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Event",
    required: [true, "Event is required."],
  },
  name: {
    type: String,
    required: [true, "Name is required."],
    trim: true,
  },
  email: {
    type: String,
    required: [true, "Email is required."],
    trim: true,
    lowercase: true, // so Sam@x.com and sam@x.com count as the same person
    match: [/.+@.+\..+/, "Please enter a valid email address."],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Prevents duplicate RSVPs: one email per event.
// Also speeds up the capacity check (counting RSVPs by event).
rsvpSchema.index({ event: 1, email: 1 }, { unique: true });

module.exports = mongoose.model("Rsvp", rsvpSchema);
