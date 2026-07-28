"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import {
  codeSchema,
  formDataToObject,
  nameSchema,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

function sqlFail(error: { code?: string; message?: string } | null): ActionResult<never> {
  if (error?.code === "42501") return fail("FORBIDDEN", "You are not permitted to do that.");
  if (error?.code === "23505") {
    return fail("CONFLICT", "A shift template with that code already exists.");
  }
  return fail(
    "VALIDATION_ERROR",
    error?.message?.replace(/^.*?: /, "") ?? "The request could not be processed.",
  );
}

const timeSchema = z
  .string()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/, "Use a HH:MM time");

const boundedInt = (min: number, max: number, message: string) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? undefined : Number(v)),
    z.number({ message }).int(message).min(min, message).max(max, message),
  );

const shiftTemplateFields = {
  code: codeSchema,
  name: nameSchema,
  kind: z.enum([
    "fixed",
    "rotating",
    "night",
    "split",
    "weekend",
    "on_call",
    "standby",
  ]),
  start_time: timeSchema,
  end_time: timeSchema,
  break_minutes: boundedInt(0, 480, "Break must be 0–480 minutes"),
  paid_break: z.preprocess((v) => v === "on", z.boolean()),
  grace_in_minutes: boundedInt(0, 120, "Grace must be 0–120 minutes"),
  grace_out_minutes: boundedInt(0, 120, "Grace must be 0–120 minutes"),
  overtime_after_minutes: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z
      .number({ message: "Overtime threshold must be 0–720 minutes" })
      .int("Overtime threshold must be 0–720 minutes")
      .min(0, "Overtime threshold must be 0–720 minutes")
      .max(720, "Overtime threshold must be 0–720 minutes")
      .nullable(),
  ),
};

const createShiftTemplateSchema = z.object({
  company_id: uuidSchema,
  ...shiftTemplateFields,
});

const updateShiftTemplateSchema = z.object({
  id: uuidSchema,
  ...shiftTemplateFields,
});

export async function createShiftTemplateAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(createShiftTemplateSchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.SHIFTS_MANAGE, input.company_id);
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("shift_templates")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        name: input.name,
        kind: input.kind,
        start_time: input.start_time,
        end_time: input.end_time,
        break_minutes: input.break_minutes,
        paid_break: input.paid_break,
        grace_in_minutes: input.grace_in_minutes,
        grace_out_minutes: input.grace_out_minutes,
        overtime_after_minutes: input.overtime_after_minutes,
      })
      .select("id")
      .single();
    if (error || !data) return sqlFail(error);

    await writeAudit({
      action: "shift_template.created",
      entityType: "shift_templates",
      entityId: data.id,
      companyId: input.company_id,
      newValues: {
        code: input.code.toUpperCase(),
        name: input.name,
        kind: input.kind,
        start_time: input.start_time,
        end_time: input.end_time,
      },
    });

    revalidatePath("/attendance/rosters");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateShiftTemplateAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(updateShiftTemplateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("shift_templates")
      .select("id, company_id, code, name, kind, start_time, end_time, break_minutes, paid_break, grace_in_minutes, grace_out_minutes, overtime_after_minutes")
      .eq("id", input.id)
      .maybeSingle();
    if (!before) return fail("NOT_FOUND", "Shift template not found.");

    await requirePermissionInCompany(PERMISSIONS.SHIFTS_MANAGE, before.company_id);

    const { error } = await supabase
      .from("shift_templates")
      .update({
        code: input.code.toUpperCase(),
        name: input.name,
        kind: input.kind,
        start_time: input.start_time,
        end_time: input.end_time,
        break_minutes: input.break_minutes,
        paid_break: input.paid_break,
        grace_in_minutes: input.grace_in_minutes,
        grace_out_minutes: input.grace_out_minutes,
        overtime_after_minutes: input.overtime_after_minutes,
      })
      .eq("id", input.id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "shift_template.updated",
      entityType: "shift_templates",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: {
        code: before.code,
        name: before.name,
        kind: before.kind,
        start_time: before.start_time,
        end_time: before.end_time,
        break_minutes: before.break_minutes,
        overtime_after_minutes: before.overtime_after_minutes,
      },
      newValues: {
        code: input.code.toUpperCase(),
        name: input.name,
        kind: input.kind,
        start_time: input.start_time,
        end_time: input.end_time,
        break_minutes: input.break_minutes,
        overtime_after_minutes: input.overtime_after_minutes,
      },
    });

    revalidatePath("/attendance/rosters");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveShiftTemplateAction(
  templateId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, templateId);
    const supabase = await getServerSupabase();

    const { data: template } = await supabase
      .from("shift_templates")
      .select("id, company_id, code")
      .eq("id", id)
      .maybeSingle();
    if (!template) return fail("NOT_FOUND", "Shift template not found.");

    await requirePermissionInCompany(PERMISSIONS.SHIFTS_MANAGE, template.company_id);

    const { error } = await supabase
      .from("shift_templates")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: archive ? "shift_template.archived" : "shift_template.restored",
      entityType: "shift_templates",
      entityId: id,
      companyId: template.company_id,
      newValues: { code: template.code, is_archived: archive },
    });

    revalidatePath("/attendance/rosters");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
