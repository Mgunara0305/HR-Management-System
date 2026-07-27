"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { AppError, fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import {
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
const optionalRowId = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

async function requireManaged(employeeId: string) {
  parseOrThrow(uuidSchema, employeeId);
  const supabase = await getServerSupabase();
  const { data: employee } = await supabase
    .from("employees")
    .select("id, company_id")
    .eq("id", employeeId)
    .maybeSingle();
  if (!employee) throw new AppError("NOT_FOUND", "Employee not found.");
  await requirePermissionInCompany(PERMISSIONS.EMPLOYEES_MANAGE, employee.company_id);
  return { supabase, employee };
}

/* -------------------------------- dependants ------------------------------ */

const dependantSchema = z.object({
  employee_id: uuidSchema,
  dependant_id: optionalRowId,
  full_name: nameSchema,
  relationship: z.enum(["spouse", "child", "parent", "sibling", "other"]),
  date_of_birth: optionalDate,
  gender: z.enum(["male", "female", "other", "unspecified"]),
  is_medical_aid_dependant: z.preprocess((v) => v === "on", z.boolean()),
  note: optionalTrimmed,
});

/** Add or edit a dependant (audited). */
export async function saveDependantAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(dependantSchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);

    const fields = {
      full_name: input.full_name,
      relationship: input.relationship,
      date_of_birth: input.date_of_birth,
      gender: input.gender,
      is_medical_aid_dependant: input.is_medical_aid_dependant,
      note: input.note ?? null,
    };

    if (input.dependant_id) {
      const { error } = await supabase
        .from("dependants")
        .update(fields)
        .eq("id", input.dependant_id)
        .eq("employee_id", input.employee_id);
      if (error) return fail("INTERNAL_ERROR", "Could not save the dependant.");
    } else {
      const { error } = await supabase
        .from("dependants")
        .insert({ employee_id: input.employee_id, ...fields });
      if (error) return fail("INTERNAL_ERROR", "Could not add the dependant.");
    }

    await writeAudit({
      action: input.dependant_id ? "employee.dependant_updated" : "employee.dependant_added",
      entityType: "dependants",
      entityId: input.dependant_id,
      companyId: employee.company_id,
      newValues: { relationship: input.relationship },
    });
    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Remove a dependant (audited). */
export async function deleteDependantAction(
  dependantId: string,
  employeeId: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, dependantId);
    const { supabase, employee } = await requireManaged(employeeId);
    const { data: row } = await supabase
      .from("dependants")
      .select("id, relationship")
      .eq("id", dependantId)
      .eq("employee_id", employeeId)
      .maybeSingle();
    if (!row) return fail("NOT_FOUND", "Dependant not found.");

    const { error } = await supabase
      .from("dependants")
      .delete()
      .eq("id", dependantId)
      .eq("employee_id", employeeId);
    if (error) return fail("INTERNAL_ERROR", "Could not remove the dependant.");

    await writeAudit({
      action: "employee.dependant_removed",
      entityType: "dependants",
      entityId: dependantId,
      companyId: employee.company_id,
      previousValues: { relationship: row.relationship },
    });
    revalidatePath(`/employees/${employeeId}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/* ------------------------------- beneficiaries ----------------------------- */

const beneficiarySchema = z.object({
  employee_id: uuidSchema,
  beneficiary_id: optionalRowId,
  full_name: nameSchema,
  relationship: z.string().trim().min(1, "Relationship is required").max(100),
  date_of_birth: optionalDate,
  phone: optionalTrimmed,
  percentage: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(0).max(100).nullable(),
  ),
  benefit_type: z.preprocess(
    (v) => (v === "" || v === undefined ? "all" : v),
    z.string().trim().min(1).max(50),
  ),
});

/** Add or edit a beneficiary (audited). */
export async function saveBeneficiaryAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(beneficiarySchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);

    const fields = {
      full_name: input.full_name,
      relationship: input.relationship,
      date_of_birth: input.date_of_birth,
      phone: input.phone ?? null,
      percentage: input.percentage,
      benefit_type: input.benefit_type,
    };

    if (input.beneficiary_id) {
      const { error } = await supabase
        .from("beneficiaries")
        .update(fields)
        .eq("id", input.beneficiary_id)
        .eq("employee_id", input.employee_id);
      if (error) return fail("INTERNAL_ERROR", "Could not save the beneficiary.");
    } else {
      const { error } = await supabase
        .from("beneficiaries")
        .insert({ employee_id: input.employee_id, ...fields });
      if (error) return fail("INTERNAL_ERROR", "Could not add the beneficiary.");
    }

    await writeAudit({
      action: input.beneficiary_id
        ? "employee.beneficiary_updated"
        : "employee.beneficiary_added",
      entityType: "beneficiaries",
      entityId: input.beneficiary_id,
      companyId: employee.company_id,
      newValues: { relationship: input.relationship },
    });
    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Remove a beneficiary (audited). */
export async function deleteBeneficiaryAction(
  beneficiaryId: string,
  employeeId: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, beneficiaryId);
    const { supabase, employee } = await requireManaged(employeeId);
    const { data: row } = await supabase
      .from("beneficiaries")
      .select("id, relationship")
      .eq("id", beneficiaryId)
      .eq("employee_id", employeeId)
      .maybeSingle();
    if (!row) return fail("NOT_FOUND", "Beneficiary not found.");

    const { error } = await supabase
      .from("beneficiaries")
      .delete()
      .eq("id", beneficiaryId)
      .eq("employee_id", employeeId);
    if (error) return fail("INTERNAL_ERROR", "Could not remove the beneficiary.");

    await writeAudit({
      action: "employee.beneficiary_removed",
      entityType: "beneficiaries",
      entityId: beneficiaryId,
      companyId: employee.company_id,
      previousValues: { relationship: row.relationship },
    });
    revalidatePath(`/employees/${employeeId}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
