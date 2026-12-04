
"use strict";

// Get the elements from the HTML.
const eventGrid = document.querySelector("#event-grid");
const eventStatus = document.querySelector("#event-status");
const searchInput = document.querySelector("#search");
const categorySelect = document.querySelector("#category");

// Get the modal elements.
const eventModal = document.querySelector("#event-modal");
const modalClose = document.querySelector("#modal-close");
const modalTitle = document.querySelector("#modal-title");
const modalCategory = document.querySelector("#modal-category");
const modalDescription = document.querySelector("#modal-description");
const modalDate = document.querySelector("#modal-date");
const modalLocation = document.querySelector("#modal-location");
const modalOrganizer = document.querySelector("#modal-organizer");
const modalAttendance = document.querySelector("#modal-attendance");

// Get the RSVP form elements.
const rsvpForm = document.querySelector("#rsvp-form");
const rsvpName = document.querySelector("#rsvp-name");
const rsvpEmail = document.querySelector("#rsvp-email");
const rsvpStatus = document.querySelector("#rsvp-status");

// Keep track of the events currently displayed.
let currentEvents = [];
let selectedEvent = null;

// Escape event information before placing it in HTML.
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => {
        const characters = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return characters[character];
    });
}

// Fetch events from the API.
async function loadEvents() {
    try {
        eventStatus.textContent = "Loading events...";

        const search = searchInput.value.trim();
        const category = categorySelect.value;

        // Build the API URL with the selected filters.
        const params = new URLSearchParams();

        if (search) {
            params.append("search", search);
        }

        if (category) {
            params.append("category", category);
        }

        const response = await fetch(`/api/events?${params.toString()}`);

        if (!response.ok) {
            throw new Error("Failed to load events.");
        }

        const data = await response.json();

        displayEvents(data.events);
    } catch (error) {
        eventStatus.textContent = "Unable to load events. Please try again.";
        console.error(error);
    }
}

// Display the events on the page.
function displayEvents(events) {
    eventGrid.innerHTML = "";

    // Save the events so the modal can find them later.
    currentEvents = events;

    if (events.length === 0) {
        eventStatus.textContent = "No events found.";
        return;
    }

    eventStatus.textContent = "";

    events.forEach((event) => {
        const eventItem = document.createElement("li");

        eventItem.innerHTML = `
            <article class="event-card">
                <div class="event-card__tags">
                    <span class="tag">${escapeHTML(event.category)}</span>
                </div>

                <h2 class="event-card__title">${escapeHTML(event.title)}</h2>

                <ul class="event-card__meta">
                    <li>${escapeHTML(new Date(event.startTime).toLocaleString())}</li>
                    <li>${escapeHTML(event.location)}</li>
                </ul>

                <div class="event-card__attendance">
                    <p><strong>${event.rsvpCount}/${event.capacity}</strong> going</p>
                    <progress
                        class="progress"
                        value="${event.rsvpCount}"
                        max="${event.capacity}"
                        aria-label="${event.rsvpCount} of ${event.capacity} spots taken">
                    </progress>
                </div>

                <button
                    class="btn btn--primary btn--block"
                    type="button"
                    data-event-id="${escapeHTML(event.id)}">
                    View Details
                </button>
            </article>
        `;

        eventGrid.appendChild(eventItem);
    });
}

// Open the modal with the selected event's information.
function openEventModal(event) {
    selectedEvent = event;

    modalTitle.textContent = event.title;
    modalCategory.textContent = event.category;
    modalDescription.textContent = event.description;
    modalDate.textContent = new Date(event.startTime).toLocaleString();
    modalLocation.textContent = event.location;
    modalOrganizer.textContent = event.organizerName;
    modalAttendance.textContent = `${event.rsvpCount} of ${event.capacity} spots taken`;

    // Reset the RSVP form when opening an event.
    rsvpForm.reset();
    rsvpStatus.textContent = "";

    // Re-enable the button for the newly opened event.
    rsvpForm.querySelector('button[type="submit"]').disabled = false;

    eventModal.showModal();
}

// Listen for clicks on View Details buttons.
eventGrid.addEventListener("click", (clickEvent) => {
    const button = clickEvent.target.closest("[data-event-id]");

    if (!button) {
        return;
    }

    const selectedEvent = currentEvents.find(
        (event) => event.id === button.dataset.eventId
    );

    if (selectedEvent) {
        openEventModal(selectedEvent);
    }
});

// Close the modal when the close button is clicked.
modalClose.addEventListener("click", () => {
    eventModal.close();
});

// Close the modal when clicking outside its content.
eventModal.addEventListener("click", (clickEvent) => {
    if (clickEvent.target === eventModal) {
        eventModal.close();
    }
});

// Reload events when the user searches or changes categories.
searchInput.addEventListener("input", loadEvents);
categorySelect.addEventListener("change", loadEvents);

// Submit an RSVP for the selected event.
rsvpForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!selectedEvent) {
        return;
    }

    try {
        rsvpStatus.textContent = "Submitting your RSVP...";

        const response = await fetch(
            `/api/events/${selectedEvent.id}/rsvp`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name: rsvpName.value,
                    email: rsvpEmail.value
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.error || data.message || "Unable to submit your RSVP. Please try again."
            );
        }

        // Update the selected event with the new attendance count.
        selectedEvent = data.event;

        // Update the attendance information in the modal.
        modalAttendance.textContent =
            `${selectedEvent.rsvpCount} of ${selectedEvent.capacity} spots taken`;

        rsvpStatus.textContent = "Your RSVP was successful!";

        // Reload the event cards to update their attendance counts.
        await loadEvents();

        // Keep the form from being submitted again.
        rsvpForm.querySelector('button[type="submit"]').disabled = true;

    } catch (error) {
        rsvpStatus.textContent = error.message;
    }
});

// Load events when the page first opens.
loadEvents();