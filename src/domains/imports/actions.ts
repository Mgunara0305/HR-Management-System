"use server";

import { revalidatePath } from "next/cache";
import Papa from "papaparse";
import ExcelJS from "exceljs";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import {
  AppError,
  fail,
  ok,
  toActionResult,
  type ActionResult,
} from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";
import type {
  Database,
  EmployeeImportJobRow,
  EmployeeImportRowRow,
  Json,
} from "@/lib/database/types";
import { findPossibleDuplicates } from "@/domains/employees/actions";
import {
  IMPORT_KINDS,
  IMPORT_TEMPLATES,
  isImportKind,
  readMapping,
  readRawRow,
  readRowErrors,
  type ImportKind,
  type ImportTotals,
} from "@/domains/imports/templates";

type Supabase = SupabaseClient<Database>;

const MAX_ROWS = 2000;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const CHUNK = 500;

/* ------------------------------ shared helpers --------------------------- */

function jsonOf(value: unknown): Json {
  return value as Json;
}

/**
 * A worksheet cell as the text the person typed.
 *
 * ExcelJS returns a union rather than a string: rich text arrives as an array
 * of runs, a formula cell as `{ formula, result }`, a link as
 * `{ text, hyperlink }`. Importing `[object Object]` for a name somebody had
 * bolded half of is the kind of failure that gets blamed on the user, so each
 * shape is unwrapped explicitly.
 *
 * Dates are rendered as ISO, because every downstream cell parser in this file
 * expects a string and `toIsoDate` already understands that form.
 */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);

  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (Array.isArray(v.richText)) {
      return (v.richText as { text?: string }[])
        .map((run) => run.text ?? "")
        .join("");
    }
    // A formula cell carries its last computed value; that is what the person
    // sees in the sheet, so that is what gets imported.
    if ("result" in v) return cellText(v.result);
    if ("text" in v) return cellText(v.text);
    if ("error" in v) return "";
  }
  return String(value);
}

/** Load a job the caller may import for; throws NOT_FOUND / permission errors. */
async function loadJob(jobId: string): Promise<{
  supabase: Supabase;
  job: EmployeeImportJobRow;
  userId: string;
}> {
  parseOrThrow(uuidSchema, jobId);
  const supabase = await getServerSupabase();
  const { data: job } = await supabase
    .from("employee_import_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) throw new AppError("NOT_FOUND", "Import job not found.");
  const ctx = await requirePermissionInCompany(
    PERMISSIONS.EMPLOYEES_IMPORT,
    job.company_id,
  );
  return { supabase, job, userId: ctx.userId };
}

function requireSupportedKind(kind: string): ImportKind {
  if (!isImportKind(kind)) {
    throw new AppError("CONFLICT", "This import kind is not supported.");
  }
  return kind;
}

async function fetchAllRows(
  supabase: Supabase,
  jobId: string,
): Promise<EmployeeImportRowRow[]> {
  const pageSize = 1000;
  const all: EmployeeImportRowRow[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("employee_import_rows")
      .select("*")
      .eq("job_id", jobId)
      .order("row_no")
      .range(from, from + pageSize - 1);
    if (error) {
      throw new AppError("INTERNAL_ERROR", "Could not load the import rows.");
    }
    all.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return all;
}

/* ------------------------------ cell schemas ----------------------------- */
// Every cell arrives as a string; messages omit the field name because the
// zod issue path already carries it ("hire_date: must be a date …").

/** YYYY-MM-DD or DD/MM/YYYY → ISO date string, or null when not a real date. */
function toIsoDate(value: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  let year: number;
  let month: number;
  let day: number;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  } else {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const textCell = z.string().transform((v) => {
  const t = v.trim();
  return t === "" ? null : t;
});

const requiredText = z.string().trim().min(1, "is required");

const dateCell = z.string().transform((v, ctx) => {
  const t = v.trim();
  if (t === "") return null;
  const isoDate = toIsoDate(t);
  if (!isoDate) {
    ctx.addIssue({
      code: "custom",
      message: "must be a date in YYYY-MM-DD or DD/MM/YYYY format",
    });
    return z.NEVER;
  }
  return isoDate;
});

const emailCell = z.string().transform((v, ctx) => {
  const t = v.trim().toLowerCase();
  if (t === "") return null;
  if (!z.email().safeParse(t).success) {
    ctx.addIssue({ code: "custom", message: "must be a valid email address" });
    return z.NEVER;
  }
  return t;
});

function enumCell<const T extends readonly string[]>(
  values: T,
  fallback: T[number],
) {
  return z.string().transform((v, ctx): T[number] => {
    const t = v.trim().toLowerCase().replaceAll(" ", "_");
    if (t === "") return fallback;
    if ((values as readonly string[]).includes(t)) return t as T[number];
    ctx.addIssue({
      code: "custom",
      message: `must be one of: ${values.join(", ")}`,
    });
    return z.NEVER;
  });
}

function intCell(min: number, max: number, fallback: number | null = null) {
  return z.string().transform((v, ctx) => {
    const t = v.trim();
    if (t === "") return fallback;
    const n = Number(t);
    if (!Number.isInteger(n) || n < min || n > max) {
      ctx.addIssue({
        code: "custom",
        message: `must be a whole number between ${min} and ${max}`,
      });
      return z.NEVER;
    }
    return n;
  });
}

function decimalCell(min: number, max: number) {
  return z.string().transform((v, ctx) => {
    const t = v.trim();
    if (t === "") return null;
    const n = Number(t);
    if (!Number.isFinite(n) || n < min || n > max) {
      ctx.addIssue({
        code: "custom",
        message: `must be a number between ${min} and ${max}`,
      });
      return z.NEVER;
    }
    return n;
  });
}

const boolCell = z.string().transform((v, ctx) => {
  const t = v.trim().toLowerCase();
  if (t === "") return false;
  if (["true", "yes", "y", "1"].includes(t)) return true;
  if (["false", "no", "n", "0"].includes(t)) return false;
  ctx.addIssue({ code: "custom", message: "must be true or false" });
  return z.NEVER;
});

const employeesRowSchema = z.object({
  first_name: requiredText,
  surname: requiredText,
  gender: enumCell(["male", "female", "other", "unspecified"], "unspecified"),
  date_of_birth: dateCell,
  national_id: textCell,
  personal_email: emailCell,
  phone: textCell,
  employment_type: enumCell(
    ["permanent", "fixed_term", "contract", "temporary", "intern", "consultant"],
    "permanent",
  ),
  employment_status: enumCell(
    [
      "active",
      "probation",
      "suspended",
      "on_leave",
      "notice",
      "terminated",
      "retired",
      "deceased",
    ],
    "active",
  ),
  hire_date: dateCell,
  job_title: textCell,
  department_code: textCell,
  branch_code: textCell,
  notice_period_days: intCell(0, 365),
});

const qualificationsRowSchema = z.object({
  employee_number: requiredText,
  qualification_type: enumCell(
    ["degree", "diploma", "certificate", "professional", "school", "licence", "other"],
    "certificate",
  ),
  name: requiredText,
  institution: textCell,
  year_obtained: intCell(1940, 2100),
  expiry_date: dateCell,
});

const skillsRowSchema = z.object({
  employee_number: requiredText,
  skill_name: requiredText,
  proficiency: intCell(1, 5, 3),
  years_experience: decimalCell(0, 99),
});

const dependantsRowSchema = z.object({
  employee_number: requiredText,
  full_name: requiredText,
  relationship: z.string().transform((v, ctx) => {
    const t = v.trim().toLowerCase();
    if (["spouse", "child", "parent", "sibling", "other"].includes(t)) return t;
    ctx.addIssue({
      code: "custom",
      message: "must be one of: spouse, child, parent, sibling, other",
    });
    return z.NEVER;
  }),
  date_of_birth: dateCell,
  is_medical_aid_dependant: boolCell,
});

function collectZodErrors(error: z.ZodError, errors: string[]): void {
  for (const issue of error.issues) {
    const path = issue.path.join(".");
    errors.push(path ? `${path}: ${issue.message}` : issue.message);
  }
}

/* --------------------------- 1. create (upload) -------------------------- */

const createJobSchema = z.object({
  company_id: uuidSchema,
  kind: z.enum(IMPORT_KINDS, { message: "Choose what the file contains" }),
});

/** Parse the uploaded file server-side and create the job plus its rows. */
export async function createImportJobAction(
  _prev: ActionResult<{ jobId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ jobId: string }>> {
  try {
    const input = parseOrThrow(createJobSchema, formDataToObject(formData));
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.EMPLOYEES_IMPORT,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return fail("VALIDATION_ERROR", "Choose a CSV or Excel file to upload.", {
        file: ["Choose a CSV or Excel file to upload."],
      });
    }
    if (file.size > MAX_FILE_BYTES) {
      return fail("VALIDATION_ERROR", "The file is larger than 10 MB.", {
        file: ["The file is larger than 10 MB."],
      });
    }

    const fileName = file.name.toLowerCase();
    let headers: string[] = [];
    let rows: Record<string, string>[] = [];

    if (fileName.endsWith(".csv") || fileName.endsWith(".txt")) {
      const rawText = await file.text();
      // Strip a UTF-8 byte-order mark so the first header maps cleanly.
      const text =
        rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
      const result = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: true,
      });
      headers = (result.meta.fields ?? [])
        .map((h) => h.trim())
        .filter((h) => h !== "");
      rows = result.data.map((record) => {
        const out: Record<string, string> = {};
        for (const [key, value] of Object.entries(record)) {
          const trimmedKey = key.trim();
          if (trimmedKey === "") continue;
          out[trimmedKey] =
            typeof value === "string" ? value : value == null ? "" : String(value);
        }
        return out;
      });
    } else if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls")) {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        return fail("VALIDATION_ERROR", "The workbook has no sheets.", {
          file: ["The workbook has no sheets."],
        });
      }

      headers = (sheet.getRow(1).values as unknown[])
        .slice(1)
        .map((h) => cellText(h).trim())
        .filter((h) => h !== "");

      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const values = row.values as unknown[];
        const out: Record<string, string> = {};
        headers.forEach((header, index) => {
          out[header] = cellText(values[index + 1]).trim();
        });
        // A row of nothing but empty cells is padding, not data. Excel adds
        // plenty of it, and importing it produces validation errors against
        // rows the user never typed.
        if (Object.values(out).some((v) => v !== "")) rows.push(out);
      });
    } else {
      return fail("VALIDATION_ERROR", "Upload a .csv, .xlsx, or .xls file.", {
        file: ["Upload a .csv, .xlsx, or .xls file."],
      });
    }

    if (headers.length === 0 || rows.length === 0) {
      return fail(
        "VALIDATION_ERROR",
        "The file has no data rows. The first row must contain column headers.",
        { file: ["The file has no data rows."] },
      );
    }
    if (rows.length > MAX_ROWS) {
      return fail(
        "VALIDATION_ERROR",
        `The file has ${rows.length} rows — the limit is ${MAX_ROWS} per import. Split the file and import the parts separately.`,
        { file: [`Maximum ${MAX_ROWS} rows per import.`] },
      );
    }

    // Auto-map exact header matches onto the template fields.
    const template = IMPORT_TEMPLATES[input.kind];
    const mapping: Record<string, string> = {};
    for (const field of template.fields) {
      if (headers.includes(field.key)) mapping[field.key] = field.key;
    }

    const { data: jobRow, error: jobError } = await supabase
      .from("employee_import_jobs")
      .insert({
        company_id: input.company_id,
        kind: input.kind,
        file_name: file.name,
        status: "uploaded",
        column_mapping: jsonOf(mapping),
        totals: jsonOf({ rows: rows.length, valid: 0, invalid: 0, imported: 0 }),
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (jobError || !jobRow) {
      return fail("INTERNAL_ERROR", "Could not create the import job.");
    }

    const inserts = rows.map((raw, index) => ({
      job_id: jobRow.id,
      row_no: index + 1,
      raw: jsonOf(raw),
    }));
    for (let i = 0; i < inserts.length; i += CHUNK) {
      const { error } = await supabase
        .from("employee_import_rows")
        .insert(inserts.slice(i, i + CHUNK));
      if (error) {
        await supabase.from("employee_import_jobs").delete().eq("id", jobRow.id);
        return fail("INTERNAL_ERROR", "Could not store the file rows.");
      }
    }

    revalidatePath("/employees/imports");
    return ok({ jobId: jobRow.id });
  } catch (err) {
    return toActionResult(err);
  }
}

/* ----------------------------- 2. map columns ---------------------------- */

/** Save the template-field → source-header mapping chosen in step 2. */
export async function updateMappingAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const jobId = String(formData.get("job_id") ?? "");
    const { supabase, job } = await loadJob(jobId);
    if (job.status === "imported" || job.status === "cancelled") {
      return fail("CONFLICT", `This import is ${job.status} and can no longer be changed.`);
    }
    const kind = requireSupportedKind(job.kind);
    const template = IMPORT_TEMPLATES[kind];

    const mapping: Record<string, string> = {};
    const fieldErrors: Record<string, string[]> = {};
    for (const field of template.fields) {
      const value = formData.get(`map_${field.key}`);
      const header = typeof value === "string" ? value.trim() : "";
      if (header !== "") mapping[field.key] = header;
      else if (field.required) {
        fieldErrors[`map_${field.key}`] = ["Map a source column for this required field"];
      }
    }
    if (Object.keys(fieldErrors).length > 0) {
      return fail(
        "VALIDATION_ERROR",
        "Map the required columns before continuing.",
        fieldErrors,
      );
    }

    const { error } = await supabase
      .from("employee_import_jobs")
      .update({ column_mapping: jsonOf(mapping), status: "mapped" })
      .eq("id", job.id);
    if (error) return fail("INTERNAL_ERROR", "Could not save the column mapping.");

    revalidatePath("/employees/imports");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/* ------------------------------ 3. validate ------------------------------ */

async function fetchEmployeesByNumber(
  supabase: Supabase,
  companyId: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("employees")
      .select("id, employee_number")
      .eq("company_id", companyId)
      .eq("record_status", "active")
      .not("employee_number", "is", null)
      .range(from, from + pageSize - 1);
    if (error) {
      throw new AppError("INTERNAL_ERROR", "Could not load the company's employees.");
    }
    for (const employee of data ?? []) {
      if (employee.employee_number) {
        map.set(employee.employee_number.trim().toLowerCase(), employee.id);
      }
    }
    if (!data || data.length < pageSize) break;
  }
  return map;
}

/**
 * Re-derive `parsed` for every pending row from the saved mapping, run the
 * per-kind validation, and persist row statuses plus the job totals.
 * Rows already imported by an earlier partial commit are left untouched.
 */
export async function validateImportAction(
  jobId: string,
): Promise<ActionResult<ImportTotals>> {
  try {
    const { supabase, job } = await loadJob(jobId);
    if (job.status === "imported" || job.status === "cancelled") {
      return fail("CONFLICT", `This import is ${job.status} and cannot be validated.`);
    }
    const kind = requireSupportedKind(job.kind);
    const template = IMPORT_TEMPLATES[kind];
    const mapping = readMapping(job.column_mapping);
    const missing = template.fields.filter((f) => f.required && !mapping[f.key]);
    if (missing.length > 0) {
      return fail(
        "VALIDATION_ERROR",
        `Map the required column${missing.length === 1 ? "" : "s"} first: ${missing.map((m) => m.key).join(", ")}.`,
      );
    }

    const rows = await fetchAllRows(supabase, job.id);

    // Reference data, loaded once per run.
    let departmentsByCode = new Map<string, string>();
    let branchesByCode = new Map<string, string>();
    let employeesByNumber = new Map<string, string>();
    if (kind === "employees") {
      const [deptRes, branchRes] = await Promise.all([
        supabase
          .from("departments")
          .select("id, code")
          .eq("company_id", job.company_id)
          .eq("is_archived", false),
        supabase
          .from("branches")
          .select("id, code")
          .eq("company_id", job.company_id)
          .eq("is_archived", false),
      ]);
      departmentsByCode = new Map(
        (deptRes.data ?? []).map((d) => [d.code.trim().toLowerCase(), d.id]),
      );
      branchesByCode = new Map(
        (branchRes.data ?? []).map((b) => [b.code.trim().toLowerCase(), b.id]),
      );
    } else {
      employeesByNumber = await fetchEmployeesByNumber(supabase, job.company_id);
    }

    const seenNationalId = new Map<string, number>();
    const seenEmail = new Map<string, number>();
    const updates: {
      job_id: string;
      row_no: number;
      raw: Json;
      parsed: Json;
      status: string;
      errors: Json;
      employee_id: string | null;
    }[] = [];
    let valid = 0;
    let invalid = 0;
    let imported = 0;

    for (const row of rows) {
      if (row.status === "imported") {
        imported += 1;
        continue;
      }
      const raw = readRawRow(row.raw);
      const mapped: Record<string, string> = {};
      for (const field of template.fields) {
        const header = mapping[field.key];
        mapped[field.key] = header ? (raw[header] ?? "").trim() : "";
      }

      const errors: string[] = [];
      let parsed: Json = jsonOf(mapped);

      if (kind === "employees") {
        const result = employeesRowSchema.safeParse(mapped);
        if (!result.success) {
          collectZodErrors(result.error, errors);
        } else {
          const data = result.data;

          let departmentId: string | null = null;
          if (data.department_code) {
            departmentId =
              departmentsByCode.get(data.department_code.toLowerCase()) ?? null;
            if (!departmentId) {
              errors.push(
                `department_code: "${data.department_code}" does not match any department code in this company`,
              );
            }
          }
          let branchId: string | null = null;
          if (data.branch_code) {
            branchId = branchesByCode.get(data.branch_code.toLowerCase()) ?? null;
            if (!branchId) {
              errors.push(
                `branch_code: "${data.branch_code}" does not match any branch code in this company`,
              );
            }
          }

          // Within-file duplicates: the later row carries the error.
          if (data.national_id) {
            const key = data.national_id.toLowerCase();
            const firstRow = seenNationalId.get(key);
            if (firstRow !== undefined) {
              errors.push(`national_id: duplicates row ${firstRow} of this file`);
            } else {
              seenNationalId.set(key, row.row_no);
            }
          }
          if (data.personal_email) {
            const firstRow = seenEmail.get(data.personal_email);
            if (firstRow !== undefined) {
              errors.push(`personal_email: duplicates row ${firstRow} of this file`);
            } else {
              seenEmail.set(data.personal_email, row.row_no);
            }
          }

          // Database duplicates — advisory matching, never auto-merged.
          if (
            errors.length === 0 &&
            (data.national_id ||
              data.personal_email ||
              (data.first_name && data.surname && data.date_of_birth))
          ) {
            const duplicates = await findPossibleDuplicates({
              nationalId: data.national_id,
              personalEmail: data.personal_email,
              firstName: data.first_name,
              surname: data.surname,
              dateOfBirth: data.date_of_birth,
            });
            if (duplicates.length > 0) {
              const matches = duplicates
                .map(
                  (d) =>
                    `${d.full_name} (${d.employee_number ?? "no number"}; matched on ${d.matched_on.join(", ")})`,
                )
                .join("; ");
              errors.push(
                `Possible duplicate of existing employee${duplicates.length === 1 ? "" : "s"}: ${matches}. Records are never merged automatically — remove the row or amend the details.`,
              );
            }
          }

          if (errors.length === 0) {
            parsed = jsonOf({
              ...data,
              department_id: departmentId,
              branch_id: branchId,
            });
          }
        }
      } else {
        let data: Record<string, unknown> | null = null;
        if (kind === "qualifications") {
          const result = qualificationsRowSchema.safeParse(mapped);
          if (!result.success) collectZodErrors(result.error, errors);
          else data = result.data;
        } else if (kind === "skills") {
          const result = skillsRowSchema.safeParse(mapped);
          if (!result.success) collectZodErrors(result.error, errors);
          else data = result.data;
        } else {
          const result = dependantsRowSchema.safeParse(mapped);
          if (!result.success) collectZodErrors(result.error, errors);
          else data = result.data;
        }
        if (data) {
          const employeeNumber = String(data.employee_number ?? "").trim();
          const employeeId =
            employeesByNumber.get(employeeNumber.toLowerCase()) ?? null;
          if (!employeeId) {
            errors.push(
              `employee_number: "${employeeNumber}" does not match an active employee in this company`,
            );
          } else {
            parsed = jsonOf({ ...data, employee_id: employeeId });
          }
        }
      }

      const status = errors.length === 0 ? "valid" : "invalid";
      if (status === "valid") valid += 1;
      else invalid += 1;
      updates.push({
        job_id: job.id,
        row_no: row.row_no,
        raw: row.raw,
        parsed,
        status,
        errors: jsonOf(errors),
        employee_id: row.employee_id,
      });
    }

    for (let i = 0; i < updates.length; i += CHUNK) {
      const { error } = await supabase
        .from("employee_import_rows")
        .upsert(updates.slice(i, i + CHUNK), { onConflict: "job_id,row_no" });
      if (error) {
        return fail("INTERNAL_ERROR", "Could not save the validation results.");
      }
    }

    const totals: ImportTotals = { rows: rows.length, valid, invalid, imported };
    const { error: jobError } = await supabase
      .from("employee_import_jobs")
      .update({ status: "validated", totals: jsonOf(totals) })
      .eq("id", job.id);
    if (jobError) return fail("INTERNAL_ERROR", "Could not update the import job.");

    revalidatePath("/employees/imports");
    return ok(totals);
  } catch (err) {
    return toActionResult(err);
  }
}

/* ------------------------------- 4. commit ------------------------------- */

interface ParsedEmployee {
  first_name: string;
  surname: string;
  gender: string;
  date_of_birth: string | null;
  national_id: string | null;
  personal_email: string | null;
  phone: string | null;
  employment_type: string;
  employment_status: string;
  hire_date: string | null;
  job_title: string | null;
  department_id: string | null;
  branch_id: string | null;
  notice_period_days: number | null;
}

function parsedEmployee(json: Json | null): ParsedEmployee | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const o = json as Record<string, unknown>;
  if (typeof o.first_name !== "string" || typeof o.surname !== "string") return null;
  const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
  const num = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  return {
    first_name: o.first_name,
    surname: o.surname,
    gender: str(o.gender) ?? "unspecified",
    date_of_birth: str(o.date_of_birth),
    national_id: str(o.national_id),
    personal_email: str(o.personal_email),
    phone: str(o.phone),
    employment_type: str(o.employment_type) ?? "permanent",
    employment_status: str(o.employment_status) ?? "active",
    hire_date: str(o.hire_date),
    job_title: str(o.job_title),
    department_id: str(o.department_id),
    branch_id: str(o.branch_id),
    notice_period_days: num(o.notice_period_days),
  };
}

/**
 * Commit a fully valid job. Employees become draft records finalised through
 * the `finalize_employee` function (number allocation + hire history in one
 * transaction per row); child-kind rows insert against resolved employees.
 * Rows are marked 'imported' as they land, so a failed run can resume after
 * re-validation without duplicating the rows that already went in.
 */
export async function commitImportAction(
  jobId: string,
): Promise<ActionResult<{ imported: number }>> {
  try {
    const { supabase, job } = await loadJob(jobId);
    if (job.status === "imported") {
      return fail("CONFLICT", "This import has already been committed.");
    }
    if (job.status === "cancelled") {
      return fail("CONFLICT", "This import was cancelled.");
    }
    if (job.status !== "validated") {
      return fail(
        "VALIDATION_ERROR",
        "Run validation first — imports commit only from a clean validated state.",
      );
    }
    const kind = requireSupportedKind(job.kind);

    const rows = await fetchAllRows(supabase, job.id);
    const alreadyImported = rows.filter((r) => r.status === "imported").length;
    const invalidCount = rows.filter((r) => r.status === "invalid").length;
    if (invalidCount > 0) {
      return fail(
        "VALIDATION_ERROR",
        `${invalidCount} row${invalidCount === 1 ? "" : "s"} failed validation. Fix the source file and upload it again — files with invalid rows are never partially imported.`,
      );
    }
    const pending = rows.filter((r) => r.status === "valid");
    if (pending.length === 0) {
      return fail("VALIDATION_ERROR", "There are no valid rows left to import.");
    }

    let imported = 0;

    const failRow = async (
      row: EmployeeImportRowRow,
      message: string,
    ): Promise<ActionResult<{ imported: number }>> => {
      await supabase
        .from("employee_import_rows")
        .update({ status: "invalid", errors: jsonOf([message]) })
        .eq("id", row.id);
      const totals: ImportTotals = {
        rows: rows.length,
        valid: pending.length - imported - 1,
        invalid: 1,
        imported: alreadyImported + imported,
      };
      await supabase
        .from("employee_import_jobs")
        .update({ status: "failed", totals: jsonOf(totals) })
        .eq("id", job.id);
      revalidatePath("/employees/imports");
      revalidatePath("/employees");
      return fail(
        "CONFLICT",
        `Imported ${imported} of ${pending.length} row${pending.length === 1 ? "" : "s"}, then row ${row.row_no} failed: ${message} Rows already imported are kept; re-validate and re-run to continue — they will be skipped.`,
      );
    };

    for (const row of pending) {
      if (kind === "employees") {
        const parsed = parsedEmployee(row.parsed);
        if (!parsed) {
          return await failRow(row, "The row has no validated data — run validation again.");
        }

        // Insert WITHOUT returning: the employees SELECT policy resolves via
        // a STABLE definer function that cannot see the new row inside its
        // own statement snapshot, so INSERT…RETURNING is always denied.
        const employee = { id: crypto.randomUUID() };
        const { error: employeeError } = await supabase
          .from("employees")
          .insert({
            id: employee.id,
            company_id: job.company_id,
            record_status: "draft",
            first_name: parsed.first_name,
            surname: parsed.surname,
            gender: parsed.gender,
            date_of_birth: parsed.date_of_birth,
            personal_email: parsed.personal_email,
            phone: parsed.phone,
            employment_type: parsed.employment_type,
            employment_status: parsed.employment_status,
            notice_period_days: parsed.notice_period_days,
          });
        if (employeeError) {
          return await failRow(
            row,
            `Could not create the employee record (${employeeError.message}).`,
          );
        }

        const effectiveDate =
          parsed.hire_date ?? new Date().toISOString().slice(0, 10);
        let stepError: string | null = null;

        if (parsed.national_id) {
          const { error } = await supabase
            .from("employee_identity_details")
            .insert({ employee_id: employee.id, national_id: parsed.national_id });
          if (error) stepError = `Could not store the national ID (${error.message}).`;
        }
        if (!stepError) {
          const { error } = await supabase.from("employee_assignments").insert({
            employee_id: employee.id,
            company_id: job.company_id,
            department_id: parsed.department_id,
            branch_id: parsed.branch_id,
            job_title: parsed.job_title,
            assignment_type: "primary",
            effective_from: effectiveDate,
            change_reason: "Bulk import",
          });
          if (error) stepError = `Could not create the assignment (${error.message}).`;
        }
        if (!stepError) {
          const { error } = await supabase.rpc("finalize_employee", {
            p_employee_id: employee.id,
            p_effective_date: effectiveDate,
            p_reason: "Bulk import",
          });
          if (error) stepError = `Could not finalise the employee (${error.message}).`;
        }
        if (stepError) {
          // Remove the unfinalised draft so a re-run does not strand orphans.
          await supabase.from("employees").delete().eq("id", employee.id);
          return await failRow(row, stepError);
        }

        await supabase
          .from("employee_import_rows")
          .update({ status: "imported", employee_id: employee.id })
          .eq("id", row.id);
        imported += 1;
      } else {
        const parsed =
          row.parsed && typeof row.parsed === "object" && !Array.isArray(row.parsed)
            ? (row.parsed as Record<string, unknown>)
            : null;
        const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
        const num = (v: unknown) =>
          typeof v === "number" && Number.isFinite(v) ? v : null;
        const employeeId = parsed ? str(parsed.employee_id) : null;
        if (!parsed || !employeeId) {
          return await failRow(row, "The row has no validated data — run validation again.");
        }

        let insertError: { message: string; code?: string } | null = null;
        if (kind === "qualifications") {
          const { error } = await supabase.from("employee_qualifications").insert({
            employee_id: employeeId,
            qualification_type: str(parsed.qualification_type) ?? "certificate",
            name: str(parsed.name) ?? "",
            institution: str(parsed.institution),
            year_obtained: num(parsed.year_obtained),
            expiry_date: str(parsed.expiry_date),
          });
          insertError = error;
        } else if (kind === "skills") {
          const skillName = str(parsed.skill_name) ?? "";
          let { data: skill } = await supabase
            .from("skills")
            .select("id")
            .ilike("name", skillName)
            .maybeSingle();
          if (!skill) {
            const created = await supabase
              .from("skills")
              .insert({ name: skillName })
              .select("id")
              .single();
            if (created.error || !created.data) {
              return await failRow(
                row,
                `Could not create the skill "${skillName}"${created.error ? ` (${created.error.message})` : ""}.`,
              );
            }
            skill = created.data;
          }
          const { error } = await supabase.from("employee_skills").insert({
            employee_id: employeeId,
            skill_id: skill.id,
            current_level: num(parsed.proficiency) ?? 3,
            years_experience: num(parsed.years_experience),
          });
          insertError =
            error && error.code === "23505"
              ? { message: "the employee already has this skill" }
              : error;
        } else {
          const { error } = await supabase.from("dependants").insert({
            employee_id: employeeId,
            full_name: str(parsed.full_name) ?? "",
            relationship: str(parsed.relationship) ?? "other",
            date_of_birth: str(parsed.date_of_birth),
            is_medical_aid_dependant: parsed.is_medical_aid_dependant === true,
          });
          insertError = error;
        }
        if (insertError) {
          return await failRow(row, `Could not insert the record (${insertError.message}).`);
        }

        await supabase
          .from("employee_import_rows")
          .update({ status: "imported", employee_id: employeeId })
          .eq("id", row.id);
        imported += 1;
      }
    }

    const totals: ImportTotals = {
      rows: rows.length,
      valid: 0,
      invalid: 0,
      imported: alreadyImported + imported,
    };
    await supabase
      .from("employee_import_jobs")
      .update({
        status: "imported",
        finished_at: new Date().toISOString(),
        totals: jsonOf(totals),
      })
      .eq("id", job.id);

    await writeAudit({
      action: "employees.imported",
      entityType: "employee_import_jobs",
      entityId: job.id,
      companyId: job.company_id,
      newValues: { count: imported, kind },
    });

    revalidatePath("/employees");
    revalidatePath("/employees/imports");
    return ok({ imported });
  } catch (err) {
    return toActionResult(err);
  }
}

/* ---------------------------- error file, cancel ------------------------- */

/** Build a CSV of the invalid rows (row number, messages, original values). */
export async function errorFileAction(
  jobId: string,
): Promise<ActionResult<{ csv: string }>> {
  try {
    const { supabase, job } = await loadJob(jobId);
    const rows = await fetchAllRows(supabase, job.id);
    const invalidRows = rows.filter((r) => r.status === "invalid");
    if (invalidRows.length === 0) {
      return fail("NOT_FOUND", "This job has no invalid rows.");
    }

    const rawKeys: string[] = [];
    for (const row of invalidRows) {
      for (const key of Object.keys(readRawRow(row.raw))) {
        if (!rawKeys.includes(key)) rawKeys.push(key);
      }
    }
    const fields = ["row_no", "errors", ...rawKeys];
    const data = invalidRows.map((row) => {
      const raw = readRawRow(row.raw);
      return [
        String(row.row_no),
        readRowErrors(row.errors).join(" | "),
        ...rawKeys.map((key) => raw[key] ?? ""),
      ];
    });

    return ok({ csv: Papa.unparse({ fields, data }) });
  } catch (err) {
    return toActionResult(err);
  }
}

/** Cancel a job that has not been committed. */
export async function cancelImportJobAction(jobId: string): Promise<ActionResult> {
  try {
    const { supabase, job } = await loadJob(jobId);
    if (job.status === "imported") {
      return fail("CONFLICT", "This import has already been committed and cannot be cancelled.");
    }
    if (job.status === "cancelled") return ok(undefined);

    const { error } = await supabase
      .from("employee_import_jobs")
      .update({ status: "cancelled" })
      .eq("id", job.id);
    if (error) return fail("INTERNAL_ERROR", "Could not cancel the import.");

    revalidatePath("/employees/imports");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
