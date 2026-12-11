const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const Event = require('../models/Event');
const RSVP = require('../models/RSVP');

const router = express.Router();

const SALT_ROUNDS = 10;
const CATEGORIES = Event.schema.path('category').enumValues;
const DUPLICATE_RSVP = 'This email has already RSVPed to this event';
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

// Finds an event and checks its passcode, failing in the contract's order: 404, then 401, then 403.
async function findEventWithPasscode(id, passcode) {
    const event = mongoose.isObjectIdOrHexString(id)
        ? await Event.findById(id).select('+passcodeHash')
        : null;
    if (!event) {
        throw httpError(404, 'Event not found');
    }
    if (typeof passcode !== 'string' || passcode === '') {
        throw httpError(401, 'Passcode is required');
    }
    if (!(await bcrypt.compare(passcode, event.passcodeHash))) {
        throw httpError(403, 'Incorrect passcode');
    }
    return event;
}

function capacityTooLowError(rsvpCount) {
    return httpError(409, `Capacity cannot be lower than the current RSVP count (${rsvpCount})`);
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

// PUT /api/events/:id
router.put('/:id', async (req, res) => {
    const body = req.body ?? {};
    const event = await findEventWithPasscode(req.params.id, body.passcode);
    const fields = readEventFields(body);

    if (fields.capacity < event.rsvpCount) {
        throw capacityTooLowError(event.rsvpCount);
    }

    // Repeating the capacity check in the query stops an RSVP that lands
    // between the check above and this update from overfilling the event.
    const updatedEvent = await Event.findOneAndUpdate(
        {
            _id: event._id,
            $or: [
                { rsvpCount: { $lte: fields.capacity } },
                { rsvpCount: { $exists: false } }
            ]
        },
        { $set: fields },
        { returnDocument: 'after' }
    );

    if (!updatedEvent) {
        const current = await Event.findById(event._id);
        if (!current) {
            throw httpError(404, 'Event not found');
        }
        throw capacityTooLowError(current.rsvpCount);
    }

    res.json({ event: toEventJson(updatedEvent) });
});

// DELETE /api/events/:id
router.delete('/:id', async (req, res) => {
    const event = await findEventWithPasscode(req.params.id, req.body?.passcode);

    // Delete the event first: if removing the RSVPs then fails, they are
    // orphans nobody can see, rather than RSVPs pointing at a live event.
    await Event.deleteOne({ _id: event._id });
    await RSVP.deleteMany({ event: event._id });

    res.status(204).end();
});

// POST /api/events/:id/verify
router.post('/:id/verify', async (req, res) => {
    await findEventWithPasscode(req.params.id, req.body?.passcode);
    res.json({ verified: true });
});

// POST /api/events/:id/rsvp
router.post('/:id/rsvp', async (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};

    // Check that the event ID is valid.
    if (!mongoose.isObjectIdOrHexString(id)) {
        throw httpError(404, 'Event not found');
    }

    // Find the event.
    const event = await Event.findById(id);

    if (!event) {
        throw httpError(404, 'Event not found');
    }

    // Validate the student's name and email.
    const name = readText(body, 'name', 'Name', 100);
    const email = readText(body, 'email', 'Email', 254).toLowerCase();

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(email)) {
        throw httpError(400, 'Please provide a valid email address');
    }

    // Check whether this email has already registered.
    const existingRSVP = await RSVP.findOne({ event: id, email });

    if (existingRSVP) {
        throw httpError(409, DUPLICATE_RSVP);
    }

    // Reserve a spot only if the event still has available capacity.
    const updatedEvent = await Event.findOneAndUpdate(
        {
            _id: id,
            // Compare with the stored capacity, which an edit may have changed since the read above.
            $expr: { $lt: [{ $ifNull: ['$rsvpCount', 0] }, '$capacity'] }
        },
        {
            $inc: { rsvpCount: 1 }
        },
        {
            returnDocument: 'after'
        }
    );

    if (!updatedEvent) {
        throw httpError(409, 'This event is full');
    }

    try {
        // Create the RSVP.
        await RSVP.create({
            event: id,
            name,
            email
        });

        // Names and emails are never returned (docs/api-contract.md).
        res.status(201).json({ event: toEventJson(updatedEvent) });
    } catch (error) {
        // Undo the reserved spot if creating the RSVP fails.
        await Event.updateOne(
            { _id: id },
            { $inc: { rsvpCount: -1 } }
        );

        // Handle duplicate registrations, including simultaneous requests.
        if (error.code === 11000) {
            throw httpError(409, DUPLICATE_RSVP);
        }

        throw error;
    }
});

module.exports = router;
