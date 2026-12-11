"use strict";

const express = require("express");
const mongoose = require("mongoose");

const Event = require("../models/Event");
const Rsvp = require("../models/Rsvp");

const router = express.Router();

const CATEGORIES = Event.schema.path("category").enumValues;

/** Escape user text so it's matched literally inside a RegExp. */
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

router.param("id", (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid event id." });
  }
  next();
});

/* ---------- GET /api/events?search=&category= ---------- */
router.get("/", async (req, res, next) => {
  try {
    const { search, category } = req.query;
    const filter = {};

    if (category !== undefined && category !== "") {
      if (!CATEGORIES.includes(category)) {
        return res.status(400).json({ error: "Invalid category." });
      }
      filter.category = category;
    }

    if (typeof search === "string" && search.trim() !== "") {
      const pattern = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [
        { title: pattern },
        { description: pattern },
        { location: pattern },
        { organizerName: pattern },
      ];
    }

    // passcodeHash is select:false, so it never leaves the database here
    const events = await Event.find(filter).sort({ startTime: 1 }).lean();

    // One query for every event's RSVP count (instead of one query per event)
    const counts = await Rsvp.aggregate([
      { $match: { event: { $in: events.map((e) => e._id) } } },
      { $group: { _id: "$event", count: { $sum: 1 } } },
    ]);
    const countById = new Map(counts.map((c) => [String(c._id), c.count]));

    res.json(
      events.map((e) => ({ ...e, rsvpCount: countById.get(String(e._id)) ?? 0 }))
    );
  } catch (err) {
    next(err);
  }
});

/* ---------- GET /api/events/:id ---------- */
router.get("/:id", async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id).lean();
    if (!event) {
      return res.status(404).json({ error: "Event not found." });
    }
    const rsvpCount = await Rsvp.countDocuments({ event: event._id });
    res.json({ ...event, rsvpCount });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
