"use strict";

/*
 * Edit Event page: edit.html?id=<event id>.
 * Loads the event, fills the form, and saves it with PUT /api/events/:id.
 * The passcode normally comes from the Browse page's prompt (see
 * passcodeStorageKey in js/api.js); without one, the form asks for it.
 * Uses helpers from js/api.js.
 */

const eventId = new URLSearchParams(window.location.search).get("id");
const eventPath = `/api/events/${encodeURIComponent(eventId ?? "")}`;
const storageKey = passcodeStorageKey(eventId);

const form = document.querySelector("#event-form");
const loadStatus = document.querySelector("#load-status");
const formStatus = document.querySelector("#form-status");
const saveButton = document.querySelector("#save-button");
const startTimeInput = document.querySelector("#startTime");
const capacityInput = document.querySelector("#capacity");
const capacityHint = document.querySelector("#capacity-hint");
const passcodeField = document.querySelector("#passcode-field");
const passcodeInput = document.querySelector("#passcode");

let passcode = sessionStorage.getItem(storageKey);

function setMessage(element, text, state = "") {
    element.textContent = text;
    element.dataset.state = state;
}

function askForPasscode(message) {
    passcode = null;
    sessionStorage.removeItem(storageKey);
    passcodeField.hidden = false;
    passcodeInput.required = true;
    if (message) {
        setMessage(formStatus, message, "error");
        passcodeInput.focus();
        passcodeInput.select();
    }
}

function fillForm(event) {
    for (const name of ["title", "category", "location", "organizerName", "description"]) {
        form.elements[name].value = event[name];
    }
    startTimeInput.value = toLocalInputValue(new Date(event.startTime));
    startTimeInput.min = toLocalInputValue(new Date());
    capacityInput.value = event.capacity;

    // The API rejects a capacity below the RSVP count, so check it in the browser first.
    capacityInput.min = Math.max(1, event.rsvpCount);
    capacityHint.textContent = event.rsvpCount > 0
        ? `${event.rsvpCount} ${event.rsvpCount === 1 ? "person has" : "people have"} RSVPed, so capacity can't go below ${event.rsvpCount}.`
        : "";
}

async function loadEvent() {
    if (!eventId) {
        setMessage(loadStatus, "No event was selected. Go back to Browse and choose Edit on an event.", "error");
        return;
    }

    try {
        const data = await requestJSON(eventPath);
        fillForm(data.event);
        document.title = `Edit: ${data.event.title} | Campus Events`;
        loadStatus.hidden = true;
        form.hidden = false;

        if (!passcode) {
            askForPasscode();
        }
    } catch (error) {
        setMessage(
            loadStatus,
            error.status === 404 ? "This event doesn't exist. It may have been deleted." : error.message,
            "error"
        );
    }
}

form.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();

    const data = new FormData(form);
    const body = {
        title: data.get("title"),
        description: data.get("description"),
        category: data.get("category"),
        location: data.get("location"),
        // datetime-local is local time; the API wants ISO 8601 in UTC.
        startTime: new Date(data.get("startTime")).toISOString(),
        capacity: Number(data.get("capacity")),
        organizerName: data.get("organizerName"),
        passcode: passcode ?? data.get("passcode")
    };

    saveButton.disabled = true;
    setMessage(formStatus, "Saving...");

    try {
        const result = await requestJSON(eventPath, { method: "PUT", body });
        sessionStorage.removeItem(storageKey);
        sessionStorage.setItem(FLASH_STORAGE_KEY, `"${result.event.title}" was updated.`);
        window.location.href = "index.html";
    } catch (error) {
        saveButton.disabled = false;

        if (error.status === 403) {
            askForPasscode("That passcode is incorrect.");
        } else if (error.status === 401) {
            askForPasscode("Enter the event's passcode to save your changes.");
        } else if (error.status === 404) {
            setMessage(formStatus, "This event no longer exists. It may have been deleted.", "error");
        } else {
            setMessage(formStatus, error.message, "error");
        }
    }
});

loadEvent();
