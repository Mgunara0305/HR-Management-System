"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow } from "@/lib/validation";
import { NOTIFICATION_CATEGORIES } from "@/domains/profile/constants";

const profileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(150, "Name must be 150 characters or fewer"),
  phone: z
    .string()
    .trim()
    .max(30)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  timezone: z.string().trim().min(1).max(64),
});

/** Update the caller's own profile (name, phone, timezone only). */
export async function updateOwnProfileAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(profileSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: input.full_name,
        phone: input.phone ?? null,
        timezone: input.timezone,
      })
      .eq("id", ctx.userId);

    if (error) return fail("INTERNAL_ERROR", "Could not update your profile.");

    await writeAudit({
      action: "profile.updated",
      entityType: "profiles",
      entityId: ctx.userId,
      newValues: { full_name: input.full_name, timezone: input.timezone },
    });

    revalidatePath("/profile");
    revalidatePath("/", "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Save the caller's per-category notification channel preferences. */
export async function saveNotificationPreferencesAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();

    const rows = NOTIFICATION_CATEGORIES.map((category) => ({
      user_id: ctx.userId,
      category,
      in_app: formData.get(`${category}.in_app`) === "on",
      email: formData.get(`${category}.email`) === "on",
    }));

    const { error } = await supabase
      .from("notification_preferences")
      .upsert(rows, { onConflict: "user_id,category" });

    if (error) {
      return fail("INTERNAL_ERROR", "Could not save your preferences.");
    }

    revalidatePath("/profile");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
