/**
 * Create / Edit Event page.
 *   create.html        → create mode (POST /api/events)
 *   create.html?id=XYZ → edit mode   (GET, then PUT /api/events/XYZ)
 */

import { ApiError, createEvent, getEvent, updateEvent } from "./api.js";
import { attachValidation, textCheck } from "./validation.js";

const form = document.querySelector("#event-form");
const formError = document.querySelector("#form-error");
const submitButton = document.querySelector("#submit-button");
const startTimeInput = document.querySelector("#startTime");
const capacityHint = document.querySelector("#capacity-hint");

const eventId = new URLSearchParams(window.location.search).get("id");
const isEdit = eventId !== null;
const submitLabel = isEdit ? "Save Changes" : submitButton.textContent;

const CATEGORIES = ["academic", "social", "tech", "sports", "arts", "other"];
const MIN_PASSCODE_LENGTH = 4;
const MAX_PASSCODE_BYTES = 72; // bcrypt ignores anything past 72 bytes

// Filled in edit mode from the loaded event
let loadedStartValue = "";
let rsvpCount = 0;

/* ---------- helpers ---------- */

/** Date → "YYYY-MM-DDTHH:mm" in local time, as <input type="datetime-local"> expects. */
function toLocalInputValue(date) {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function setBusy(isBusy, label = "Saving…") {
  submitButton.disabled = isBusy;
  submitButton.textContent = isBusy ? label : submitLabel;
  form.setAttribute("aria-busy", String(isBusy));
}

/* ---------- validation rules (mirror the API's rules) ---------- */

const validation = attachValidation(
  form,
  {
    title: textCheck({ missing: "Enter a title for your event.", label: "Title", max: 100 }),

    category(value) {
      if (value === "") return "Choose a category.";
      if (!CATEGORIES.includes(value)) return "Choose a category from the list.";
      return "";
    },

    startTime(value, input) {
      if (input.validity.badInput) return "Enter a complete date and time.";
      if (value === "") return "Choose the date and time your event starts.";
      const start = new Date(value);
      if (Number.isNaN(start.getTime())) return "Enter a valid date and time.";
      // An existing event can keep its original time; any new time must be upcoming.
      const unchanged = isEdit && value === loadedStartValue;
      if (!unchanged && start <= new Date()) return "Choose a date and time in the future.";
      return "";
    },

    location: textCheck({ missing: "Enter where the event is happening.", label: "Location", max: 200 }),

    capacity(value, input) {
      if (input.validity.badInput) return "Capacity must be a number, like 30.";
      if (value.trim() === "") return "Enter the most people who can attend.";
      const capacity = Number(value);
      if (!Number.isInteger(capacity)) return "Capacity must be a whole number.";
      if (capacity < 1) return "Capacity must be at least 1.";
      if (capacity < rsvpCount) {
        return `${rsvpCount} ${rsvpCount === 1 ? "person has" : "people have"} already RSVP'd, so capacity can't be lower than ${rsvpCount}.`;
      }
      return "";
    },

    organizerName: textCheck({ missing: "Enter your name or group.", label: "Organizer", max: 100 }),

    passcode(value) {
      if (isEdit) return value === "" ? "Enter the event passcode to save your changes." : "";
      if (value === "") return "Set a passcode for this event.";
      if (value.length < MIN_PASSCODE_LENGTH) {
        return `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters.`;
      }
      if (new TextEncoder().encode(value).length > MAX_PASSCODE_BYTES) {
        return `Passcode is too long. Use ${MAX_PASSCODE_BYTES} characters or fewer.`;
      }
      return "";
    },

    description: textCheck({ missing: "Tell people what to expect.", label: "Description", max: 2000 }),
  },
  { summary: formError }
);

function showApiError(error) {
  if (!(error instanceof ApiError)) {
    console.error(error);
    validation.showSummary("Something went wrong. Please try again.");
    return;
  }

  if (error.status === 401 || error.status === 403) {
    validation.setFieldError("passcode", error.message); // missing / incorrect passcode
    form.elements.passcode.focus();
    form.elements.passcode.select();
    return;
  }

  const shown = validation.showServerErrors(error.details);
  validation.showSummary(error.message); // e.g. "Please fix the highlighted fields."
  if (shown === 0) formError.focus();
}

/* ---------- form data ---------- */

function readForm() {
  const { passcode, ...fields } = Object.fromEntries(new FormData(form));
  return {
    passcode,
    fields: {
      title: fields.title.trim(),
      category: fields.category,
      location: fields.location.trim(),
      organizerName: fields.organizerName.trim(),
      description: fields.description.trim(),
      capacity: Number(fields.capacity),
      // send an absolute instant so the server doesn't guess the user's timezone
      startTime: new Date(fields.startTime).toISOString(),
    },
  };
}

function fillForm(event) {
  for (const name of ["title", "category", "location", "capacity", "organizerName", "description"]) {
    form.elements[name].value = event[name] ?? "";
  }
  loadedStartValue = toLocalInputValue(new Date(event.startTime));
  startTimeInput.value = loadedStartValue;

  // The API rejects a capacity below the RSVP count, so say so up front.
  rsvpCount = event.rsvpCount ?? 0;
  form.elements.capacity.min = Math.max(1, rsvpCount);
  if (rsvpCount > 0) {
    capacityHint.textContent = `${rsvpCount} ${rsvpCount === 1 ? "person has" : "people have"} RSVP'd, so capacity can't go below ${rsvpCount}.`;
  }
}

/* ---------- mode setup ---------- */

async function setUpEditMode() {
  document.title = "Edit Event | Campus Events";
  document.querySelector("#form-title").textContent = "Edit Event";
  document.querySelector("#form-subtitle").textContent =
    "Update the details below, then enter the event passcode to save.";
  document.querySelector('label[for="passcode"]').textContent = "Event Passcode";
  document.querySelector("#passcode-hint").textContent =
    "The passcode you set when you created this event.";
  form.elements.passcode.placeholder = "Enter the event passcode";
  form.elements.passcode.autocomplete = "current-password";
  form.elements.passcode.removeAttribute("minlength");

  // The details dialog verified the passcode already; use it once, then forget it.
  try {
    const verifiedPasscode = sessionStorage.getItem(`passcode:${eventId}`);
    if (verifiedPasscode) {
      form.elements.passcode.value = verifiedPasscode;
      sessionStorage.removeItem(`passcode:${eventId}`);
    }
  } catch {
    // storage unavailable: the user can type the passcode instead
  }

  setBusy(true, "Loading…");
  try {
    const data = await getEvent(eventId);
    fillForm(data.event ?? data); // works whether the API wraps the event or not
    setBusy(false);
  } catch (error) {
    showApiError(error);
    submitButton.textContent = submitLabel; // stays disabled: there's nothing to save
  }
}

if (isEdit) {
  setUpEditMode();
} else {
  startTimeInput.min = toLocalInputValue(new Date()); // the date picker greys out past days
}

/* ---------- submit ---------- */

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!validation.validate()) return;

  setBusy(true);
  try {
    const { passcode, fields } = readForm();
    if (isEdit) {
      await updateEvent(eventId, fields, passcode);
    } else {
      await createEvent({ ...fields, passcode });
    }
    window.location.assign("index.html");
  } catch (error) {
    setBusy(false);
    showApiError(error);
  }
});
