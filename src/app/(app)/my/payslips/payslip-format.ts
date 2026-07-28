/**
 * Formatting helpers for the employee payslip UI. Plain functions and types
 * only — safe to import from both server and client components.
 */

const DECIMAL = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const QUANTITY = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 4 });

/**
 * Currency in en-GB. Unknown or malformed codes fall back to a prefixed
 * plain number rather than throwing inside a render.
 */
export function formatMoney(
  value: number | string | null | undefined,
  currency?: string | null,
): string {
  const amount = typeof value === "string" ? Number(value) : (value ?? 0);
  if (!Number.isFinite(amount)) return "—";
  const code = (currency ?? "USD").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return `${code} ${DECIMAL.format(amount)}`;
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${code} ${DECIMAL.format(amount)}`;
  }
}

/** Quantities and rates on a payslip line; null when the engine left them out. */
export function formatQuantity(
  value: number | string | null | undefined,
): string | null {
  if (value === null || value === undefined || value === "") return null;
  const numeric = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(numeric)) return null;
  return QUANTITY.format(numeric);
}

/** Date-only value (YYYY-MM-DD) rendered in en-GB. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Timestamp rendered in en-GB. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Show the last four digits only. Full account numbers are never rendered in
 * the UI, even where the row itself is readable by the account holder.
 */
export function maskAccountNumber(value: string | null | undefined): string {
  if (!value) return "—";
  const digits = value.replace(/\s+/g, "");
  if (digits.length <= 4) return "••••";
  return `•••• ${digits.slice(-4)}`;
}
