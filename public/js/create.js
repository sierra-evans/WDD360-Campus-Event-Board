"use strict";

/**
 * Create Event page – minimal behavior for the static layout.
 * The real submit (POST /api/events) gets wired up in a later task.
 */

const form = document.querySelector("#event-form");
const startTimeInput = document.querySelector("#startTime");

/** Format a Date as the local "YYYY-MM-DDTHH:mm" string a datetime-local input expects. */
function toLocalInputValue(date) {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

// Don't allow picking a start time in the past.
if (startTimeInput) {
  startTimeInput.min = toLocalInputValue(new Date());
}

form?.addEventListener("submit", (event) => {
  event.preventDefault(); // static layout only – no backend yet
  // TODO: build payload from FormData and POST to /api/events
});
