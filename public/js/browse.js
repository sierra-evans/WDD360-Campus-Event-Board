/**
 * Browse page: loads events from the API, renders cards, re-queries when the
 * user searches or filters, and opens the details dialog from a card.
 */

import { ApiError, listEvents } from "./api.js";
import { initEventDialog } from "./details.js";
import { formatCategory, formatStart } from "./format.js";

const grid = document.querySelector("#event-grid");
const statusEl = document.querySelector("#status");
const filtersForm = document.querySelector("#filters");
const searchInput = document.querySelector("#search");
const categorySelect = document.querySelector("#category");
const cardTemplate = document.querySelector("#event-card-template");

const SEARCH_DELAY_MS = 300;

let latestRequest = 0; // lets us ignore out-of-date responses
let searchTimer;

/* ---------- rendering ---------- */

function buildCard(event) {
  const card = cardTemplate.content.firstElementChild.cloneNode(true);
  const isFull = event.rsvpCount >= event.capacity;
  const startTime = new Date(event.startTime);

  // textContent (never innerHTML): event text comes from users
  card.querySelector("[data-category]").textContent = formatCategory(event.category);
  card.querySelector("[data-title]").textContent = event.title;
  card.querySelector("[data-location]").textContent = event.location;

  const timeEl = card.querySelector("[data-time]");
  timeEl.dateTime = startTime.toISOString();
  timeEl.textContent = formatStart(startTime);

  const attendance = card.querySelector("[data-attendance]");
  const attendanceText = card.querySelector("[data-attendance-text]");
  const progress = card.querySelector("[data-progress]");
  const detailsButton = card.querySelector("[data-details]");

  progress.max = event.capacity;
  progress.value = Math.min(event.rsvpCount, event.capacity);

  if (isFull) {
    card.querySelector("[data-full-tag]").hidden = false;
    attendance.classList.add("event-card__attendance--full");
    attendanceText.textContent = "No spots left";
    progress.classList.add("progress--full");
    progress.setAttribute("aria-label", "Event is full");
    detailsButton.classList.replace("btn--primary", "btn--outline");
    detailsButton.textContent = "View";
  } else {
    const going = document.createElement("strong");
    going.textContent = `${event.rsvpCount}/${event.capacity}`;
    attendanceText.replaceChildren(going, " going");
    progress.setAttribute("aria-label", `${event.rsvpCount} of ${event.capacity} spots taken`);
  }

  detailsButton.dataset.eventId = event._id;
  return card;
}

function setStatus(message) {
  statusEl.textContent = message;
  statusEl.hidden = message === "";
}

/* ---------- loading ---------- */

async function loadEvents({ showLoading = true } = {}) {
  const requestId = ++latestRequest;
  if (showLoading) setStatus("Loading events…");

  try {
    const data = await listEvents({
      search: searchInput.value.trim(),
      category: categorySelect.value,
    });
    if (requestId !== latestRequest) return; // a newer search is already running

    const events = Array.isArray(data) ? data : (data.events ?? []);
    grid.replaceChildren(...events.map(buildCard));
    setStatus(events.length === 0 ? "No events found. Try a different search or category." : "");
  } catch (error) {
    if (requestId !== latestRequest) return;
    grid.replaceChildren();
    setStatus(error instanceof ApiError ? error.message : "Couldn't load events. Please try again.");
    if (!(error instanceof ApiError)) console.error(error);
  }
}

/* ---------- details dialog ---------- */

// After an RSVP or delete, refresh the cards quietly (no "Loading…" flash behind the dialog)
const eventDialog = initEventDialog({ onChange: () => loadEvents({ showLoading: false }) });

grid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-details]");
  if (button) eventDialog.open(button.dataset.eventId);
});

/* ---------- search & filter ---------- */

searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadEvents(), SEARCH_DELAY_MS); // wait until typing pauses
});

categorySelect.addEventListener("change", () => loadEvents());

filtersForm.addEventListener("submit", (event) => {
  event.preventDefault();
  clearTimeout(searchTimer);
  loadEvents();
});

loadEvents();
"use strict";

/*
 * Browse page: renders events from the API, shows details and RSVPs in a
 * modal, and asks for the passcode before an event is edited or deleted.
 * Uses helpers from js/api.js.
 */

// Page elements
const eventGrid = document.querySelector("#event-grid");
const eventStatus = document.querySelector("#event-status");
const pageMessage = document.querySelector("#page-message");
const searchInput = document.querySelector("#search");
const categorySelect = document.querySelector("#category");

// Event details modal
const eventModal = document.querySelector("#event-modal");
const modalClose = document.querySelector("#modal-close");
const modalTags = document.querySelector("#modal-tags");
const modalTitle = document.querySelector("#modal-title");
const modalDescription = document.querySelector("#modal-description");
const modalDate = document.querySelector("#modal-date");
const modalLocation = document.querySelector("#modal-location");
const modalOrganizer = document.querySelector("#modal-organizer");
const modalAttendance = document.querySelector("#modal-attendance");

// RSVP form (inside the details modal)
const rsvpForm = document.querySelector("#rsvp-form");
const rsvpSubmit = document.querySelector("#rsvp-submit");
const rsvpFull = document.querySelector("#rsvp-full");
const rsvpStatus = document.querySelector("#rsvp-status");

// Edit / Delete buttons and the passcode prompt
const editButton = document.querySelector("#edit-event");
const deleteButton = document.querySelector("#delete-event");
const passcodeModal = document.querySelector("#passcode-modal");
const passcodeForm = document.querySelector("#passcode-form");
const passcodeTitle = document.querySelector("#passcode-title");
const passcodeDescription = document.querySelector("#passcode-description");
const passcodeInput = document.querySelector("#passcode-input");
const passcodeError = document.querySelector("#passcode-error");
const passcodeSubmit = document.querySelector("#passcode-submit");

const SEARCH_DELAY_MS = 250;

let currentEvents = [];
let selectedEvent = null;
let hasRsvped = false; // true once the visitor RSVPs to the open event
let passcodeAction = null; // "edit" or "delete"
let loadController = null;
let searchTimer = null;

/* ---------- DOM helpers ---------- */

function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) {
        element.className = className;
    }
    if (text !== undefined) {
        element.textContent = text;
    }
    return element;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const ICON_PATHS = {
    clock: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 6v6l4 2"],
    pin: ["M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z", "M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"]
};

function createIcon(name) {
    const svg = document.createElementNS(SVG_NS, "svg");
    for (const [attribute, value] of Object.entries({
        width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
        "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"
    })) {
        svg.setAttribute(attribute, value);
    }
    for (const d of ICON_PATHS[name]) {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("d", d);
        svg.append(path);
    }
    return svg;
}

function createTime(isoString) {
    const time = createElement("time", "", formatDateTime(isoString));
    time.dateTime = isoString;
    return time;
}

function isFull(event) {
    return event.rsvpCount >= event.capacity;
}

function createTags(event) {
    const tags = [createElement("span", "tag", categoryLabel(event.category))];
    if (isFull(event)) {
        tags.push(createElement("span", "tag tag--full", "Full"));
    }
    return tags;
}

/** "12/30 going · 18 spots left" plus a progress bar; turns red when full. */
function createAttendance(event) {
    const full = isFull(event);
    const spotsLeft = Math.max(event.capacity - event.rsvpCount, 0);

    const wrapper = createElement("div", full ? "attendance attendance--full" : "attendance");

    const summary = createElement("p");
    summary.append(
        createElement("strong", "", `${event.rsvpCount}/${event.capacity}`),
        " going · ",
        full ? "Full" : `${spotsLeft} ${spotsLeft === 1 ? "spot" : "spots"} left`
    );

    const progress = createElement("progress", full ? "progress progress--full" : "progress");
    progress.max = event.capacity;
    progress.value = Math.min(event.rsvpCount, event.capacity);
    progress.setAttribute("aria-label", `${event.rsvpCount} of ${event.capacity} spots taken`);

    wrapper.append(summary, progress);
    return wrapper;
}

function setMessage(element, text, state = "") {
    element.textContent = text;
    element.dataset.state = state;
}

/* ---------- Event list ---------- */

function createEventCard(event) {
    const full = isFull(event);
    const card = createElement("article", full ? "event-card event-card--full" : "event-card");

    const tags = createElement("div", "tags");
    tags.append(...createTags(event));

    const meta = createElement("ul", "event-card__meta");
    const when = createElement("li");
    when.append(createIcon("clock"), createTime(event.startTime));
    const where = createElement("li");
    where.append(createIcon("pin"), createElement("span", "", event.location));
    meta.append(when, where);

    const button = createElement("button", `btn btn--block ${full ? "btn--outline" : "btn--primary"}`, "View details");
    button.type = "button";
    button.dataset.eventId = event.id;
    button.append(createElement("span", "visually-hidden", ` for ${event.title}`));

    card.append(
        tags,
        createElement("h2", "event-card__title", event.title),
        meta,
        createAttendance(event),
        button
    );

    const item = createElement("li");
    item.append(card);
    return item;
}

function renderEvents(events) {
    currentEvents = events;
    eventGrid.replaceChildren(...events.map(createEventCard));

    const filtered = searchInput.value.trim() || categorySelect.value;
    if (events.length === 0) {
        eventStatus.textContent = filtered ? "No events match your search." : "No upcoming events yet.";
    } else {
        eventStatus.textContent = `${events.length} upcoming ${events.length === 1 ? "event" : "events"}`;
    }
}

async function loadEvents() {
    // Cancel an older request so a slow response can't overwrite a newer one.
    loadController?.abort();
    loadController = new AbortController();

    const params = new URLSearchParams();
    const search = searchInput.value.trim();
    if (search) {
        params.set("search", search);
    }
    if (categorySelect.value) {
        params.set("category", categorySelect.value);
    }

    eventStatus.textContent = "Loading events...";

    try {
        const data = await requestJSON(`/api/events?${params}`, { signal: loadController.signal });
        renderEvents(data.events);
    } catch (error) {
        if (error.name === "AbortError") {
            return;
        }
        currentEvents = [];
        eventGrid.replaceChildren();
        eventStatus.textContent = "Unable to load events. Please try again.";
        console.error(error);
    }
}

/** Swap in a fresh copy of one event, in the grid and in the open modal. */
function updateEvent(updatedEvent) {
    currentEvents = currentEvents.map((event) => (event.id === updatedEvent.id ? updatedEvent : event));
    renderEvents(currentEvents);

    if (selectedEvent?.id === updatedEvent.id) {
        selectedEvent = updatedEvent;
        renderModalAttendance();
    }
}

function showPageMessage(text) {
    pageMessage.textContent = text;
}

/* ---------- Details modal and RSVP ---------- */

function renderModalAttendance() {
    modalTags.replaceChildren(...createTags(selectedEvent));
    modalAttendance.replaceChildren(createAttendance(selectedEvent));

    // Once the visitor has RSVPed, keep their confirmation instead of the "full" notice.
    const full = isFull(selectedEvent);
    rsvpForm.hidden = full || hasRsvped;
    rsvpFull.hidden = !full || hasRsvped;
}

function openEventModal(event) {
    selectedEvent = event;
    hasRsvped = false;

    modalTitle.textContent = event.title;
    modalDescription.textContent = event.description;
    modalDate.replaceChildren(createTime(event.startTime));
    modalLocation.textContent = event.location;
    modalOrganizer.textContent = event.organizerName;

    rsvpForm.reset();
    rsvpSubmit.disabled = false;
    setMessage(rsvpStatus, "");
    renderModalAttendance();

    eventModal.showModal();
}

/** Re-read the open event, e.g. after the server says it is full. */
async function refreshSelectedEvent() {
    try {
        const data = await requestJSON(`/api/events/${encodeURIComponent(selectedEvent.id)}`);
        updateEvent(data.event);
    } catch (error) {
        if (error.status === 404) {
            handleMissingEvent();
        }
    }
}

/** The open event was deleted by someone else. */
function handleMissingEvent() {
    passcodeModal.close();
    eventModal.close();
    showPageMessage("That event no longer exists. It may have been deleted.");
    loadEvents();
}

rsvpForm.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    if (!selectedEvent) {
        return;
    }

    const formData = new FormData(rsvpForm);
    rsvpSubmit.disabled = true;
    setMessage(rsvpStatus, "Submitting your RSVP...");

    try {
        const data = await requestJSON(`/api/events/${encodeURIComponent(selectedEvent.id)}/rsvp`, {
            method: "POST",
            body: { name: formData.get("name"), email: formData.get("email") }
        });

        hasRsvped = true;
        updateEvent(data.event);
        setMessage(rsvpStatus, "You're going! Your spot is saved.", "success");
    } catch (error) {
        setMessage(rsvpStatus, error.message, "error");
        rsvpSubmit.disabled = false;

        if (error.status === 404) {
            handleMissingEvent();
        } else if (error.status === 409) {
            // Either a duplicate or the event filled up: refresh the count either way.
            refreshSelectedEvent();
        }
    }
});

eventGrid.addEventListener("click", (clickEvent) => {
    const button = clickEvent.target.closest("[data-event-id]");
    const event = button && currentEvents.find((item) => item.id === button.dataset.eventId);
    if (event) {
        openEventModal(event);
    }
});

modalClose.addEventListener("click", () => eventModal.close());

/* ---------- Passcode prompt for Edit / Delete ---------- */

function openPasscodeModal(action) {
    passcodeAction = action;
    passcodeForm.reset();
    setPasscodeError("");
    passcodeSubmit.disabled = false;

    if (action === "delete") {
        passcodeTitle.textContent = "Delete event";
        passcodeDescription.textContent =
            `Enter the passcode for "${selectedEvent.title}" to delete it. ` +
            "Its RSVPs are deleted too, and this can't be undone.";
        passcodeSubmit.textContent = "Delete event";
        passcodeSubmit.className = "btn btn--danger";
    } else {
        passcodeTitle.textContent = "Edit event";
        passcodeDescription.textContent = `Enter the passcode for "${selectedEvent.title}" to edit it.`;
        passcodeSubmit.textContent = "Continue";
        passcodeSubmit.className = "btn btn--primary";
    }

    passcodeModal.showModal();
}

function setPasscodeError(text) {
    passcodeError.textContent = text;
    if (text) {
        passcodeInput.setAttribute("aria-invalid", "true");
    } else {
        passcodeInput.removeAttribute("aria-invalid");
    }
}

editButton.addEventListener("click", () => openPasscodeModal("edit"));
deleteButton.addEventListener("click", () => openPasscodeModal("delete"));

passcodeForm.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();

    const event = selectedEvent;
    const eventPath = `/api/events/${encodeURIComponent(event.id)}`;
    // Sent exactly as typed: passcodes are case-sensitive and not trimmed.
    const passcode = passcodeInput.value;

    passcodeSubmit.disabled = true;
    setPasscodeError("");

    try {
        if (passcodeAction === "delete") {
            await requestJSON(eventPath, { method: "DELETE", body: { passcode } });
            passcodeModal.close();
            eventModal.close();
            showPageMessage(`"${event.title}" was deleted.`);
            loadEvents();
        } else {
            await requestJSON(`${eventPath}/verify`, { method: "POST", body: { passcode } });
            sessionStorage.setItem(passcodeStorageKey(event.id), passcode);
            window.location.href = `edit.html?id=${encodeURIComponent(event.id)}`;
        }
    } catch (error) {
        passcodeSubmit.disabled = false;

        if (error.status === 404) {
            handleMissingEvent();
        } else if (error.status === 403) {
            setPasscodeError("That passcode is incorrect.");
            passcodeInput.select();
        } else if (error.status === 401) {
            setPasscodeError("Enter the event's passcode.");
            passcodeInput.focus();
        } else {
            setPasscodeError(error.message);
        }
    }
});

for (const id of ["#passcode-cancel", "#passcode-close"]) {
    document.querySelector(id).addEventListener("click", () => passcodeModal.close());
}

/* ---------- Shared modal behavior ---------- */

// Clicking the backdrop closes a modal. A backdrop click targets the dialog
// itself, but so does a click on the dialog's padding, so check the position too.
for (const dialog of [eventModal, passcodeModal]) {
    dialog.addEventListener("click", (clickEvent) => {
        if (clickEvent.target !== dialog) {
            return;
        }
        const box = dialog.getBoundingClientRect();
        const inside =
            clickEvent.clientX >= box.left && clickEvent.clientX <= box.right &&
            clickEvent.clientY >= box.top && clickEvent.clientY <= box.bottom;
        if (!inside) {
            dialog.close();
        }
    });
}

/* ---------- Filters and first load ---------- */

searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadEvents, SEARCH_DELAY_MS);
});

categorySelect.addEventListener("change", () => {
    clearTimeout(searchTimer);
    loadEvents();
});

// A message left by another page, such as "Event updated" from the Edit page.
const flash = sessionStorage.getItem(FLASH_STORAGE_KEY);
if (flash) {
    sessionStorage.removeItem(FLASH_STORAGE_KEY);
    showPageMessage(flash);
}

loadEvents();
