/** Display helpers shared by the Browse cards and the details dialog. */

export function formatCategory(category) {
  return category.charAt(0).toUpperCase() + category.slice(1);
}

/**
 * "Fri, Dec 5, 6 PM". Minutes are hidden on the hour unless alwaysShowMinutes
 * is set, which gives "Fri, Dec 5, 6:00 PM".
 */
export function formatStart(date, { alwaysShowMinutes = false } = {}) {
  const options = { weekday: "short", month: "short", day: "numeric", hour: "numeric" };
  if (alwaysShowMinutes || date.getMinutes() !== 0) options.minute = "2-digit";
  return date.toLocaleString("en-US", options);
}
