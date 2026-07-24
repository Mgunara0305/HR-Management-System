"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import {
  fail,
  ok,
  toActionResult,
  type ActionResult,
} from "@/lib/errors";
import {
  codeSchema,
  formDataToObject,
  nameSchema,
  optionalTrimmed,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

const GRADES_PATH = "/organisation/grades";

/** Empty strings (and missing keys) become null so optional numerics clear cleanly. */
const emptyToNull = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "")
    ? null
    : v;

const optionalMoneySchema = z.preprocess(
  emptyToNull,
  z.coerce
    .number()
    .min(0, "Cannot be negative")
    .max(999_999_999, "Value is too large")
    .nullable(),
);

const optionalNoticeDaysSchema = z.preprocess(
  emptyToNull,
  z.coerce
    .number()
    .int("Use a whole number of days")
    .min(0, "Cannot be negative")
    .max(3650, "Value is too large")
    .nullable(),
);

const optionalLeaveDaysSchema = z.preprocess(
  emptyToNull,
  z.coerce
    .number()
    .min(0, "Cannot be negative")
    .max(366, "Value is too large")
    .nullable(),
);

const levelRankSchema = z
  .string()
  .trim()
  .min(1, "Level rank is required")
  .transform((v) => Number(v))
  .pipe(
    z
      .number()
      .int("Use a whole number")
      .min(0, "Cannot be negative")
      .max(10000, "Value is too large"),
  );

const gradeFields = z.object({
  code: codeSchema,
  name: nameSchema,
  level_rank: levelRankSchema,
  min_salary: optionalMoneySchema,
  max_salary: optionalMoneySchema,
  currency_code: z
    .string()
    .trim()
    .length(3, "Use a 3-letter currency code")
    .toUpperCase(),
  notice_period_days: optionalNoticeDaysSchema,
  annual_leave_days_override: optionalLeaveDaysSchema,
});

function checkSalaryBand(
  data: { min_salary: number | null; max_salary: number | null },
  ctx: z.RefinementCtx,
) {
  if (
    data.min_salary !== null &&
    data.max_salary !== null &&
    data.min_salary > data.max_salary
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["max_salary"],
      message: "Maximum salary must be at least the minimum salary",
    });
  }
}

const gradeCreateSchema = gradeFields
  .extend({ company_id: uuidSchema })
  .superRefine(checkSalaryBand);

const gradeUpdateSchema = gradeFields
  .extend({ id: uuidSchema })
  .superRefine(checkSalaryBand);

const familyFields = z.object({
  code: codeSchema,
  name: nameSchema,
  description: optionalTrimmed,
});

const familyCreateSchema = familyFields.extend({ company_id: uuidSchema });
const familyUpdateSchema = familyFields.extend({ id: uuidSchema });

// Job grades -----------------------------------------------------------------

export async function createJobGradeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(gradeCreateSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("job_grades")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        name: input.name,
        level_rank: input.level_rank,
        min_salary: input.min_salary,
        max_salary: input.max_salary,
        currency_code: input.currency_code,
        notice_period_days: input.notice_period_days,
        annual_leave_days_override: input.annual_leave_days_override,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail("CONFLICT", "A job grade with that code already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not create the job grade.");
    }

    await writeAudit({
      action: "job_grade.created",
      entityType: "job_grades",
      entityId: data.id,
      companyId: input.company_id,
      newValues: {
        code: input.code.toUpperCase(),
        name: input.name,
        level_rank: input.level_rank,
      },
    });

    revalidatePath(GRADES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateJobGradeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(gradeUpdateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("job_grades")
      .select("company_id, code, name, level_rank")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Job grade not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    const { error } = await supabase
      .from("job_grades")
      .update({
        code: input.code.toUpperCase(),
        name: input.name,
        level_rank: input.level_rank,
        min_salary: input.min_salary,
        max_salary: input.max_salary,
        currency_code: input.currency_code,
        notice_period_days: input.notice_period_days,
        annual_leave_days_override: input.annual_leave_days_override,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "A job grade with that code already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not update the job grade.");
    }

    await writeAudit({
      action: "job_grade.updated",
      entityType: "job_grades",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: {
        code: before.code,
        name: before.name,
        level_rank: before.level_rank,
      },
      newValues: {
        code: input.code.toUpperCase(),
        name: input.name,
        level_rank: input.level_rank,
      },
    });

    revalidatePath(GRADES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveJobGradeAction(
  gradeId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, gradeId);
    const supabase = await getServerSupabase();

    const { data: grade } = await supabase
      .from("job_grades")
      .select("company_id, code, name")
      .eq("id", id)
      .single();
    if (!grade) return fail("NOT_FOUND", "Job grade not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      grade.company_id,
    );

    const { error } = await supabase
      .from("job_grades")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the job grade.");

    await writeAudit({
      action: archive ? "job_grade.archived" : "job_grade.restored",
      entityType: "job_grades",
      entityId: id,
      companyId: grade.company_id,
    });

    revalidatePath(GRADES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// Job families ----------------------------------------------------------------

export async function createJobFamilyAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(familyCreateSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("job_families")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        name: input.name,
        description: input.description ?? null,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail("CONFLICT", "A job family with that code already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not create the job family.");
    }

    await writeAudit({
      action: "job_family.created",
      entityType: "job_families",
      entityId: data.id,
      companyId: input.company_id,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(GRADES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateJobFamilyAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(familyUpdateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("job_families")
      .select("company_id, code, name")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Job family not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    const { error } = await supabase
      .from("job_families")
      .update({
        code: input.code.toUpperCase(),
        name: input.name,
        description: input.description ?? null,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "A job family with that code already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not update the job family.");
    }

    await writeAudit({
      action: "job_family.updated",
      entityType: "job_families",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: { code: before.code, name: before.name },
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(GRADES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveJobFamilyAction(
  familyId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, familyId);
    const supabase = await getServerSupabase();

    const { data: family } = await supabase
      .from("job_families")
      .select("company_id, code, name")
      .eq("id", id)
      .single();
    if (!family) return fail("NOT_FOUND", "Job family not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      family.company_id,
    );

    const { error } = await supabase
      .from("job_families")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) {
      return fail("INTERNAL_ERROR", "Could not update the job family.");
    }

    await writeAudit({
      action: archive ? "job_family.archived" : "job_family.restored",
      entityType: "job_families",
      entityId: id,
      companyId: family.company_id,
    });

    revalidatePath(GRADES_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
