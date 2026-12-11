"use strict";

const bcrypt = require("bcrypt");
const Event = require("../models/Event");

/**
 * Guards routes that only an event's organizer may use (verify / PUT / DELETE).
 * Expects a valid :id (validated by router.param) and an x-event-passcode header.
 *
 *   404 – no such event
 *   401 – passcode header missing
 *   403 – passcode wrong
 *
 * On success the event (including passcodeHash) is available as req.event.
 */
async function verifyPasscode(req, res, next) {
  try {
    const event = await Event.findById(req.params.id).select("+passcodeHash");
    if (!event) {
      return res.status(404).json({ error: "Event not found." });
    }

    const passcode = req.get("x-event-passcode");
    if (!passcode) {
      return res.status(401).json({ error: "Passcode required." });
    }

    const isMatch = await bcrypt.compare(passcode, event.passcodeHash);
    if (!isMatch) {
      return res.status(403).json({ error: "Incorrect passcode." });
    }

    req.event = event;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = verifyPasscode;
