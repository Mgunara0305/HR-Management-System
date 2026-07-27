/**
 * Import template catalogue shared by the template download route, the
 * import server actions, and the stepper UI.
 *
 * The database enum also contains `history` and `document_register`, but
 * those kinds are not offered in this phase's UI.
 */

import type { Json } from "@/lib/database/types";

export const IMPORT_KINDS = [
  "employees",
  "qualifications",
  "skills",
  "dependants",
] as const;

export type ImportKind = (typeof IMPORT_KINDS)[number];

export function isImportKind(value: string): value is ImportKind {
  return (IMPORT_KINDS as readonly string[]).includes(value);
}

export interface TemplateField {
  key: string;
  required: boolean;
  hint: string;
}

export interface ImportTemplate {
  label: string;
  description: string;
  fields: TemplateField[];
  /** One fictional example row, aligned with `fields`. */
  example: string[];
}

export const IMPORT_TEMPLATES: Record<ImportKind, ImportTemplate> = {
  employees: {
    label: "Employees",
    description: "New employee records — each row becomes an active employee.",
    fields: [
      { key: "first_name", required: true, hint: "Given name" },
      { key: "surname", required: true, hint: "Family name" },
      { key: "gender", required: false, hint: "male / female / other / unspecified" },
      { key: "date_of_birth", required: false, hint: "YYYY-MM-DD or DD/MM/YYYY" },
      { key: "national_id", required: false, hint: "e.g. 63-123456A70" },
      { key: "personal_email", required: false, hint: "Valid email address" },
      { key: "phone", required: false, hint: "Any format" },
      {
        key: "employment_type",
        required: false,
        hint: "permanent / fixed_term / contract / temporary / intern / consultant",
      },
      {
        key: "employment_status",
        required: false,
        hint: "active / probation / suspended / on_leave / notice / terminated / retired / deceased",
      },
      { key: "hire_date", required: false, hint: "YYYY-MM-DD or DD/MM/YYYY" },
      { key: "job_title", required: false, hint: "Free text" },
      { key: "department_code", required: false, hint: "Existing department code in this company" },
      { key: "branch_code", required: false, hint: "Existing branch code in this company" },
      { key: "notice_period_days", required: false, hint: "Whole number, 0–365" },
    ],
    example: [
      "Tendai",
      "Moyo",
      "female",
      "1990-04-12",
      "63-123456A70",
      "tendai.moyo@example.com",
      "+263 77 123 4567",
      "permanent",
      "active",
      "2026-02-01",
      "HR Officer",
      "HR",
      "HRE",
      "30",
    ],
  },
  qualifications: {
    label: "Qualifications",
    description: "Qualifications attached to existing employees by employee number.",
    fields: [
      { key: "employee_number", required: true, hint: "Existing employee number" },
      {
        key: "qualification_type",
        required: false,
        hint: "degree / diploma / certificate / professional / school / licence / other",
      },
      { key: "name", required: true, hint: "Qualification name" },
      { key: "institution", required: false, hint: "Awarding institution" },
      { key: "year_obtained", required: false, hint: "Year, 1940–2100" },
      { key: "expiry_date", required: false, hint: "YYYY-MM-DD or DD/MM/YYYY" },
    ],
    example: [
      "EMP-0001",
      "degree",
      "BSc Computer Science",
      "University of Zimbabwe",
      "2015",
      "",
    ],
  },
  skills: {
    label: "Skills",
    description: "Skills attached to existing employees by employee number.",
    fields: [
      { key: "employee_number", required: true, hint: "Existing employee number" },
      { key: "skill_name", required: true, hint: "Skill name (created in the catalogue if new)" },
      { key: "proficiency", required: false, hint: "1–5 (defaults to 3)" },
      { key: "years_experience", required: false, hint: "Number of years, e.g. 2.5" },
    ],
    example: ["EMP-0001", "Payroll administration", "4", "5"],
  },
  dependants: {
    label: "Dependants",
    description: "Dependants attached to existing employees by employee number.",
    fields: [
      { key: "employee_number", required: true, hint: "Existing employee number" },
      { key: "full_name", required: true, hint: "Dependant's full name" },
      { key: "relationship", required: true, hint: "spouse / child / parent / sibling / other" },
      { key: "date_of_birth", required: false, hint: "YYYY-MM-DD or DD/MM/YYYY" },
      { key: "is_medical_aid_dependant", required: false, hint: "true / false" },
    ],
    example: ["EMP-0001", "Rufaro Moyo", "child", "2018-09-03", "true"],
  },
};

// Totals and mapping stored as jsonb on the job -------------------------------

export interface ImportTotals {
  rows: number;
  valid: number;
  invalid: number;
  imported: number;
}

function asObject(json: Json | null | undefined): Record<string, unknown> {
  return json && typeof json === "object" && !Array.isArray(json)
    ? (json as Record<string, unknown>)
    : {};
}

export function readTotals(json: Json | null | undefined): ImportTotals {
  const obj = asObject(json);
  const num = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? v : 0;
  return {
    rows: num(obj.rows),
    valid: num(obj.valid),
    invalid: num(obj.invalid),
    imported: num(obj.imported),
  };
}

/** column_mapping jsonb → { templateField: sourceHeader } */
export function readMapping(json: Json | null | undefined): Record<string, string> {
  const obj = asObject(json);
  const mapping: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === "string" && value !== "") mapping[key] = value;
  }
  return mapping;
}

/** errors jsonb → string[] */
export function readRowErrors(json: Json | null | undefined): string[] {
  if (!Array.isArray(json)) return [];
  return json.filter((e): e is string => typeof e === "string");
}

/** raw jsonb → { header: cellValue } with every value coerced to a string. */
export function readRawRow(json: Json | null | undefined): Record<string, string> {
  const obj = asObject(json);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    out[key] =
      typeof value === "string"
        ? value
        : value === null || value === undefined
          ? ""
          : String(value);
  }
  return out;
}

/** Which stepper step a job should resume at, per its status. */
export function resumeStepForJob(status: string, totals: ImportTotals): number {
  switch (status) {
    case "uploaded":
      return 2;
    case "mapped":
      return 3;
    case "failed":
      return 3;
    case "validated":
      return totals.invalid > 0 ? 3 : 4;
    default:
      return 4;
  }
}
