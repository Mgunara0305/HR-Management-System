/**
 * Pure report helpers — no database access, no server-only boundary.
 *
 * These are split out from `queries.ts` deliberately. That module is marked
 * `server-only` because it reaches the database, which is correct but also
 * makes it unimportable from a test. The parameter allow-list and the CSV
 * writer are exactly the parts worth testing directly: one decides what can
 * reach a report function, the other decides whether an exported figure still
 * means what it meant on screen.
 */

/**
 * The parameters a report will accept. Anything not listed here is dropped
 * before the call, so a crafted query string cannot reach the function.
 */
export const ALLOWED_PARAMETERS = [
  "p_company",
  "p_as_of",
  "p_from",
  "p_to",
  "p_within_days",
] as const;

type AllowedParameter = (typeof ALLOWED_PARAMETERS)[number];

export type ReportParameters = Partial<
  Record<AllowedParameter, string | number>
>;

export function sanitiseParameters(
  raw: Record<string, string | undefined>,
): ReportParameters {
  const out: ReportParameters = {};
  for (const key of ALLOWED_PARAMETERS) {
    const value = raw[key];
    if (value === undefined || value.trim() === "") continue;
    if (key === "p_within_days") {
      const n = Number.parseInt(value, 10);
      if (Number.isFinite(n) && n >= 0 && n <= 3650) out[key] = n;
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** CSV, quoted so a value containing a comma or a quote survives the trip. */
export function toCsv(
  columns: string[],
  rows: Record<string, unknown>[],
): string {
  const escape = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    const s = String(value);
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const header = columns.map((c) => escape(c.replaceAll("_", " "))).join(",");
  const body = rows.map((r) => columns.map((c) => escape(r[c])).join(","));
  return [header, ...body].join("\r\n");
}
