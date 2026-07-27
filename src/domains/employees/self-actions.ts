"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import {
  emailSchema,
  formDataToObject,
  optionalTrimmed,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

const optionalEmail = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  emailSchema.nullable(),
);

const contactFieldsSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(150, "Name must be 150 characters or fewer"),
  relationship: z
    .string()
    .trim()
    .min(1, "Relationship is required")
    .max(80, "Relationship must be 80 characters or fewer"),
  phone: z
    .string()
    .trim()
    .min(3, "Phone is required")
    .max(40, "Phone must be 40 characters or fewer"),
  alt_phone: optionalTrimmed,
  email: optionalEmail,
  is_next_of_kin: z.preprocess((v) => v === "on", z.boolean()),
  priority: z.preprocess(
    (v) => (v === "" || v === undefined ? 1 : Number(v)),
    z
      .number()
      .int("Priority must be a whole number")
      .min(1, "Priority must be between 1 and 9")
      .max(9, "Priority must be between 1 and 9"),
  ),
});

const updateContactSchema = contactFieldsSchema.extend({
  contact_id: uuidSchema,
});

type SupabaseServer = Awaited<ReturnType<typeof getServerSupabase>>;

/**
 * Resolve the caller's own employee record (id + company). Returns null for
 * accounts that are not linked to an active employee (e.g. admin-only users).
 */
async function resolveOwnEmployee(
  supabase: SupabaseServer,
): Promise<{ id: string; company_id: string } | null> {
  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) return null;
  const { data: employee } = await supabase
    .from("employees")
    .select("id, company_id")
    .eq("id", employeeId)
    .single();
  return employee ?? null;
}

/**
 * Add an emergency contact to the caller's OWN employee record. RLS allows
 * this via the emergency_contacts self policy; the action still re-derives
 * the employee id server-side so the form cannot target anyone else.
 */
export async function addEmergencyContactAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(contactFieldsSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const me = await resolveOwnEmployee(supabase);
    if (!me) {
      return fail("NOT_FOUND", "No employee record is linked to your account.");
    }

    const { data: created, error } = await supabase
      .from("emergency_contacts")
      .insert({
        employee_id: me.id,
        full_name: input.full_name,
        relationship: input.relationship,
        phone: input.phone,
        alt_phone: input.alt_phone ?? null,
        email: input.email,
        is_next_of_kin: input.is_next_of_kin,
        priority: input.priority,
      })
      .select("id")
      .single();
    if (error || !created) {
      return fail("INTERNAL_ERROR", "Could not add the emergency contact.");
    }

    await writeAudit({
      action: "employee.emergency_contact_added",
      entityType: "emergency_contacts",
      entityId: created.id,
      companyId: me.company_id,
      newValues: {
        relationship: input.relationship,
        is_next_of_kin: input.is_next_of_kin,
      },
    });

    revalidatePath("/my/profile");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Update one of the caller's OWN emergency contacts. */
export async function updateEmergencyContactAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(updateContactSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const me = await resolveOwnEmployee(supabase);
    if (!me) {
      return fail("NOT_FOUND", "No employee record is linked to your account.");
    }

    const { data: existing } = await supabase
      .from("emergency_contacts")
      .select("id, employee_id")
      .eq("id", input.contact_id)
      .single();
    if (!existing || existing.employee_id !== me.id) {
      return fail("NOT_FOUND", "Emergency contact not found.");
    }

    const { error } = await supabase
      .from("emergency_contacts")
      .update({
        full_name: input.full_name,
        relationship: input.relationship,
        phone: input.phone,
        alt_phone: input.alt_phone ?? null,
        email: input.email,
        is_next_of_kin: input.is_next_of_kin,
        priority: input.priority,
      })
      .eq("id", input.contact_id)
      .eq("employee_id", me.id);
    if (error) {
      return fail("INTERNAL_ERROR", "Could not update the emergency contact.");
    }

    await writeAudit({
      action: "employee.emergency_contact_updated",
      entityType: "emergency_contacts",
      entityId: input.contact_id,
      companyId: me.company_id,
      newValues: {
        relationship: input.relationship,
        is_next_of_kin: input.is_next_of_kin,
      },
    });

    revalidatePath("/my/profile");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Delete one of the caller's OWN emergency contacts. */
export async function deleteEmergencyContactAction(
  contactId: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, contactId);
    const supabase = await getServerSupabase();

    const me = await resolveOwnEmployee(supabase);
    if (!me) {
      return fail("NOT_FOUND", "No employee record is linked to your account.");
    }

    const { data: existing } = await supabase
      .from("emergency_contacts")
      .select("id, employee_id, relationship")
      .eq("id", contactId)
      .single();
    if (!existing || existing.employee_id !== me.id) {
      return fail("NOT_FOUND", "Emergency contact not found.");
    }

    const { error } = await supabase
      .from("emergency_contacts")
      .delete()
      .eq("id", contactId)
      .eq("employee_id", me.id);
    if (error) {
      return fail("INTERNAL_ERROR", "Could not remove the emergency contact.");
    }

    await writeAudit({
      action: "employee.emergency_contact_deleted",
      entityType: "emergency_contacts",
      entityId: contactId,
      companyId: me.company_id,
      previousValues: { relationship: existing.relationship },
    });

    revalidatePath("/my/profile");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
