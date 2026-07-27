"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import {
  emailSchema,
  formDataToObject,
  nameSchema,
  optionalTrimmed,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);
const optionalDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.iso.date({ message: "Enter a valid date" }).nullable(),
);
const optionalEmail = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  emailSchema.nullable(),
);

const draftPersonalSchema = z.object({
  company_id: uuidSchema,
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
  national_id: optionalTrimmed,
  passport_number: optionalTrimmed,
  personal_email: optionalEmail,
  work_email: optionalEmail,
  phone: optionalTrimmed,
  alt_phone: optionalTrimmed,
});

export interface PossibleDuplicate {
  id: string;
  employee_number: string | null;
  full_name: string;
  company_id: string;
  matched_on: string[];
}

/**
 * Advisory duplicate detection across the caller's visible companies.
 * Never merges — surfaces candidates for human review.
 */
export async function findPossibleDuplicates(input: {
  nationalId?: string | null;
  passportNumber?: string | null;
  personalEmail?: string | null;
  phone?: string | null;
  firstName?: string | null;
  surname?: string | null;
  dateOfBirth?: string | null;
  excludeEmployeeId?: string | null;
}): Promise<PossibleDuplicate[]> {
  const supabase = await getServerSupabase();
  const found = new Map<string, PossibleDuplicate>();

  const record = async (
    ids: { id: string }[] | null | undefined,
    reason: string,
  ) => {
    for (const { id } of ids ?? []) {
      if (input.excludeEmployeeId && id === input.excludeEmployeeId) continue;
      const existing = found.get(id);
      if (existing) {
        if (!existing.matched_on.includes(reason)) existing.matched_on.push(reason);
        continue;
      }
      const { data: emp } = await supabase
        .from("employees")
        .select("id, employee_number, first_name, surname, company_id")
        .eq("id", id)
        .single();
      if (emp) {
        found.set(id, {
          id: emp.id,
          employee_number: emp.employee_number,
          full_name: `${emp.first_name} ${emp.surname}`.trim(),
          company_id: emp.company_id,
          matched_on: [reason],
        });
      }
    }
  };

  if (input.nationalId) {
    const { data } = await supabase
      .from("employee_identity_details")
      .select("employee_id")
      .eq("national_id", input.nationalId);
    await record(data?.map((r) => ({ id: r.employee_id })), "National ID");
  }
  if (input.passportNumber) {
    const { data } = await supabase
      .from("employee_identity_details")
      .select("employee_id")
      .eq("passport_number", input.passportNumber);
    await record(data?.map((r) => ({ id: r.employee_id })), "Passport number");
  }
  if (input.personalEmail) {
    const { data } = await supabase
      .from("employees")
      .select("id")
      .eq("personal_email", input.personalEmail);
    await record(data, "Personal email");
  }
  if (input.phone) {
    const { data } = await supabase.from("employees").select("id").eq("phone", input.phone);
    await record(data, "Phone number");
  }
  if (input.firstName && input.surname && input.dateOfBirth) {
    const { data } = await supabase
      .from("employees")
      .select("id")
      .ilike("first_name", input.firstName)
      .ilike("surname", input.surname)
      .eq("date_of_birth", input.dateOfBirth);
    await record(data, "Name and date of birth");
  }

  return [...found.values()];
}

/** Step 1 of the wizard: create or update the draft's personal details. */
export async function saveDraftPersonalAction(
  _prev: (ActionResult<{ employeeId: string; duplicates: PossibleDuplicate[] }>) | undefined,
  formData: FormData,
): Promise<ActionResult<{ employeeId: string; duplicates: PossibleDuplicate[] }>> {
  try {
    const raw = formDataToObject(formData);
    const input = parseOrThrow(draftPersonalSchema, raw);
    await requirePermissionInCompany(PERMISSIONS.EMPLOYEES_MANAGE, input.company_id);
    const supabase = await getServerSupabase();

    const employeeFields = {
      company_id: input.company_id,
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

    let employeeId = raw.employee_id || null;
    if (employeeId) {
      parseOrThrow(uuidSchema, employeeId);
      const { error } = await supabase
        .from("employees")
        .update(employeeFields)
        .eq("id", employeeId)
        .eq("record_status", "draft");
      if (error) return fail("INTERNAL_ERROR", "Could not save the draft.");
    } else {
      // Insert WITHOUT returning: the employees SELECT policy resolves via a
      // STABLE definer function that cannot see the row inside its own
      // statement snapshot, so INSERT…RETURNING would always be denied.
      employeeId = crypto.randomUUID();
      const { error } = await supabase
        .from("employees")
        .insert({ ...employeeFields, id: employeeId, record_status: "draft" });
      if (error) return fail("INTERNAL_ERROR", "Could not create the draft.");
      await writeAudit({
        action: "employee.draft_created",
        entityType: "employees",
        entityId: employeeId,
        companyId: input.company_id,
      });
    }

    if (input.national_id || input.passport_number) {
      await supabase.from("employee_identity_details").upsert({
        employee_id: employeeId,
        national_id: input.national_id ?? null,
        passport_number: input.passport_number ?? null,
      });
    }

    const duplicates = await findPossibleDuplicates({
      nationalId: input.national_id,
      passportNumber: input.passport_number,
      personalEmail: input.personal_email,
      phone: input.phone,
      firstName: input.first_name,
      surname: input.surname,
      dateOfBirth: input.date_of_birth,
      excludeEmployeeId: employeeId,
    });

    revalidatePath("/employees");
    return ok({ employeeId, duplicates });
  } catch (err) {
    return toActionResult(err);
  }
}

const draftAssignmentSchema = z.object({
  employee_id: uuidSchema,
  branch_id: optionalUuid,
  division_id: optionalUuid,
  department_id: optionalUuid,
  team_id: optionalUuid,
  cost_centre_id: optionalUuid,
  location_id: optionalUuid,
  position_id: optionalUuid,
  job_grade_id: optionalUuid,
  job_title: optionalTrimmed,
  manager_employee_id: optionalUuid,
  employment_type: z.enum(["permanent", "fixed_term", "contract", "temporary", "intern", "consultant"]),
  employee_category: optionalTrimmed,
  start_date: z.iso.date({ message: "Start date is required" }),
  contract_end_date: optionalDate,
  probation_end_date: optionalDate,
  notice_period_days: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().int().min(0).max(365).nullable(),
  ),
  standard_weekly_hours: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(1).max(80).nullable(),
  ),
  remote_work_eligible: z.preprocess((v) => v === "on", z.boolean()),
});

/** Wizard organisation/contract step: replaces the draft's open assignment. */
export async function saveDraftAssignmentAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(draftAssignmentSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id, record_status")
      .eq("id", input.employee_id)
      .single();
    if (!employee) return fail("NOT_FOUND", "Draft not found.");
    await requirePermissionInCompany(PERMISSIONS.EMPLOYEES_MANAGE, employee.company_id);
    if (employee.record_status !== "draft") {
      return fail("CONFLICT", "Only draft employees can be edited here.");
    }

    await supabase
      .from("employee_assignments")
      .delete()
      .eq("employee_id", input.employee_id)
      .is("effective_to", null);

    const { error: assignError } = await supabase.from("employee_assignments").insert({
      employee_id: input.employee_id,
      company_id: employee.company_id,
      branch_id: input.branch_id,
      division_id: input.division_id,
      department_id: input.department_id,
      team_id: input.team_id,
      cost_centre_id: input.cost_centre_id,
      location_id: input.location_id,
      position_id: input.position_id,
      job_grade_id: input.job_grade_id,
      job_title: input.job_title ?? null,
      manager_employee_id: input.manager_employee_id,
      assignment_type: "primary",
      effective_from: input.start_date,
    });
    if (assignError) {
      if (assignError.code === "23514") {
        return fail("VALIDATION_ERROR", "That manager would create a circular reporting line.", {
          manager_employee_id: ["Circular reporting relationship"],
        });
      }
      return fail("INTERNAL_ERROR", "Could not save the assignment.");
    }

    await supabase
      .from("employee_contracts")
      .delete()
      .eq("employee_id", input.employee_id)
      .eq("status", "draft");
    const { error: contractError } = await supabase.from("employee_contracts").insert({
      employee_id: input.employee_id,
      company_id: employee.company_id,
      contract_type: input.employment_type,
      start_date: input.start_date,
      end_date: input.contract_end_date,
      probation_end: input.probation_end_date,
      notice_period_days: input.notice_period_days,
      status: "draft",
    });
    if (contractError) return fail("INTERNAL_ERROR", "Could not save the contract.");

    await supabase
      .from("employees")
      .update({
        employment_type: input.employment_type,
        employee_category: input.employee_category ?? null,
        current_start_date: input.start_date,
        notice_period_days: input.notice_period_days,
        standard_weekly_hours: input.standard_weekly_hours,
        remote_work_eligible: input.remote_work_eligible,
      })
      .eq("id", input.employee_id);

    revalidatePath(`/employees/new`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Finalise the draft: allocate a number, activate, open history. */
export async function finalizeEmployeeAction(
  employeeId: string,
): Promise<ActionResult<{ employeeNumber: string }>> {
  try {
    parseOrThrow(uuidSchema, employeeId);
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", employeeId)
      .single();
    if (!employee) return fail("NOT_FOUND", "Draft not found.");
    await requirePermissionInCompany(PERMISSIONS.EMPLOYEES_MANAGE, employee.company_id);

    const { data: number, error } = await supabase.rpc("finalize_employee", {
      p_employee_id: employeeId,
    });
    if (error || !number) {
      return fail(
        "VALIDATION_ERROR",
        error?.message?.includes("assignment")
          ? "Complete the organisation assignment step first."
          : "The draft could not be finalised. Check the required steps.",
      );
    }

    await supabase
      .from("employee_contracts")
      .update({ status: "active" })
      .eq("employee_id", employeeId)
      .eq("status", "draft");

    await writeAudit({
      action: "employee.created",
      entityType: "employees",
      entityId: employeeId,
      companyId: employee.company_id,
      newValues: { employee_number: number },
    });

    revalidatePath("/employees");
    return ok({ employeeNumber: number });
  } catch (err) {
    return toActionResult(err);
  }
}

/** Archive (never delete) an employee. */
export async function archiveEmployeeAction(
  employeeId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, employeeId);
    const supabase = await getServerSupabase();
    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id, record_status, employment_status")
      .eq("id", employeeId)
      .single();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.EMPLOYEES_TERMINATE,
      employee.company_id,
    );
    if (employee.record_status === "archived") {
      return fail("CONFLICT", "Employee is already archived.");
    }

    const { error } = await supabase
      .from("employees")
      .update({
        record_status: "archived",
        employment_status: "terminated",
        archived_at: new Date().toISOString(),
        archived_by: ctx.userId,
        archive_reason: reason || null,
      })
      .eq("id", employeeId);
    if (error) return fail("INTERNAL_ERROR", "Could not archive the employee.");

    await supabase
      .from("employee_assignments")
      .update({ effective_to: new Date().toISOString().slice(0, 10) })
      .eq("employee_id", employeeId)
      .is("effective_to", null);

    await writeAudit({
      action: "employee.archived",
      entityType: "employees",
      entityId: employeeId,
      companyId: employee.company_id,
      previousValues: { employment_status: employee.employment_status },
      reason,
    });

    revalidatePath("/employees");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
