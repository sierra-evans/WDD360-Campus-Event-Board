"use strict";

const express = require("express");
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");

const Event = require("../models/Event");
const Rsvp = require("../models/Rsvp");
const verifyPasscode = require("../middleware/verifyPasscode");

const router = express.Router();

const SALT_ROUNDS = 10;
const MIN_PASSCODE_LENGTH = 4;
const FULL_MESSAGE = "Sorry, this event is full.";
const CLOSED_MESSAGE = "RSVPs are closed for this event.";

// Whitelist: clients can never set passcodeHash, createdAt, _id, etc.
const EVENT_FIELDS = [
  "title",
  "description",
  "category",
  "location",
  "startTime",
  "capacity",
  "organizerName",
];

const LABELS = {
  title: "Title",
  description: "Description",
  category: "Category",
  location: "Location",
  startTime: "Date/time",
  capacity: "Capacity",
  organizerName: "Organizer",
  passcode: "Passcode",
  name: "Name",
  email: "Email",
};

/* ---------- helpers ---------- */

function pickEventFields(body = {}) {
  const picked = {};
  for (const field of EVENT_FIELDS) {
    if (body[field] !== undefined) picked[field] = body[field];
  }
  return picked;
}

/** Event as sent to the client – never includes the passcode hash. */
function toPublic(event) {
  const obj = event.toObject();
  delete obj.passcodeHash;
  return obj;
}

function friendlyMessage(path, err) {
  const label = LABELS[path] ?? path;
  switch (err.kind) {
    case "required":
      return `${label} is required.`;
    case "maxlength":
      return `${label} is too long.`;
    case "min":
      return `${label} must be at least ${err.properties.min}.`;
    case "enum":
      return `Please choose a valid ${label.toLowerCase()}.`;
    case "regexp":
      return err.message; // custom message from the schema
    default:
      return err.name === "CastError" ? `${label} is not valid.` : err.message;
  }
}

/** Turns a Mongoose ValidationError into { fieldName: "message" }. */
function validationDetails(validationError) {
  return Object.fromEntries(
    Object.entries(validationError.errors).map(([path, err]) => [
      path,
      friendlyMessage(path, err),
    ])
  );
}

function sendValidationError(res, details) {
  return res
    .status(400)
    .json({ error: "Please fix the highlighted fields.", details });
}

function passcodeProblem(passcode) {
  if (typeof passcode !== "string" || passcode.length < MIN_PASSCODE_LENGTH) {
    return `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters.`;
  }
  return null;
}

/** Wraps an async handler so every failure ends up in one place. */
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (err) {
    if (err.name === "ValidationError") {
      return sendValidationError(res, validationDetails(err));
    }
    if (err.code === 11000) {
      return res.status(409).json({
        error: "That email has already RSVP'd to this event.",
        details: { email: "That email has already RSVP'd to this event." },
      });
    }
    next(err); // unexpected → your errorHandler middleware
  }
};

// Reject malformed ids once, for every route below that has :id
router.param("id", (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid event id." });
  }
  next();
});

/* ---------- POST /api/events – create (sets the passcode) ---------- */
router.post(
  "/",
  handle(async (req, res) => {
    const { passcode } = req.body;
    const passcodeError = passcodeProblem(passcode);

    const event = new Event({
      ...pickEventFields(req.body),
      // placeholder keeps the "required" check quiet so we can report every error at once
      passcodeHash: passcodeError ? "pending" : await bcrypt.hash(passcode, SALT_ROUNDS),
    });

    const validationError = event.validateSync();
    const details = {
      ...(validationError ? validationDetails(validationError) : {}),
      ...(passcodeError ? { passcode: passcodeError } : {}),
    };
    if (Object.keys(details).length > 0) {
      return sendValidationError(res, details);
    }

    await event.save();
    res.status(201).json(toPublic(event));
  })
);

/* ---------- POST /api/events/:id/verify – check passcode before edit form ---------- */
router.post("/:id/verify", verifyPasscode, (req, res) => {
  res.json({ ok: true });
});

/* ---------- PUT /api/events/:id – update (passcode required) ---------- */
router.put(
  "/:id",
  verifyPasscode,
  handle(async (req, res) => {
    const updates = pickEventFields(req.body);

    // Don't let the organizer shrink capacity below the people already signed up
    if (updates.capacity !== undefined) {
      const rsvpCount = await Rsvp.countDocuments({ event: req.event._id });
      if (Number(updates.capacity) < rsvpCount) {
        return sendValidationError(res, {
          capacity: `Capacity can't be lower than the ${rsvpCount} current RSVPs.`,
        });
      }
    }

    req.event.set(updates);
    await req.event.save();
    res.json(toPublic(req.event));
  })
);

/* ---------- DELETE /api/events/:id – delete event and its RSVPs ---------- */
router.delete(
  "/:id",
  verifyPasscode,
  handle(async (req, res) => {
    await Rsvp.deleteMany({ event: req.event._id });
    await req.event.deleteOne();
    res.status(204).end();
  })
);

/* ---------- POST /api/events/:id/rsvp – RSVP (capacity + duplicate checks) ---------- */
router.post(
  "/:id/rsvp",
  handle(async (req, res) => {
    const event = await Event.findById(req.params.id);
    if (!event) {
      return res.status(404).json({ error: "Event not found." });
    }

    // No RSVPs once the event has started.
    if (event.startTime <= new Date()) {
      return res.status(409).json({ error: CLOSED_MESSAGE });
    }

    // Quick check so a full event doesn't write anything.
    const before = await Rsvp.countDocuments({ event: event._id });
    if (before >= event.capacity) {
      return res.status(409).json({ error: FULL_MESSAGE });
    }

    // Duplicates are caught by the unique (event, email) index → 409 in handle()
    const rsvp = await Rsvp.create({
      event: event._id,
      name: req.body.name,
      email: req.body.email,
    });

    // Count again after saving: two people can both pass the check above
    // for the last spot. If we went over, undo our own RSVP.
    const rsvpCount = await Rsvp.countDocuments({ event: event._id });
    if (rsvpCount > event.capacity) {
      await Rsvp.deleteOne({ _id: rsvp._id });
      return res.status(409).json({ error: FULL_MESSAGE });
    }

    // Names and emails are not sent back.
    res.status(201).json({ rsvpCount });
  })
);

module.exports = router;