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
  optionalTrimmed,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

const POSITIONS_PATH = "/organisation/positions";

/** Empty strings (and missing keys) become null so optional references clear cleanly. */
const emptyToNull = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "")
    ? null
    : v;

const optionalUuidSchema = z.preprocess(emptyToNull, uuidSchema.nullable());

const titleSchema = z
  .string()
  .trim()
  .min(1, "Title is required")
  .max(150, "Title must be 150 characters or fewer");

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");

const countSchema = z
  .string()
  .trim()
  .min(1, "This field is required")
  .transform((v) => Number(v))
  .pipe(
    z
      .number()
      .int("Use a whole number")
      .min(0, "Cannot be negative")
      .max(100000, "Value is too large"),
  );

const positionFields = z.object({
  code: codeSchema,
  title: titleSchema,
  description: optionalTrimmed,
  department_id: optionalUuidSchema,
  job_family_id: optionalUuidSchema,
  job_grade_id: optionalUuidSchema,
  reports_to_position_id: optionalUuidSchema,
});

const positionCreateSchema = positionFields.extend({
  company_id: uuidSchema,
});

const positionUpdateSchema = positionFields
  .extend({ id: uuidSchema })
  .superRefine((data, ctx) => {
    if (
      data.reports_to_position_id !== null &&
      data.reports_to_position_id === data.id
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["reports_to_position_id"],
        message: "A position cannot report to itself",
      });
    }
  });

const headcountSchema = z.object({
  position_id: uuidSchema,
  effective_from: dateSchema,
  approved_count: countSchema,
  planned_count: countSchema,
  note: optionalTrimmed,
});

export async function createPositionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(positionCreateSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("positions")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        title: input.title,
        description: input.description ?? null,
        department_id: input.department_id,
        job_family_id: input.job_family_id,
        job_grade_id: input.job_grade_id,
        reports_to_position_id: input.reports_to_position_id,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail("CONFLICT", "A position with that code already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not create the position.");
    }

    await writeAudit({
      action: "position.created",
      entityType: "positions",
      entityId: data.id,
      companyId: input.company_id,
      newValues: { code: input.code.toUpperCase(), title: input.title },
    });

    revalidatePath(POSITIONS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updatePositionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(positionUpdateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("positions")
      .select("company_id, code, title")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Position not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    const { error } = await supabase
      .from("positions")
      .update({
        code: input.code.toUpperCase(),
        title: input.title,
        description: input.description ?? null,
        department_id: input.department_id,
        job_family_id: input.job_family_id,
        job_grade_id: input.job_grade_id,
        reports_to_position_id: input.reports_to_position_id,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "A position with that code already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not update the position.");
    }

    await writeAudit({
      action: "position.updated",
      entityType: "positions",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: { code: before.code, title: before.title },
      newValues: { code: input.code.toUpperCase(), title: input.title },
    });

    revalidatePath(POSITIONS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archivePositionAction(
  positionId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, positionId);
    const supabase = await getServerSupabase();

    const { data: position } = await supabase
      .from("positions")
      .select("company_id, code, title")
      .eq("id", id)
      .single();
    if (!position) return fail("NOT_FOUND", "Position not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      position.company_id,
    );

    const { error } = await supabase
      .from("positions")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the position.");

    await writeAudit({
      action: archive ? "position.archived" : "position.restored",
      entityType: "positions",
      entityId: id,
      companyId: position.company_id,
    });

    revalidatePath(POSITIONS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Record a new effective-dated headcount row for a position. Headcount is an
 * append-only history: a new row supersedes earlier rows from its effective
 * date; existing rows are never mutated.
 */
export async function setHeadcountAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(headcountSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: position } = await supabase
      .from("positions")
      .select("company_id, code, title")
      .eq("id", input.position_id)
      .single();
    if (!position) return fail("NOT_FOUND", "Position not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      position.company_id,
    );

    const { data, error } = await supabase
      .from("position_headcount")
      .insert({
        position_id: input.position_id,
        effective_from: input.effective_from,
        approved_count: input.approved_count,
        planned_count: input.planned_count,
        note: input.note ?? null,
      })
      .select("id")
      .single();

    if (error || !data) {
      return fail("INTERNAL_ERROR", "Could not record the headcount change.");
    }

    await writeAudit({
      action: "position.headcount_set",
      entityType: "position_headcount",
      entityId: data.id,
      companyId: position.company_id,
      newValues: {
        position_code: position.code,
        effective_from: input.effective_from,
        approved_count: input.approved_count,
        planned_count: input.planned_count,
      },
    });

    revalidatePath(POSITIONS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
