/**
 * Display helpers shared by the employee profile pages (server and client).
 */

/** Render a date-only value in en-GB, or an em-dash when absent. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Render a timestamp in en-GB with time, or an em-dash when absent. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** snake_case → space separated ("status_change" → "status change"). */
export function humanise(value: string): string {
  return value.replaceAll("_", " ");
}

/** True when the date-only string is strictly before today. */
export function isPastDate(value: string | null | undefined): boolean {
  if (!value) return false;
  return value < new Date().toISOString().slice(0, 10);
}
