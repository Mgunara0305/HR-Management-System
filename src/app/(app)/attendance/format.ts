/**
 * Shared formatting helpers for the self-service attendance page.
 * Pure functions only — imported by both server and client components.
 */

/** en-GB date, e.g. "27 Jul 2026", from a date or timestamp string. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
  );
}

/** Short weekday, e.g. "Mon", from a date string. */
export function formatWeekday(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString(
    "en-GB",
    { weekday: "short", timeZone: "UTC" },
  );
}

/** Local HH:mm from a timestamptz ISO string. */
export function formatTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Minutes as h:mm, e.g. 450 → "7:30". Zero or missing → "—". */
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes == null || minutes <= 0) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

/** HH:mm from a time-of-day column value like "08:00:00". */
export function shiftTime(value: string | null | undefined): string {
  return value ? value.slice(0, 5) : "—";
}

export function humanise(value: string | null | undefined): string {
  return value ? value.replaceAll("_", " ") : "—";
}
