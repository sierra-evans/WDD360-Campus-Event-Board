"use strict";

// Get the elements from the HTML.
const eventGrid = document.querySelector("#event-grid");
const eventStatus = document.querySelector("#event-status");
const searchInput = document.querySelector("#search");
const categorySelect = document.querySelector("#category");

// Fetch events from the API.
async function loadEvents() {
    try {
        eventStatus.textContent = "Loading events...";

        // Get the current search and category values.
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
                    <span class="tag">${event.category}</span>
                </div>

                <h2 class="event-card__title">${event.title}</h2>

                <ul class="event-card__meta">
                    <li>${new Date(event.startTime).toLocaleString()}</li>
                    <li>${event.location}</li>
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

                <button class="btn btn--primary btn--block" type="button">
                    View Details
                </button>
            </article>
        `;

        eventGrid.appendChild(eventItem);
    });
}

// Reload events when the user searches or changes categories.
searchInput.addEventListener("input", loadEvents);
categorySelect.addEventListener("change", loadEvents);

// Load events when the page first opens.
loadEvents();