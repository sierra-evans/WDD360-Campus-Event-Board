# API Contract

**Status: Agreed.** 
- [x] Sierra Evans
- [x] Hunter Evans
- [x] Joseph Calvin

## Endpoints

| Method | Path | Passcode required | Purpose |
| --- | --- | --- | --- |
| GET | `/api/events` | No | List upcoming events |
| GET | `/api/events/:id` | No | Get one event |
| POST | `/api/events` | Sets it | Create an event |
| PUT | `/api/events/:id` | Yes | Replace an event's details |
| DELETE | `/api/events/:id` | Yes | Delete an event and its RSVPs |
| POST | `/api/events/:id/verify` | Yes | Check a passcode |
| POST | `/api/events/:id/rsvp` | No | RSVP to an event |

## Conventions

- Requests with a body, including `DELETE`, send JSON with `Content-Type: application/json`. Responses are JSON, except `204`, which has no body.
- IDs are MongoDB ObjectIds sent as strings in a field named `id`. `_id` and `__v` are never returned.
- Dates are ISO 8601 strings in UTC, such as `2027-01-15T18:00:00.000Z`. The frontend converts to local time.
- Unknown fields in a request body are ignored. Clients cannot set `id` or `rsvpCount`.

## Passcodes

There are no user accounts. Whoever creates an event chooses its passcode, and anyone who knows the passcode can edit or delete that event.

- The passcode is always sent in the JSON body as `passcode`. It is not trimmed and is case-sensitive.
- The server stores only a bcrypt hash. Neither the passcode nor the hash is ever returned.
- A passcode cannot be changed after the event is created.
- The server does not remember a successful check. Every `PUT` and `DELETE` must include the passcode, even after `verify`.
- On `PUT`, `DELETE` and `verify`, a passcode that is missing, empty or not a string returns `401`. A wrong passcode returns `403`.

## Errors

Every API error has the same body, matching `middleware/errorHandler.js`:

```json
{ "error": "Title is required" }
```

| Status | When |
| --- | --- |
| 400 | Malformed JSON, or a field is missing or invalid |
| 401 | Passcode not provided |
| 403 | Wrong passcode |
| 404 | Event does not exist, including a badly formed event ID |
| 409 | Event is full, duplicate RSVP, or capacity set below the RSVP count |
| 500 | Unexpected server error |

Malformed JSON is rejected first. After that, if several errors apply, the server returns the first in this order: 404, 401, 403, 400, 409.

Any endpoint can return 500, so it is not repeated below.

## Event object

Wherever a response below says `Event`, it means this object:

```json
{
  "id": "665f1d9a8a4b3d0012a1b2c4",
  "title": "Board Game Night",
  "description": "Bring a game or play one of ours.",
  "category": "social",
  "location": "Student Center, Room 204",
  "startTime": "2027-01-15T18:00:00.000Z",
  "capacity": 30,
  "organizerName": "Game Club",
  "rsvpCount": 12
}
```

## GET /api/events

Returns events whose `startTime` is now or later, soonest first.

Query parameters (all optional):

| Param | Description |
| --- | --- |
| `search` | Keyword to match against events (case-insensitive) |
| `category` | Only return events in this category. An unknown category returns 400. |

**200**: returns `{ "events": Event[] }`. With no upcoming events:

```json
{ "events": [] }
```

## GET /api/events/:id

Works for past events too.

**200**: returns `{ "event": Event }`:

```json
{
  "event": {
    "id": "665f1d9a8a4b3d0012a1b2c4",
    "title": "Board Game Night",
    "description": "Bring a game or play one of ours.",
    "category": "social",
    "location": "Student Center, Room 204",
    "startTime": "2027-01-15T18:00:00.000Z",
    "capacity": 30,
    "organizerName": "Game Club",
    "rsvpCount": 12
  }
}
```

**Errors:** 404

## POST /api/events

| Field | Type | Rules |
| --- | --- | --- |
| `title` | string | Required, trimmed, 1-100 characters |
| `description` | string | Required, trimmed, 1-2000 characters |
| `category` | string | Required, one of `academic`, `social`, `tech`, `sports`, `arts`, `other` |
| `location` | string | Required, trimmed, 1-200 characters |
| `startTime` | string | Required, ISO 8601 UTC date, must be in the future |
| `capacity` | number | Required, whole number, at least 1 |
| `organizerName` | string | Required, trimmed, 1-100 characters |
| `passcode` | string | Required, at least 4 characters, at most 72 bytes (bcrypt's limit) |

```json
{
  "title": "Board Game Night",
  "description": "Bring a game or play one of ours.",
  "category": "social",
  "location": "Student Center, Room 204",
  "startTime": "2027-01-15T18:00:00.000Z",
  "capacity": 30,
  "organizerName": "Game Club",
  "passcode": "example-passcode"
}
```

**201**: returns `{ "event": Event }` with `rsvpCount` set to `0`.

**Errors:** 400. A missing passcode is 400 here, because there is no existing passcode to check.

## PUT /api/events/:id

Same body as `POST /api/events`, and all eight fields are required. `passcode` is checked against the existing one. The other fields follow the same rules and replace the event's details. RSVPs are kept.

`capacity` cannot be lower than the current `rsvpCount`.

**200**: returns `{ "event": Event }`.

**Errors:** 400, 401, 403, 404, 409

## DELETE /api/events/:id

Deletes the event and all of its RSVPs.

```json
{ "passcode": "example-passcode" }
```

**204**: deleted.

**Errors:** 400, 401, 403, 404

## POST /api/events/:id/verify

Checks a passcode without changing anything, for example before showing the edit form.

```json
{ "passcode": "example-passcode" }
```

**200**: the passcode is correct.

```json
{ "verified": true }
```

**Errors:** 400, 401, 403, 404

## POST /api/events/:id/rsvp

| Field | Type | Rules |
| --- | --- | --- |
| `name` | string | Required, trimmed, 1-100 characters |
| `email` | string | Required, valid email, trimmed and lowercased |

```json
{
  "name": "Alex Student",
  "email": "alex@example.edu"
}
```

Each email can RSVP once per event. Names and emails are never returned by the API.

**201**: returns `{ "event": Event }` with the updated `rsvpCount`.

**Errors:** 400, 404, and 409 with one of these messages. If both apply, the duplicate message is returned.

```json
{ "error": "This email has already RSVPed to this event" }
```

```json
{ "error": "This event is full" }
```
