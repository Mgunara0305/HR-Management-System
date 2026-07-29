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

import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive";

export interface BadgeStyle {
  label: string;
  variant: BadgeVariant;
  className?: string;
}

function styleFor(
  map: Record<string, BadgeStyle>,
  value: string | null | undefined,
): BadgeStyle {
  if (!value) return { label: "—", variant: "outline" };
  return map[value] ?? { label: capitalise(humanise(value)), variant: "outline" };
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

const VERSION_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  approved: {
    label: "Approved",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  superseded: { label: "Superseded", variant: "secondary" },
  withdrawn: { label: "Withdrawn", variant: "secondary" },
};

export function versionStatusStyle(status: string | null | undefined): BadgeStyle {
  return styleFor(VERSION_STATUS_STYLES, status);
}

// ---------------------------------------------------------------------------
// Generated letters
// ---------------------------------------------------------------------------

const LETTER_STATUS_STYLES: Record<string, BadgeStyle> = {
  draft: { label: "Draft", variant: "outline" },
  pending_approval: {
    label: "Awaiting approval",
    variant: "default",
    className: "bg-amber-500 text-white dark:bg-amber-600",
  },
  approved: {
    label: "Approved",
    variant: "default",
    className: "bg-sky-600 text-white dark:bg-sky-700",
  },
  issued: {
    label: "Issued",
    variant: "default",
    className: "bg-emerald-600 text-white dark:bg-emerald-700",
  },
  void: { label: "Void", variant: "destructive" },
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
