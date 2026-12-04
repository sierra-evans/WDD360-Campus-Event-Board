const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const Event = require('../models/Event');

const router = express.Router();

const SALT_ROUNDS = 10;
const CATEGORIES = Event.schema.path('category').enumValues;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;

function httpError(status, message) {
    const err = new Error(message);
    err.status = status;
    return err;
}

// The Event object from docs/api-contract.md. Never includes the passcode hash.
function toEventJson(event) {
    return {
        id: event.id,
        title: event.title,
        description: event.description,
        category: event.category,
        location: event.location,
        startTime: event.startTime,
        capacity: event.capacity,
        organizerName: event.organizerName,
        rsvpCount: event.rsvpCount
    };
}

function readText(body, field, label, max) {
    const value = body[field];
    if (typeof value !== 'string' || !value.trim()) {
        throw httpError(400, `${label} is required`);
    }
    const trimmed = value.trim();
    if (trimmed.length > max) {
        throw httpError(400, `${label} must be at most ${max} characters`);
    }
    return trimmed;
}

function readStartTime(value) {
    const date = new Date(typeof value === 'string' && ISO_UTC.test(value) ? value : NaN);
    // Comparing the day catches dates like Feb 30, which JavaScript rolls over to March.
    if (isNaN(date) || date.toISOString().slice(0, 10) !== value.slice(0, 10)) {
        throw httpError(400, 'Start time must be a valid ISO 8601 UTC date');
    }
    if (date <= new Date()) {
        throw httpError(400, 'Start time must be in the future');
    }
    return date;
}

// Returns only the known event fields, or throws a 400.
function readEventFields(body) {
    const fields = {
        title: readText(body, 'title', 'Title', 100),
        description: readText(body, 'description', 'Description', 2000),
        category: body.category,
        location: readText(body, 'location', 'Location', 200),
        startTime: readStartTime(body.startTime),
        capacity: body.capacity,
        organizerName: readText(body, 'organizerName', 'Organizer name', 100)
    };
    if (!CATEGORIES.includes(fields.category)) {
        throw httpError(400, `Category must be one of: ${CATEGORIES.join(', ')}`);
    }
    if (!Number.isSafeInteger(fields.capacity) || fields.capacity < 1) {
        throw httpError(400, 'Capacity must be a whole number of at least 1');
    }
    return fields;
}

function readNewPasscode(value) {
    if (typeof value !== 'string' || value.length < 4) {
        throw httpError(400, 'Passcode must be at least 4 characters');
    }
    if (Buffer.byteLength(value) > 72) {
        throw httpError(400, 'Passcode must be at most 72 bytes');
    }
    return value;
}

// GET /api/events
router.get('/', async (req, res) => {
    const { search, category } = req.query;

    // Start with upcoming events only.
    const filter = {
        startTime: { $gte: new Date() }
    };

    // Filter by category if one was provided.
    if (category) {
        if (!CATEGORIES.includes(category)) {
            throw httpError(400, `Category must be one of: ${CATEGORIES.join(', ')}`);
        }

        filter.category = category;
    }

    // Search titles, descriptions, and locations.
    if (search && search.trim()) {
        const searchTerm = search.trim();

        // Escape special regex characters so the search is treated as plain text.
        const escapedSearch = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        filter.$or = [
            { title: { $regex: escapedSearch, $options: 'i' } },
            { description: { $regex: escapedSearch, $options: 'i' } },
            { location: { $regex: escapedSearch, $options: 'i' } }
        ];
    }

    const events = await Event.find(filter).sort({ startTime: 1, _id: 1 });

    res.json({ events: events.map(toEventJson) });
});

// GET /api/events/:id
router.get('/:id', async (req, res) => {
    const { id } = req.params;
    const event = mongoose.isObjectIdOrHexString(id) ? await Event.findById(id) : null;
    if (!event) {
        throw httpError(404, 'Event not found');
    }
    res.json({ event: toEventJson(event) });
});

// POST /api/events
router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const fields = readEventFields(body);
    const passcode = readNewPasscode(body.passcode);
    const passcodeHash = await bcrypt.hash(passcode, SALT_ROUNDS);
    const event = await Event.create({ ...fields, passcodeHash });
    res.status(201).json({ event: toEventJson(event) });
});

module.exports = router;
