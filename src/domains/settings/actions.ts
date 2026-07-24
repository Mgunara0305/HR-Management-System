"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import {
  requirePermission,
  requirePermissionInCompany,
} from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import {
  formDataToObject,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";
import type { Json } from "@/lib/database/types";

const settingSchema = z.object({
  company_id: z.preprocess(
    (v) => (v === "" || v === "group" ? null : v),
    uuidSchema.nullable(),
  ),
  category: z
    .string()
    .trim()
    .min(1, "Category is required")
    .max(60)
    .regex(/^[a-z0-9_.-]+$/, "Lowercase letters, numbers, dots, dashes"),
  key: z
    .string()
    .trim()
    .min(1, "Key is required")
    .max(80)
    .regex(/^[a-z0-9_.-]+$/, "Lowercase letters, numbers, dots, dashes"),
  value: z.string().trim().min(1, "Value is required").max(5000),
  effective_from: z.iso.date({ message: "Enter a valid date" }),
  note: z
    .string()
    .trim()
    .max(500)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
});

/** Parse the raw value: valid JSON is stored as JSON, else as a string. */
function toJsonValue(raw: string): Json {
  try {
    return JSON.parse(raw) as Json;
  } catch {
    return raw;
  }
}

export async function createSettingAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(settingSchema, formDataToObject(formData));

    if (input.company_id) {
      await requirePermissionInCompany(
        PERMISSIONS.SETTINGS_MANAGE,
        input.company_id,
      );
    } else {
      await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
    }

    const supabase = await getServerSupabase();

    // Close the currently open value for the same scope+key, if any.
    let currentQuery = supabase
      .from("system_settings")
      .select("id, effective_from")
      .eq("category", input.category)
      .eq("key", input.key)
      .is("effective_to", null)
      .order("effective_from", { ascending: false })
      .limit(1);
    currentQuery = input.company_id
      ? currentQuery.eq("company_id", input.company_id)
      : currentQuery.is("company_id", null);
    const { data: current } = await currentQuery;

    const sameScope = current?.[0];

    const { data: created, error } = await supabase
      .from("system_settings")
      .insert({
        company_id: input.company_id,
        category: input.category,
        key: input.key,
        value: toJsonValue(input.value),
        effective_from: input.effective_from,
        note: input.note ?? null,
      })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "A value for this setting with the same effective date already exists.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not save the setting.");
    }

    if (sameScope && sameScope.effective_from < input.effective_from) {
      const dayBefore = new Date(input.effective_from);
      dayBefore.setDate(dayBefore.getDate() - 1);
      await supabase
        .from("system_settings")
        .update({ effective_to: dayBefore.toISOString().slice(0, 10) })
        .eq("id", sameScope.id);
    }

    await writeAudit({
      action: "setting.created",
      entityType: "system_settings",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        category: input.category,
        key: input.key,
        effective_from: input.effective_from,
      },
    });

    revalidatePath("/settings");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
