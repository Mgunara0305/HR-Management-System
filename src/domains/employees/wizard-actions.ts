"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { storeDocumentVersion } from "@/lib/storage/documents";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import {
  formDataToObject,
  nameSchema,
  optionalTrimmed,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

/** Loads a draft and asserts the caller may manage it. */
async function requireDraft(employeeId: string) {
  parseOrThrow(uuidSchema, employeeId);
  const supabase = await getServerSupabase();
  const { data: employee } = await supabase
    .from("employees")
    .select("id, company_id, record_status, employment_type")
    .eq("id", employeeId)
    .single();
  if (!employee) throw Object.assign(new Error("not-found"), { code: "P0002" });
  await requirePermissionInCompany(PERMISSIONS.EMPLOYEES_MANAGE, employee.company_id);
  return { supabase, employee };
}

const qualificationSchema = z.object({
  employee_id: uuidSchema,
  qualification_type: z.enum(["degree","diploma","certificate","professional","school","licence","other"]),
  name: nameSchema,
  institution: optionalTrimmed,
  year_obtained: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().int().min(1940).max(2100).nullable(),
  ),
});

export async function wizardAddQualificationAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(qualificationSchema, formDataToObject(formData));
    const { supabase } = await requireDraft(input.employee_id);
    const { error } = await supabase.from("employee_qualifications").insert({
      employee_id: input.employee_id,
      qualification_type: input.qualification_type,
      name: input.name,
      institution: input.institution ?? null,
      year_obtained: input.year_obtained,
    });
    if (error) return fail("INTERNAL_ERROR", "Could not add the qualification.");
    revalidatePath("/employees/new");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const skillSchema = z.object({
  employee_id: uuidSchema,
  skill_name: nameSchema,
  proficiency: z.preprocess((v) => Number(v), z.number().int().min(1).max(5)),
});

export async function wizardAddSkillAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(skillSchema, formDataToObject(formData));
    const { supabase } = await requireDraft(input.employee_id);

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
    });
    if (error) {
      if (error.code === "23505") return fail("CONFLICT", "That skill is already added.");
      return fail("INTERNAL_ERROR", "Could not add the skill.");
    }
    revalidatePath("/employees/new");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const dependantSchema = z.object({
  employee_id: uuidSchema,
  full_name: nameSchema,
  relationship: z.enum(["spouse","child","parent","sibling","other"]),
  date_of_birth: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.iso.date().nullable(),
  ),
  is_medical_aid_dependant: z.preprocess((v) => v === "on", z.boolean()),
});

export async function wizardAddDependantAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(dependantSchema, formDataToObject(formData));
    const { supabase } = await requireDraft(input.employee_id);
    const { error } = await supabase.from("dependants").insert({
      employee_id: input.employee_id,
      full_name: input.full_name,
      relationship: input.relationship,
      date_of_birth: input.date_of_birth,
      is_medical_aid_dependant: input.is_medical_aid_dependant,
    });
    if (error) return fail("INTERNAL_ERROR", "Could not add the dependant.");
    revalidatePath("/employees/new");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const beneficiarySchema = z.object({
  employee_id: uuidSchema,
  full_name: nameSchema,
  relationship: nameSchema,
  percentage: z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(0).max(100).nullable(),
  ),
});

export async function wizardAddBeneficiaryAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(beneficiarySchema, formDataToObject(formData));
    const { supabase } = await requireDraft(input.employee_id);
    const { error } = await supabase.from("beneficiaries").insert({
      employee_id: input.employee_id,
      full_name: input.full_name,
      relationship: input.relationship,
      percentage: input.percentage,
    });
    if (error) return fail("INTERNAL_ERROR", "Could not add the beneficiary.");
    revalidatePath("/employees/new");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function wizardRemoveRowAction(
  table: "employee_qualifications" | "employee_skills" | "dependants" | "beneficiaries",
  rowId: string,
  employeeId: string,
): Promise<ActionResult> {
  try {
    const { supabase, employee } = await requireDraft(employeeId);
    if (employee.record_status !== "draft") {
      return fail("CONFLICT", "Rows can only be removed while the record is a draft.");
    }
    const { error } = await supabase
      .from(table)
      .delete()
      .eq("id", rowId)
      .eq("employee_id", employeeId);
    if (error) return fail("INTERNAL_ERROR", "Could not remove the row.");
    revalidatePath("/employees/new");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const wizardDocumentSchema = z.object({
  employee_id: uuidSchema,
  category_id: uuidSchema,
  title: nameSchema,
});

/** Wizard step 7: upload a required/starter document for the draft. */
export async function wizardUploadDocumentAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(wizardDocumentSchema, formDataToObject(formData));
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return fail("VALIDATION_ERROR", "Choose a file to upload.", {
        file: ["Choose a file to upload."],
      });
    }
    const { supabase, employee } = await requireDraft(input.employee_id);

    const { data: doc, error } = await supabase
      .from("documents")
      .insert({
        company_id: employee.company_id,
        employee_id: input.employee_id,
        category_id: input.category_id,
        title: input.title,
      })
      .select("id")
      .single();
    if (error || !doc) return fail("INTERNAL_ERROR", "Could not create the document.");

    try {
      await storeDocumentVersion({ documentId: doc.id, file });
    } catch (storeErr) {
      await supabase.from("documents").delete().eq("id", doc.id);
      throw storeErr;
    }

    await writeAudit({
      action: "document.uploaded",
      entityType: "documents",
      entityId: doc.id,
      companyId: employee.company_id,
      newValues: { title: input.title, via: "wizard" },
    });
    revalidatePath("/employees/new");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Abandon a draft entirely (drafts only; real employees are archived). */
export async function discardDraftAction(employeeId: string): Promise<ActionResult> {
  try {
    const { supabase, employee } = await requireDraft(employeeId);
    if (employee.record_status !== "draft") {
      return fail("CONFLICT", "Only drafts can be discarded.");
    }
    const { error } = await supabase.from("employees").delete().eq("id", employeeId);
    if (error) return fail("INTERNAL_ERROR", "Could not discard the draft.");
    await writeAudit({
      action: "employee.draft_discarded",
      entityType: "employees",
      entityId: employeeId,
      companyId: employee.company_id,
    });
    revalidatePath("/employees/new");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
