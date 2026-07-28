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
const optionalYear = z.preprocess(
  (v) => (v === "" || v === undefined ? null : Number(v)),
  z.number().int().min(1940).max(2100).nullable(),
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

/* ------------------------------ qualifications ---------------------------- */

const qualificationSchema = z.object({
  employee_id: uuidSchema,
  qualification_type: z.enum([
    "degree", "diploma", "certificate", "professional", "school", "licence", "other",
  ]),
  name: nameSchema,
  institution: optionalTrimmed,
  year_obtained: optionalYear,
  grade: optionalTrimmed,
  expiry_date: optionalDate,
});

export async function addQualificationAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(qualificationSchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);
    const { error } = await supabase.from("employee_qualifications").insert({
      employee_id: input.employee_id,
      qualification_type: input.qualification_type,
      name: input.name,
      institution: input.institution ?? null,
      year_obtained: input.year_obtained,
      grade: input.grade ?? null,
      expiry_date: input.expiry_date,
    });
    if (error) return fail("INTERNAL_ERROR", "Could not add the qualification.");
    await writeAudit({
      action: "employee.qualification_added",
      entityType: "employee_qualifications",
      entityId: input.employee_id,
      companyId: employee.company_id,
      newValues: { name: input.name },
    });
    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/* ---------------------------------- skills -------------------------------- */

const skillSchema = z.object({
  employee_id: uuidSchema,
  skill_name: nameSchema,
  proficiency: z.preprocess((v) => Number(v), z.number().int().min(1).max(5)),
  years_experience: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(0).max(80).nullable(),
  ),
});

/** Find or create the catalogue skill, then link it to the employee. */
export async function addEmployeeSkillAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(skillSchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);

    let { data: skill } = await supabase
      .from("skills")
      .select("id")
      .ilike("name", input.skill_name)
      .maybeSingle();
    if (!skill) {
      const inserted = await supabase
        .from("skills")
        .insert({ name: input.skill_name })
        .select("id")
        .single();
      if (inserted.error || !inserted.data) {
        return fail("INTERNAL_ERROR", "Could not create the skill.");
      }
      skill = inserted.data;
    }

    const { error } = await supabase.from("employee_skills").insert({
      employee_id: input.employee_id,
      skill_id: skill.id,
      current_level: input.proficiency,
      years_experience: input.years_experience,
    });
    if (error) {
      if (error.code === "23505") return fail("CONFLICT", "That skill is already added.");
      return fail("INTERNAL_ERROR", "Could not add the skill.");
    }

    await writeAudit({
      action: "employee.skill_added",
      entityType: "employee_skills",
      entityId: input.employee_id,
      companyId: employee.company_id,
      newValues: { name: input.skill_name },
    });
    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/* --------------------------------- languages ------------------------------ */

const languageSchema = z.object({
  employee_id: uuidSchema,
  language: nameSchema,
  spoken_level: z.enum(["basic", "conversational", "fluent", "native"]),
  written_level: z.enum(["basic", "conversational", "fluent", "native"]),
});

export async function addEmployeeLanguageAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(languageSchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);
    const { error } = await supabase.from("employee_languages").insert({
      employee_id: input.employee_id,
      language: input.language,
      spoken_level: input.spoken_level,
      written_level: input.written_level,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That language is already recorded.");
      }
      return fail("INTERNAL_ERROR", "Could not add the language.");
    }
    await writeAudit({
      action: "employee.language_added",
      entityType: "employee_languages",
      entityId: input.employee_id,
      companyId: employee.company_id,
      newValues: { language: input.language },
    });
    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/* -------------------------------- memberships ----------------------------- */

const membershipSchema = z.object({
  employee_id: uuidSchema,
  professional_body: nameSchema,
  membership_number: optionalTrimmed,
  member_since_year: optionalYear,
  expiry_date: optionalDate,
});

export async function addMembershipAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(membershipSchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);
    const { error } = await supabase.from("professional_memberships").insert({
      employee_id: input.employee_id,
      professional_body: input.professional_body,
      membership_number: input.membership_number ?? null,
      member_since_year: input.member_since_year,
      expiry_date: input.expiry_date,
    });
    if (error) return fail("INTERNAL_ERROR", "Could not add the membership.");
    await writeAudit({
      action: "employee.membership_added",
      entityType: "professional_memberships",
      entityId: input.employee_id,
      companyId: employee.company_id,
      newValues: { professional_body: input.professional_body },
    });
    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/* ------------------------------ work experience ---------------------------- */

const experienceSchema = z
  .object({
    employee_id: uuidSchema,
    employer: nameSchema,
    job_title: nameSchema,
    start_date: optionalDate,
    end_date: optionalDate,
    responsibilities: optionalTrimmed,
    reference_name: optionalTrimmed,
    reference_phone: optionalTrimmed,
  })
  .refine(
    (v) => !v.start_date || !v.end_date || v.end_date >= v.start_date,
    { message: "End date must be on or after the start date", path: ["end_date"] },
  );

export async function addWorkExperienceAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(experienceSchema, formDataToObject(formData));
    const { supabase, employee } = await requireManaged(input.employee_id);
    const { error } = await supabase.from("work_experience").insert({
      employee_id: input.employee_id,
      employer: input.employer,
      job_title: input.job_title,
      start_date: input.start_date,
      end_date: input.end_date,
      responsibilities: input.responsibilities ?? null,
      reference_name: input.reference_name ?? null,
      reference_phone: input.reference_phone ?? null,
    });
    if (error) return fail("INTERNAL_ERROR", "Could not add the work experience.");
    await writeAudit({
      action: "employee.experience_added",
      entityType: "work_experience",
      entityId: input.employee_id,
      companyId: employee.company_id,
      newValues: { employer: input.employer },
    });
    revalidatePath(`/employees/${input.employee_id}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/* ---------------------------------- deletes -------------------------------- */

const TALENT_TABLES = {
  employee_qualifications: "employee.qualification_removed",
  employee_skills: "employee.skill_removed",
  employee_languages: "employee.language_removed",
  professional_memberships: "employee.membership_removed",
  work_experience: "employee.experience_removed",
} as const;

export type TalentTable = keyof typeof TALENT_TABLES;

/** Remove one talent row (qualification, skill, language, membership, experience). */
export async function deleteTalentRowAction(
  table: TalentTable,
  rowId: string,
  employeeId: string,
): Promise<ActionResult> {
  try {
    if (!Object.hasOwn(TALENT_TABLES, table)) {
      return fail("VALIDATION_ERROR", "Unknown talent section.");
    }
    parseOrThrow(uuidSchema, rowId);
    const { supabase, employee } = await requireManaged(employeeId);
    const { error } = await supabase
      .from(table)
      .delete()
      .eq("id", rowId)
      .eq("employee_id", employeeId);
    if (error) return fail("INTERNAL_ERROR", "Could not remove the entry.");
    await writeAudit({
      action: TALENT_TABLES[table],
      entityType: table,
      entityId: rowId,
      companyId: employee.company_id,
    });
    revalidatePath(`/employees/${employeeId}`, "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
