/**
 * Client-side form validation with clear, inline error messages.
 *
 * Usage:
 *   const validation = attachValidation(form, {
 *     title: (value) => value.trim() ? "" : "Enter an event title.",
 *   }, { summary: document.querySelector("#form-error") });
 *
 *   form.addEventListener("submit", (e) => {
 *     e.preventDefault();
 *     if (!validation.validate()) return; // errors shown, first bad field focused
 *     ...
 *   });
 *
 * A check receives the field's raw value and the input element, and returns an
 * error message, or "" when the value is fine.
 *
 * Errors appear under the field, are linked with aria-describedby, and the
 * field gets aria-invalid. Feedback follows "reward early, punish late": a
 * field is checked when the user leaves it after typing, and a field that
 * shows an error is re-checked on every keystroke so the error clears the
 * moment it's fixed.
 */

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Required, trimmed text with a maximum length. */
export function textCheck({ missing, label, max }) {
  return (value) => {
    const text = value.trim();
    if (text === "") return missing;
    if (text.length > max) {
      return `${label} must be ${max} characters or fewer (it's ${text.length} now).`;
    }
    return "";
  };
}

export function attachValidation(form, checks, { summary } = {}) {
  form.noValidate = true; // show our messages instead of the browser's pop-up bubbles

  const edited = new Set(); // fields the user has typed in

  const inputFor = (name) => form.elements[name];

  function isSkipped(input) {
    return !input || input.disabled || input.closest("[hidden]") !== null;
  }

  function errorElementFor(input, { create = false } = {}) {
    const id = `${input.id || input.name}-error`;
    let errorEl = form.querySelector(`#${CSS.escape(id)}`);
    if (!errorEl && create) {
      errorEl = document.createElement("p");
      errorEl.className = "field__error";
      errorEl.id = id;
      (input.closest(".field") ?? input.parentElement).append(errorEl);
    }
    return errorEl;
  }

  function describedBy(input) {
    const ids = new Set((input.getAttribute("aria-describedby") ?? "").split(" "));
    ids.delete("");
    return ids;
  }

  function setFieldError(name, message) {
    const input = inputFor(name);
    if (!input) return;
    const errorEl = errorElementFor(input, { create: true });
    errorEl.textContent = message;
    errorEl.hidden = false;

    const ids = describedBy(input);
    ids.add(errorEl.id);
    input.setAttribute("aria-describedby", [...ids].join(" "));
    input.setAttribute("aria-invalid", "true");
  }

  function clearFieldError(name) {
    const input = inputFor(name);
    if (!input) return;
    input.removeAttribute("aria-invalid");

    const errorEl = errorElementFor(input);
    if (!errorEl) return;
    errorEl.textContent = "";

    const ids = describedBy(input);
    ids.delete(errorEl.id);
    if (ids.size > 0) input.setAttribute("aria-describedby", [...ids].join(" "));
    else input.removeAttribute("aria-describedby");
  }

  function hasError(name) {
    return inputFor(name)?.getAttribute("aria-invalid") === "true";
  }

  /** Runs one field's check and shows or clears its message. Returns the message. */
  function checkField(name) {
    const input = inputFor(name);
    if (isSkipped(input)) {
      clearFieldError(name);
      return "";
    }
    const message = checks[name](input.value, input) || "";
    if (message) setFieldError(name, message);
    else clearFieldError(name);
    return message;
  }

  function showSummary(message) {
    if (!summary) return;
    summary.textContent = message;
    summary.hidden = false;
  }

  function hideSummary() {
    if (!summary) return;
    summary.textContent = "";
    summary.hidden = true;
  }

  /** Checks every field. Shows all errors and focuses the first bad field. */
  function validate() {
    hideSummary();
    const invalidNames = Object.keys(checks).filter((name) => checkField(name) !== "");
    if (invalidNames.length === 0) return true;

    invalidNames.forEach((name) => edited.add(name));
    showSummary(
      invalidNames.length === 1
        ? "Please fix the highlighted field below."
        : `Please fix the ${invalidNames.length} highlighted fields below.`
    );
    inputFor(invalidNames[0]).focus();
    return false;
  }

  /**
   * Shows the API's per-field messages ({ fieldName: "message" }) under the
   * matching fields. Returns how many could be shown.
   */
  function showServerErrors(details = {}) {
    const names = Object.keys(details).filter((name) => !isSkipped(inputFor(name)));
    for (const name of names) {
      setFieldError(name, details[name]);
      edited.add(name);
    }
    if (names.length > 0) inputFor(names[0]).focus();
    return names.length;
  }

  /** Clears every message, e.g. after form.reset(). */
  function reset() {
    edited.clear();
    hideSummary();
    for (const name of Object.keys(checks)) clearFieldError(name);
  }

  /* ---------- live feedback ---------- */

  const checkedName = (target) => (target.name in checks ? target.name : null);

  // Once every problem is fixed, the "Please fix…" summary has nothing left to say.
  function hideSummaryIfFixed() {
    if (!Object.keys(checks).some(hasError)) hideSummary();
  }

  form.addEventListener("input", ({ target }) => {
    const name = checkedName(target);
    if (!name) return;
    edited.add(name);
    if (hasError(name)) {
      checkField(name); // clear the error as soon as it's fixed
      hideSummaryIfFixed();
    }
  });

  // Leaving a field (or picking from a <select>) checks it once the user has typed in it.
  const checkIfEdited = ({ target }) => {
    const name = checkedName(target);
    if (name && edited.has(name)) {
      checkField(name);
      hideSummaryIfFixed();
    }
  };
  form.addEventListener("change", checkIfEdited);
  form.addEventListener("focusout", checkIfEdited);

  return { validate, checkField, setFieldError, clearFieldError, showServerErrors, showSummary, reset };
}
