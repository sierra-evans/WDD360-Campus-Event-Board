/**
 * Event details dialog: shows one event, lets students RSVP, and lets the
 * organizer edit or delete it after entering the event passcode.
 *
 * Usage:  const dialog = initEventDialog({ onChange: refreshList });
 *         dialog.open(eventId);
 */

import { ApiError, deleteEvent, getEvent, rsvpToEvent, verifyPasscode } from "./api.js";
import { formatCategory, formatStart } from "./format.js";
import { EMAIL_PATTERN, attachValidation, textCheck } from "./validation.js";

const SUBMIT_LABELS = { edit: "Edit event", delete: "Delete event" };
const PROMPTS = {
  edit: "Enter the event passcode to edit",
  delete: "Enter the event passcode to delete this event and its RSVPs",
};

export function initEventDialog({ onChange = () => { } } = {}) {
  const dialog = document.querySelector("#event-dialog");
  const $ = (selector) => dialog.querySelector(selector);

  const statusEl = $("[data-dialog-status]");
  const contentEl = $("[data-dialog-content]");
  const progress = $("[data-d-progress]");

  const rsvpForm = $("#rsvp-form");
  const rsvpMessage = $("[data-rsvp-message]");
  const fullNotice = $("[data-rsvp-full]");
  const fullNoticeText = fullNotice.textContent; // the original "event is full" wording

  const organizerActions = $("[data-organizer-actions]");
  const passcodeForm = $("#passcode-form");
  const passcodeInput = $("#dialog-passcode");
  const passcodePrompt = $("[data-passcode-prompt]");
  const passcodeError = $("[data-passcode-error]");
  const passcodeSubmit = $("[data-passcode-submit]");

  const rsvpValidation = attachValidation(rsvpForm, {
    name: textCheck({ missing: "Enter your name so the organizer knows who's coming.", label: "Name", max: 100 }),
    email(value) {
      const email = value.trim();
      if (email === "") return "Enter your email address.";
      if (email.length > 254) return "Email must be 254 characters or fewer.";
      if (!EMAIL_PATTERN.test(email)) return "Enter an email address like name@example.com.";
      return "";
    },
  });

  let currentEvent = null;
  let pendingAction = null; // "edit" | "delete" while the passcode form is open
  let openToken = 0; // ignores a slow response if the user opened another event

  /* ---------- small helpers ---------- */

  function setMessage(element, text, type) {
    element.textContent = text;
    element.className = `message message--${type}`;
    element.hidden = false;
  }

  function clearMessage(element) {
    element.hidden = true;
    element.textContent = "";
  }

  /* ---------- rendering ---------- */

  function renderEvent(event) {
    const isFull = event.rsvpCount >= event.capacity;
    const start = new Date(event.startTime);

    // textContent everywhere: event text comes from users
    $("[data-d-category]").textContent = formatCategory(event.category);
    $("[data-d-title]").textContent = event.title;
    $("[data-d-location]").textContent = event.location;
    $("[data-d-organizer]").textContent = event.organizerName;
    $("[data-d-description]").textContent = event.description;

    const timeEl = $("[data-d-time]");
    timeEl.dateTime = start.toISOString();
    timeEl.textContent = formatStart(start, { alwaysShowMinutes: true });

    $("[data-d-count]").textContent = event.rsvpCount;
    $("[data-d-capacity]").textContent = event.capacity;
    progress.max = event.capacity;
    progress.value = Math.min(event.rsvpCount, event.capacity);
    progress.classList.toggle("progress--full", isFull);
    progress.setAttribute(
      "aria-label",
      isFull ? "Event is full" : `${event.rsvpCount} of ${event.capacity} spots taken`
    );

    // RSVPs are closed once the event is full or has started, so don't show the form at all.
    const hasStarted = start <= new Date();
    const rsvpsClosed = isFull || hasStarted;
    rsvpForm.hidden = rsvpsClosed;
    fullNotice.hidden = !rsvpsClosed;
    fullNotice.textContent = hasStarted
      ? "RSVPs are closed for this event because it has already started."
      : fullNoticeText;
  }

  /* ---------- organizer passcode form ---------- */

  function setPasscodeBusy(isBusy) {
    passcodeSubmit.disabled = isBusy;
    if (pendingAction) {
      passcodeSubmit.textContent = isBusy ? "Checking…" : SUBMIT_LABELS[pendingAction];
    }
  }

  function clearPasscodeError() {
    passcodeError.hidden = true;
    passcodeError.textContent = "";
    passcodeInput.removeAttribute("aria-invalid");
  }

  function showPasscodeForm(action) {
    pendingAction = action;
    passcodePrompt.textContent = PROMPTS[action];
    passcodeSubmit.textContent = SUBMIT_LABELS[action];
    passcodeSubmit.classList.toggle("btn--danger", action === "delete");
    passcodeSubmit.classList.toggle("btn--primary", action !== "delete");
    organizerActions.hidden = true;
    passcodeForm.hidden = false;
    passcodeInput.focus();
  }

  function hidePasscodeForm() {
    setPasscodeBusy(false);
    pendingAction = null;
    passcodeForm.reset(); // never leave a typed passcode sitting in the page
    clearPasscodeError();
    passcodeForm.hidden = true;
    organizerActions.hidden = false;
  }

  function showPasscodeError(error) {
    passcodeError.textContent =
      typeof error === "string"
        ? error
        : error instanceof ApiError
          ? error.message
          : "Something went wrong. Please try again.";
    passcodeError.hidden = false;
    passcodeInput.setAttribute("aria-invalid", "true");
    passcodeInput.focus();
    passcodeInput.select();
  }

  /** Hands the verified passcode to the edit page for one page load only. */
  function stashPasscode(eventId, passcode) {
    try {
      sessionStorage.setItem(`passcode:${eventId}`, passcode);
    } catch {
      // storage unavailable: the edit page will just ask for the passcode again
    }
  }

  /* ---------- opening / closing ---------- */

  function resetState() {
    clearMessage(rsvpMessage);
    rsvpForm.reset();
    rsvpValidation.reset();
    hidePasscodeForm();
  }

  async function open(eventId) {
    if (dialog.open) return;

    const token = ++openToken;
    currentEvent = null;
    resetState();
    contentEl.hidden = true;
    statusEl.textContent = "Loading event…";
    statusEl.hidden = false;
    dialog.showModal();

    try {
      const data = await getEvent(eventId);
      if (token !== openToken) return;
      currentEvent = data.event ?? data; // works whether the API wraps the event or not
      renderEvent(currentEvent);
      statusEl.hidden = true;
      contentEl.hidden = false;
    } catch (error) {
      if (token !== openToken) return;
      statusEl.textContent =
        error instanceof ApiError ? error.message : "Couldn't load this event. Please try again.";
    }
  }

  $("[data-dialog-close]").addEventListener("click", () => dialog.close());

  // Clicking the dimmed backdrop (outside the panel) closes the dialog
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  dialog.addEventListener("close", () => {
    openToken += 1;
    currentEvent = null;
    resetState();
  });

  /* ---------- RSVP ---------- */

  /** Re-read the open event so the count and full state match the server. */
  async function refreshCurrentEvent(token) {
    if (!currentEvent) return;
    try {
      const data = await getEvent(currentEvent._id ?? currentEvent.id);
      if (token !== openToken) return;
      currentEvent = data.event ?? data;
      renderEvent(currentEvent);
    } catch (error) {
      if (token !== openToken) return;
      if (error instanceof ApiError && error.status === 404) {
        rsvpForm.hidden = true;
        setMessage(rsvpMessage, "This event no longer exists.", "error");
      }
    }
    onChange();
  }

  function showRsvpError(error, token) {
    if (!(error instanceof ApiError)) {
      console.error(error);
      setMessage(rsvpMessage, "Something went wrong. Please try again.", "error");
      return;
    }

    // Field problems (e.g. "already RSVP'd") go under the field; anything else above the form
    const shown = rsvpValidation.showServerErrors(error.details);
    if (shown === 0) {
      const message = error.status >= 500
        ? "Something went wrong. Please try again."
        : error.message;
      setMessage(rsvpMessage, message, "error");
    }

    if (error.status === 404) {
      rsvpForm.hidden = true;
      setMessage(rsvpMessage, "This event no longer exists.", "error");
      onChange();
    } else if (error.status === 409) {
      // Duplicate, full or closed: ask the server for the real state
      refreshCurrentEvent(token);
    }
  }

  rsvpForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentEvent) return;
    clearMessage(rsvpMessage);
    if (!rsvpValidation.validate()) return;

    const eventId = currentEvent._id ?? currentEvent.id;
    const token = openToken;
    const submitButton = rsvpForm.querySelector('[type="submit"]');
    const formData = new FormData(rsvpForm);
    const name = formData.get("name").trim();
    const email = formData.get("email").trim();

    submitButton.disabled = true;
    try {
      const result = await rsvpToEvent(eventId, { name, email });

      // The dialog was closed or switched to another event: just refresh the cards.
      if (token !== openToken) {
        onChange();
        return;
      }

      currentEvent.rsvpCount =
        result?.event?.rsvpCount ?? result?.rsvpCount ?? currentEvent.rsvpCount + 1;
      renderEvent(currentEvent);
      rsvpForm.reset();
      rsvpValidation.reset();
      setMessage(rsvpMessage, `You're on the list, ${name}! See you there.`, "success");
      onChange(); // refresh the cards behind the dialog
    } catch (error) {
      if (token !== openToken) return;
      showRsvpError(error, token);
    } finally {
      submitButton.disabled = false;
    }
  });

  /* ---------- Edit / Delete (passcode required) ---------- */

  organizerActions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (button) showPasscodeForm(button.dataset.action);
  });

  $("[data-passcode-cancel]").addEventListener("click", hidePasscodeForm);

  passcodeInput.addEventListener("input", () => {
    if (!passcodeError.hidden) clearPasscodeError();
  });

  passcodeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearPasscodeError();

    const passcode = passcodeInput.value;
    if (passcode === "") {
      showPasscodeError(
        pendingAction === "delete"
          ? "Enter the event passcode to delete this event."
          : "Enter the event passcode to edit this event."
      );
      return;
    }
    const eventId = currentEvent._id;
    setPasscodeBusy(true);

    try {
      if (pendingAction === "delete") {
        await deleteEvent(eventId, passcode);
        dialog.close();
        onChange();
        return;
      }

      await verifyPasscode(eventId, passcode); // 401 missing / 403 wrong
      stashPasscode(eventId, passcode);
      window.location.assign(`create.html?id=${encodeURIComponent(eventId)}`);
    } catch (error) {
      showPasscodeError(error);
      setPasscodeBusy(false);
    }
  });

  return { open };
}