"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { AppError, fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import {
  emailSchema,
  formDataToObject,
  nameSchema,
  optionalTrimmed,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

const optionalDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.iso.date({ message: "Enter a valid date" }).nullable(),
);
const optionalEmail = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  emailSchema.nullable(),
);

/**
 * Load an employee and assert the caller may manage records in its company.
 * Shared guard for every profile-page mutation.
 */
async function requireManaged(employeeId: string) {
  parseOrThrow(uuidSchema, employeeId);
  const supabase = await getServerSupabase();
  const { data: employee } = await supabase
    .from("employees")
    .select("*")
    .eq("id", employeeId)
    .maybeSingle();
  if (!employee) throw new AppError("NOT_FOUND", "Employee not found.");
  const ctx = await requirePermissionInCompany(
    PERMISSIONS.EMPLOYEES_MANAGE,
    employee.company_id,
  );
  return { supabase, employee, ctx };
}

/* ------------------------- personal + contact edit ------------------------ */

const personalSchema = z.object({
  employee_id: uuidSchema,
  title: optionalTrimmed,
  first_name: nameSchema,
  middle_names: optionalTrimmed,
  surname: nameSchema,
  preferred_name: optionalTrimmed,
  previous_surname: optionalTrimmed,
  gender: z.enum(["male", "female", "other", "unspecified"]),
  date_of_birth: optionalDate,
  nationality: optionalTrimmed,
  marital_status: z.enum(["single", "married", "divorced", "widowed", "other", "unspecified"]),
  personal_email: optionalEmail,
  work_email: optionalEmail,
  phone: optionalTrimmed,
  alt_phone: optionalTrimmed,
});

/** Edit personal and contact details on an existing employee record. */
export async function updateEmployeePersonalAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(personalSchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);

    const next = {
      title: input.title ?? null,
      first_name: input.first_name,
      middle_names: input.middle_names ?? null,
      surname: input.surname,
      preferred_name: input.preferred_name ?? null,
      previous_surname: input.previous_surname ?? null,
      gender: input.gender,
      date_of_birth: input.date_of_birth,
      nationality: input.nationality ?? null,
      marital_status: input.marital_status,
      personal_email: input.personal_email,
      work_email: input.work_email,
      phone: input.phone ?? null,
      alt_phone: input.alt_phone ?? null,
    };

    const changed = (Object.keys(next) as (keyof typeof next)[]).filter(
      (key) => (next[key] ?? null) !== (employee[key] ?? null),
    );
    if (changed.length === 0) return ok(undefined);

    const { error } = await supabase
      .from("employees")
      .update(next)
      .eq("id", input.employee_id);
    if (error) return fail("INTERNAL_ERROR", "Could not save the changes.");

    // Field names only — never the values themselves.
    await writeAudit({
      action: "employee.updated",
      entityType: "employees",
      entityId: input.employee_id,
      companyId: employee.company_id,
      newValues: { fields: changed },
    });

    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/* -------------------------------- addresses ------------------------------- */

const addressSchema = z.object({
  employee_id: uuidSchema,
  address_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
  kind: z.enum(["residential", "postal"]),
  line1: z.string().trim().min(1, "Address line 1 is required").max(200),
  line2: optionalTrimmed,
  city: optionalTrimmed,
  province: optionalTrimmed,
  country_code: z.preprocess(
    (v) => (v === "" || v === undefined ? "ZW" : v),
    z.string().trim().length(2, "Use the 2-letter country code").toUpperCase(),
  ),
});

/** Add or edit the current address of a given kind (audited). */
export async function saveEmployeeAddressAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(addressSchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);

    // A kind has at most one current address — demote any other current row.
    let demote = supabase
      .from("employee_addresses")
      .update({ is_current: false })
      .eq("employee_id", input.employee_id)
      .eq("kind", input.kind)
      .eq("is_current", true);
    if (input.address_id) demote = demote.neq("id", input.address_id);
    await demote;

    const fields = {
      kind: input.kind,
      line1: input.line1,
      line2: input.line2 ?? null,
      city: input.city ?? null,
      province: input.province ?? null,
      country_code: input.country_code,
      is_current: true,
    };

    if (input.address_id) {
      const { error } = await supabase
        .from("employee_addresses")
        .update(fields)
        .eq("id", input.address_id)
        .eq("employee_id", input.employee_id);
      if (error) return fail("INTERNAL_ERROR", "Could not save the address.");
    } else {
      const { error } = await supabase
        .from("employee_addresses")
        .insert({ employee_id: input.employee_id, ...fields });
      if (error) return fail("INTERNAL_ERROR", "Could not add the address.");
    }

    await writeAudit({
      action: input.address_id ? "employee.address_updated" : "employee.address_added",
      entityType: "employee_addresses",
      entityId: input.address_id,
      companyId: employee.company_id,
      newValues: { kind: input.kind },
    });

    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Remove an address row (audited). */
export async function deleteEmployeeAddressAction(
  addressId: string,
  employeeId: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, addressId);
    const { supabase, employee } = await requireManaged(employeeId);

    const { data: address } = await supabase
      .from("employee_addresses")
      .select("id, kind")
      .eq("id", addressId)
      .eq("employee_id", employeeId)
      .maybeSingle();
    if (!address) return fail("NOT_FOUND", "Address not found.");

    const { error } = await supabase
      .from("employee_addresses")
      .delete()
      .eq("id", addressId)
      .eq("employee_id", employeeId);
    if (error) return fail("INTERNAL_ERROR", "Could not remove the address.");

    await writeAudit({
      action: "employee.address_removed",
      entityType: "employee_addresses",
      entityId: addressId,
      companyId: employee.company_id,
      previousValues: { kind: address.kind },
    });

    revalidatePath(`/employees/${employeeId}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/* ---------------------------- emergency contacts --------------------------- */

const contactSchema = z.object({
  employee_id: uuidSchema,
  contact_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
  full_name: nameSchema,
  relationship: z.string().trim().min(1, "Relationship is required").max(100),
  phone: z.string().trim().min(1, "Phone is required").max(50),
  alt_phone: optionalTrimmed,
  email: optionalEmail,
  is_next_of_kin: z.preprocess((v) => v === "on", z.boolean()),
  priority: z.preprocess(
    (v) => (v === "" || v === undefined ? 1 : Number(v)),
    z.number().int().min(1).max(9),
  ),
});

/** Add or edit an emergency contact (audited). */
export async function saveEmergencyContactAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(contactSchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);

    const fields = {
      full_name: input.full_name,
      relationship: input.relationship,
      phone: input.phone,
      alt_phone: input.alt_phone ?? null,
      email: input.email,
      is_next_of_kin: input.is_next_of_kin,
      priority: input.priority,
    };

    if (input.contact_id) {
      const { error } = await supabase
        .from("emergency_contacts")
        .update(fields)
        .eq("id", input.contact_id)
        .eq("employee_id", input.employee_id);
      if (error) return fail("INTERNAL_ERROR", "Could not save the contact.");
    } else {
      const { error } = await supabase
        .from("emergency_contacts")
        .insert({ employee_id: input.employee_id, ...fields });
      if (error) return fail("INTERNAL_ERROR", "Could not add the contact.");
    }

    await writeAudit({
      action: input.contact_id
        ? "employee.emergency_contact_updated"
        : "employee.emergency_contact_added",
      entityType: "emergency_contacts",
      entityId: input.contact_id,
      companyId: employee.company_id,
      newValues: { relationship: input.relationship },
    });

    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Remove an emergency contact (audited). */
export async function deleteEmergencyContactAction(
  contactId: string,
  employeeId: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, contactId);
    const { supabase, employee } = await requireManaged(employeeId);

    const { data: contact } = await supabase
      .from("emergency_contacts")
      .select("id, relationship")
      .eq("id", contactId)
      .eq("employee_id", employeeId)
      .maybeSingle();
    if (!contact) return fail("NOT_FOUND", "Contact not found.");

    const { error } = await supabase
      .from("emergency_contacts")
      .delete()
      .eq("id", contactId)
      .eq("employee_id", employeeId);
    if (error) return fail("INTERNAL_ERROR", "Could not remove the contact.");

    await writeAudit({
      action: "employee.emergency_contact_removed",
      entityType: "emergency_contacts",
      entityId: contactId,
      companyId: employee.company_id,
      previousValues: { relationship: contact.relationship },
    });

    revalidatePath(`/employees/${employeeId}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
