"use strict";

/*
 * Helpers shared by the Browse and Edit pages. Load this before the page's own script.
 */

const CATEGORY_LABELS = {
    academic: "Academic",
    social: "Social",
    tech: "Tech",
    sports: "Sports",
    arts: "Arts",
    other: "Other"
};

/**
 * Calls the API and returns the parsed JSON (or null for a 204).
 * Failures throw an Error whose message is the API's `error` text and whose
 * `status` is the HTTP status (0 when the server could not be reached).
 */
async function requestJSON(url, { method = "GET", body, signal } = {}) {
    const options = { method, signal, headers: {} };

    if (body !== undefined) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch(url, options);
    } catch (error) {
        if (error.name === "AbortError") {
            throw error;
        }
        const networkError = new Error("Couldn't reach the server. Check your connection and try again.");
        networkError.status = 0;
        throw networkError;
    }

    const data = response.status === 204 ? null : await response.json().catch(() => null);

    if (!response.ok) {
        const apiError = new Error(data?.error || "Something went wrong. Please try again.");
        apiError.status = response.status;
        throw apiError;
    }

    return data;
}

function categoryLabel(category) {
    return CATEGORY_LABELS[category] || category;
}

/** "Fri, Jan 15, 6:00 PM" in the visitor's time zone. */
function formatDateTime(isoString) {
    return new Date(isoString).toLocaleString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
    });
}

/** Format a Date as the local "YYYY-MM-DDTHH:mm" string a datetime-local input expects. */
function toLocalInputValue(date) {
    const offsetMs = date.getTimezoneOffset() * 60_000;
    return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

/*
 * After the passcode check on the Browse page, the passcode is handed to the
 * Edit page through sessionStorage: it stays in this tab, is never put in the
 * URL, and is removed once the edit is saved.
 */
function passcodeStorageKey(eventId) {
    return `event-passcode:${eventId}`;
}

const FLASH_STORAGE_KEY = "flash-message";
