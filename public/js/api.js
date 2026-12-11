/**
 * Small API client shared by every page.
 * Each function returns parsed JSON (or null for 204) and throws ApiError on failure.
 */

const BASE = "/api/events";

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? "Something went wrong. Please try again.");
    this.name = "ApiError";
    this.status = status;
    this.details = body?.details ?? {}; // { fieldName: "message" }
  }
}

async function request(path, { method = "GET", body, passcode } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (passcode) headers["x-event-passcode"] = passcode;

  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, {
      error: "Can't reach the server. Check your connection and try again.",
    });
  }

  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

export function listEvents({ search = "", category = "" } = {}) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (category) params.set("category", category);
  const query = params.toString();
  return request(query ? `?${query}` : "");
}
export const getEvent = (id) => request(`/${id}`);
export const createEvent = (event) => request("", { method: "POST", body: event });
export const verifyPasscode = (id, passcode) =>
  request(`/${id}/verify`, { method: "POST", passcode });
export const updateEvent = (id, event, passcode) =>
  request(`/${id}`, { method: "PUT", body: event, passcode });
export const deleteEvent = (id, passcode) =>
  request(`/${id}`, { method: "DELETE", passcode });
export const rsvpToEvent = (id, rsvp) =>
  request(`/${id}/rsvp`, { method: "POST", body: rsvp });
