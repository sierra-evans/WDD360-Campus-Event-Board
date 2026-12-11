# Campus Event Board

A campus event board where students can browse upcoming events, search and filter them, and RSVP. Organizers can create events and edit or delete them later with a passcode. There are no user accounts.

Built as a group project for WDD360.

## Team

- Joseph Calvin
- Hunter Evans
- Sierra Evans

## Features

- Browse, search and filter events by category
- Event details with a live "spots left" count
- RSVP with a name and email, with clear success and error messages
- Capacity limits: full events stop accepting RSVPs, and duplicate emails are rejected
- Create, edit and delete events, protected by an organizer passcode

## Tech Stack

- **Backend:** Node.js, Express, MongoDB with Mongoose
- **Passcodes:** bcrypt
- **Frontend:** plain HTML, CSS and JavaScript (ES modules), served from `public/`

## Setup

You need [Node.js](https://nodejs.org/) and a MongoDB database (a local install or a free MongoDB Atlas cluster).

1. Clone the repo and install dependencies:
   ```bash
   git clone [REPO URL]
   cd [REPO FOLDER]
   npm install
   ```
2. Create a `.env` file in the project root:
   ```
   MONGODB_URI=mongodb://localhost:27017/campus-events
   PORT=3000
   ```
   `PORT` is optional and defaults to 3000.
3. Start the server:
   ```bash
   npm start
   ```
   If that script doesn't exist, check `package.json` for the right command, or run `node server.js`.
4. Open http://localhost:3000.

## Project structure

```
server.js                 Starts Express, connects to MongoDB, mounts the API
routes/                   API routes (event reads, event writes)
models/                   Mongoose models: Event and Rsvp
middleware/               errorHandler and verifyPasscode
public/                   Front end
  index.html, create.html Pages
  js/                     api.js, browse.js, details.js, create.js, format.js, validation.js
  css/                    Styles
```

## API

All routes are under `/api/events` and use JSON.

| Method | Path | Passcode | Description |
|---|---|---|---|
| GET | `/api/events` | No | List events. Optional query: `search`, `category`. |
| GET | `/api/events/:id` | No | Get one event. |
| POST | `/api/events` | Sets it | Create an event. |
| POST | `/api/events/:id/verify` | Yes | Check a passcode. |
| PUT | `/api/events/:id` | Yes | Edit an event. |
| DELETE | `/api/events/:id` | Yes | Delete an event and its RSVPs. |
| POST | `/api/events/:id/rsvp` | No | RSVP to an event. |

Request and response formats, field rules, status codes and error messages are defined in the API contract: **[docs/api-contract.md](docs/api-contract.md)**.

## How RSVP capacity works

Each RSVP is stored as its own record with a unique `(event, email)` pair, so the same email can't RSVP twice. To stop two people from taking the last spot at the same moment, the server saves the RSVP, counts again, and removes its own RSVP if that put the event over capacity. The front end also disables the RSVP button while a request is in progress, and re-reads the event from the server after a 409 so the spots-left count is accurate.

## Known issues and tradeoffs

### Organizer passcode instead of accounts

We chose a per-event passcode instead of user accounts to keep the project small. This has tradeoffs:

- **No recovery.** Passcodes are stored only as bcrypt hashes. If an organizer forgets theirs, nobody can edit or delete the event.
- **Shared secret.** Anyone who knows the passcode can edit or delete the event. There is no record of who made a change.
- **Weak passcodes are allowed.** The only rule is at least 4 characters, so organizers can pick easy-to-guess passcodes.
- **Passcode handling in the browser.** After the passcode is verified, the front end keeps it in `sessionStorage` so the edit page can use it. It stays in that tab only and is never put in the URL, but it is stored as plain text while the tab is open.
- **Long passcodes.** bcrypt only uses the first 72 bytes, so anything past that is ignored.
- **Sent on every request.** The server doesn't remember a successful check, so the passcode is sent with every edit and delete. The app should only be run over HTTPS when deployed.
- **No passcode changes.** A passcode can't be changed after the event is created.

### RSVPs

- **Emails aren't verified.** Anyone can RSVP with any email address, including someone else's.
- **No cancel.** There is no way to cancel an RSVP. An organizer can only delete the whole event.
- **Rare double rejection.** If two people take the last spot at exactly the same moment, both may be told the event is full. Trying again works.

### Events

- **Capacity edits aren't fully atomic.** The server checks the new capacity against the RSVP count and then saves, so an RSVP landing in between could leave an event slightly over its new capacity.
- **Past events in the list.** The API contract says the list only returns upcoming events, but the current list route returns every event. RSVPs for events that have started are rejected.
- **No pagination.** The list returns every matching event.

## Possible future work

- Cancel RSVP
- Email confirmation
- Hide past events from the list
- Real organizer accounts in place of passcodes