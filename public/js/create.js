/**
 * Create / Edit Event page.
 *   create.html        → create mode (POST /api/events)
 *   create.html?id=XYZ → edit mode   (GET, then PUT /api/events/XYZ)
 */

import { ApiError, createEvent, getEvent, updateEvent } from "./api.js";

const form = document.querySelector("#event-form");
const formError = document.querySelector("#form-error");
const submitButton = document.querySelector("#submit-button");
const startTimeInput = document.querySelector("#startTime");

const eventId = new URLSearchParams(window.location.search).get("id");
const isEdit = eventId !== null;
const submitLabel = submitButton.textContent;

/* ---------- helpers ---------- */

/** Date → "YYYY-MM-DDTHH:mm" in local time, as <input type="datetime-local"> expects. */
function toLocalInputValue(date) {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function setBusy(isBusy) {
  submitButton.disabled = isBusy;
  submitButton.textContent = isBusy ? "Saving…" : submitLabel;
  form.setAttribute("aria-busy", String(isBusy));
}

function showFormError(message) {
  formError.textContent = message;
  formError.hidden = false;
}

function setFieldError(name, message) {
  const input = form.elements[name];
  const field = input.closest(".field");

  let errorEl = field.querySelector(".field__error");
  if (!errorEl) {
    errorEl = document.createElement("p");
    errorEl.className = "field__error";
    errorEl.id = `${name}-error`;
    field.append(errorEl);
  }
  errorEl.textContent = message;

  const describedBy = new Set((input.getAttribute("aria-describedby") ?? "").split(" "));
  describedBy.delete("");
  describedBy.add(errorEl.id);
  input.setAttribute("aria-describedby", [...describedBy].join(" "));
  input.setAttribute("aria-invalid", "true");
}

function clearErrors() {
  formError.hidden = true;
  formError.textContent = "";

  for (const errorEl of form.querySelectorAll(".field__error")) {
    const input = errorEl.closest(".field").querySelector("[name]");
    const remaining = (input.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .filter((id) => id && id !== errorEl.id);
    if (remaining.length > 0) input.setAttribute("aria-describedby", remaining.join(" "));
    else input.removeAttribute("aria-describedby");
    errorEl.remove();
  }
  for (const input of form.querySelectorAll("[aria-invalid]")) {
    input.removeAttribute("aria-invalid");
  }
}

function showApiError(error) {
  if (!(error instanceof ApiError)) {
    console.error(error);
    showFormError("Something went wrong. Please try again.");
    return;
  }

  const fieldNames = Object.keys(error.details).filter((name) => form.elements[name]);
  for (const name of fieldNames) setFieldError(name, error.details[name]);

  if (error.status === 401 || error.status === 403) {
    setFieldError("passcode", error.message); // missing / incorrect passcode
  } else {
    showFormError(error.message); // e.g. "Please fix the highlighted fields."
  }

  form.querySelector('[aria-invalid="true"]')?.focus();
}

/* ---------- form data ---------- */

function readForm() {
  const { passcode, ...fields } = Object.fromEntries(new FormData(form));
  return {
    passcode,
    fields: {
      ...fields,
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
  startTimeInput.value = toLocalInputValue(new Date(event.startTime));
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
  submitButton.textContent = "Save Changes";

  setBusy(true);
  submitButton.textContent = "Loading…";
  try {
    const data = await getEvent(eventId);
    fillForm(data.event ?? data); // works whether the API wraps the event or not
    submitButton.textContent = "Save Changes";
    submitButton.disabled = false;
    form.removeAttribute("aria-busy");
  } catch (error) {
    showApiError(error); // leaves the button disabled – nothing to save
    submitButton.textContent = "Save Changes";
  }
}

if (isEdit) {
  setUpEditMode();
} else {
  startTimeInput.min = toLocalInputValue(new Date()); // no past start times for new events
}

/* ---------- submit ---------- */

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearErrors();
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
    showApiError(error);
    setBusy(false);
  }
});