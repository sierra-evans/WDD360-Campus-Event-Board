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
    card.querySelector(".event-card").classList.add("event-card--full");
    attendance.classList.add("attendance--full");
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

  // Works whether the API returns `_id` (MongoDB) or `id`
  detailsButton.dataset.eventId = event._id ?? event.id;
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