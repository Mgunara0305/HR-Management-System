/**
 * Shared letter presentation helpers.
 *
 * The rules live in SQL (`20260728000069_letter_templates.sql`): only an
 * approved version can generate a letter, a letter disclosing pay needs the
 * compensation permission, an approved version cannot be edited, and an issued
 * letter cannot be rewritten. These helpers only label what the database has
 * already recorded, and the option lists mirror the check constraints so the UI
 * cannot offer a value the column would reject.
 */

import type { StatusTone } from "@/components/ui/status-badge";
import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive";

/**
 * A label and the tone it reads in, as declared by a domain's style map.
 */
export interface ToneStyle {
  label: string;
  tone: StatusTone;
}

/**
 * A resolved style, ready to spread into `<StatusBadge {...style} />`.
 *
 * The raw `status` rides along so the badge can still choose a more specific
 * icon for values like `draft` or `cancelled`, and so a call site cannot pair
 * one status with another's label.
 *
 * These maps used to carry a shadcn `variant` plus a literal Tailwind class
 * such as `bg-emerald-600 text-white dark:bg-emerald-700`. Those are fixed
 * palette values: they ignore the theme, and unlike the reserved `--status-*`
 * pairs they were never checked for contrast or colour vision deficiency.
 *
 * Tones are chosen per map rather than by the shared `toneOf`, which keys on
 * the word alone. That is not good enough here — `not_upheld` clears an
 * employee in discipline and rejects a complaint in grievances, and `upheld`
 * flips inside a single module: a finding upheld is critical, an appeal upheld
 * is a good outcome for the same person.
 */
export interface BadgeStyle extends ToneStyle {
  status: string;
}

function styleFor(
  map: Record<string, ToneStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { status: "unknown", label: "—", tone: "neutral" };
  const found = map[value];
  return found
    ? { status: value, ...found }
    : { status: value, label: capitalise(humanise(value)), tone: "neutral" };
}

// ---------------------------------------------------------------------------
// Merge fields
// ---------------------------------------------------------------------------

/**
 * The fields `generate_letter` knows how to fill, exactly as the CASE in that
 * function names them.
 *
 * A template version declares which of these it may use. A placeholder for a
 * field the version has not declared is left in the text as `{{field}}` rather
 * than blanked, so a template reaching for something it may not use is visibly
 * wrong instead of quietly producing an empty sentence.
 */
export const MERGE_FIELDS = [
  {
    name: "employee_name",
    label: "Employee name",
    description: "First name and surname from the employee record.",
    disclosesCompensation: false,
  },
  {
    name: "employee_number",
    label: "Employee number",
    description: "The payroll or personnel number, blank if none is recorded.",
    disclosesCompensation: false,
  },
  {
    name: "company_name",
    label: "Company name",
    description: "The employing company on the employee record.",
    disclosesCompensation: false,
  },
  {
    name: "job_title",
    label: "Job title",
    description: "From the current assignment, falling back to the position title.",
    disclosesCompensation: false,
  },
  {
    name: "start_date",
    label: "Start date",
    description: "Original hire date, written out in full.",
    disclosesCompensation: false,
  },
  {
    name: "employment_type",
    label: "Employment type",
    description: "Permanent, fixed term, and so on.",
    disclosesCompensation: false,
  },
  {
    name: "employment_status",
    label: "Employment status",
    description: "Active, on notice, terminated, and so on.",
    disclosesCompensation: false,
  },
  {
    name: "today",
    label: "Today's date",
    description: "The date the letter is generated, written out in full.",
    disclosesCompensation: false,
  },
  {
    name: "basic_salary",
    label: "Basic salary",
    description:
      "Current basic salary. Only filled when the template is marked as disclosing compensation.",
    disclosesCompensation: true,
  },
  {
    name: "salary_currency",
    label: "Salary currency",
    description:
      "Currency of the basic salary. Only filled when the template discloses compensation.",
    disclosesCompensation: true,
  },
  {
    name: "addressed_to",
    label: "Addressed to",
    description:
      "Typed when the letter is generated. Defaults to “To whom it may concern”.",
    disclosesCompensation: false,
  },
] as const;

export type MergeFieldName = (typeof MERGE_FIELDS)[number]["name"];

const MERGE_FIELD_NAMES = new Set<string>(MERGE_FIELDS.map((field) => field.name));

/** True when `generate_letter` fills this field from the employee record. */
export function isStandardMergeField(name: string): boolean {
  return MERGE_FIELD_NAMES.has(name);
}

export function mergeFieldLabel(name: string): string {
  return (
    MERGE_FIELDS.find((field) => field.name === name)?.label ??
    capitalise(humanise(name))
  );
}

/**
 * Fields a version declares that the function has no rule for. These fall
 * through to the `p_extra` payload, so the person generating the letter has to
 * supply them.
 */
export function extraFields(allowedFields: readonly string[]): string[] {
  return allowedFields.filter((field) => !isStandardMergeField(field));
}

/** Placeholders in the body or subject that the version has not declared. */
export function undeclaredPlaceholders(
  body: string,
  subject: string | null,
  allowedFields: readonly string[],
): string[] {
  const declared = new Set(allowedFields);
  const found = new Set<string>();
  for (const text of [body, subject ?? ""]) {
    for (const match of text.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)) {
      const name = match[1];
      if (!declared.has(name)) found.add(name);
    }
  }
  return [...found].sort();
}

// ---------------------------------------------------------------------------
// Templates and versions
// ---------------------------------------------------------------------------

/** Matches the `category` check constraint on `letter_templates`. */
export const TEMPLATE_CATEGORY_OPTIONS = [
  { value: "employment", label: "Employment" },
  { value: "confirmation", label: "Confirmation" },
  { value: "offer", label: "Offer" },
  { value: "contract", label: "Contract" },
  { value: "disciplinary", label: "Disciplinary" },
  { value: "probation", label: "Probation" },
  { value: "promotion", label: "Promotion" },
  { value: "transfer", label: "Transfer" },
  { value: "termination", label: "Termination" },
  { value: "reference", label: "Reference" },
  { value: "salary", label: "Salary" },
  { value: "general", label: "General" },
] as const;

export function categoryLabel(category: string): string {
  return (
    TEMPLATE_CATEGORY_OPTIONS.find((option) => option.value === category)?.label ??
    capitalise(humanise(category))
  );
}

const VERSION_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  approved: { label: "Approved", tone: "good" },
  superseded: { label: "Superseded", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export function versionStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(VERSION_STATUS_STYLES, status);
}

// ---------------------------------------------------------------------------
// Generated letters
// ---------------------------------------------------------------------------

const LETTER_STATUS_STYLES: Record<string, ToneStyle> = {
  draft: { label: "Draft", tone: "neutral" },
  pending_approval: { label: "Awaiting approval", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  issued: { label: "Issued", tone: "good" },
  void: { label: "Void", tone: "critical" },
};

export function letterStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(LETTER_STATUS_STYLES, status);
}

/** The reason the database insists on before it will void a letter. */
export const VOID_REASON_MIN = 5;

/**
 * The merge values are stored as jsonb. Read them back defensively — the shape
 * is whatever the template version declared at the time it was generated, which
 * may not be what it declares now.
 */
export function mergeValueEntries(
  value: unknown,
): { field: string; value: string }[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>)
    .map(([field, raw]) => ({
      field,
      value: raw === null || raw === undefined ? "" : String(raw),
    }))
    .sort((a, b) => a.field.localeCompare(b.field));
}
