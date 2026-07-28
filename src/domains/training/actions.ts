"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import {
  getAccessContext,
  requirePermission,
  requirePermissionInCompany,
} from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";

/**
 * Training and skills writes (TRN-001).
 *
 * Everything here follows the same shape: validate, check the permission the
 * database also enforces, write through RLS as the signed-in user, record an
 * audit entry, and revalidate the affected pages. Two things are deliberately
 * *not* done in TypeScript:
 *
 *   * Session capacity — the `trg_training_enrolments_capacity` trigger raises
 *     with the places taken. We surface that message and let the caller offer
 *     the waitlist instead of re-deriving the count here, where it would race.
 *   * Skill uplift on a pass — `trg_training_enrolments_skills` raises the
 *     employee's level for every skill the course teaches. Recording the result
 *     is enough; the matrix is re-read afterwards.
 */

const TRAINING_PATH = "/training";
const SKILLS_PATH = "/training/skills";
const MY_TRAINING_PATH = "/my/training";

/** SQL raises carry user-safe messages; surface them faithfully. */
function sqlFail(error: { code?: string; message?: string } | null): ActionResult<never> {
  if (error?.code === "42501") {
    return fail("FORBIDDEN", error.message?.replace(/^.*?: /, "") ?? "Not permitted.");
  }
  if (error?.code === "23505") {
    return fail("CONFLICT", "That record already exists.");
  }
  return fail(
    "VALIDATION_ERROR",
    error?.message?.replace(/^.*?: /, "") ?? "The request could not be processed.",
  );
}

/**
 * Enrolment writes have two failures worth naming: the capacity guard (22000,
 * raised with "This session is full (n of m places taken). Waitlist instead.")
 * and the one-enrolment-per-employee unique index. Both come back as CONFLICT
 * so the dialog can offer the waitlist rather than repeat the same attempt.
 */
function enrolmentFail(
  error: { code?: string; message?: string } | null,
): ActionResult<never> {
  if (error?.code === "22000") {
    return fail("CONFLICT", error.message?.replace(/^.*?: /, "") ?? "This session is full.");
  }
  if (error?.code === "23505") {
    return fail("CONFLICT", "That employee is already on this session.");
  }
  return sqlFail(error);
}

// Shared field helpers --------------------------------------------------------

const checkbox = z.preprocess((v) => v === "on", z.boolean());

const requiredNumber = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? undefined : Number(v)),
    z.number().min(min).max(max),
  );

const requiredInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? undefined : Number(v)),
    z.number().int().min(min).max(max),
  );

const optionalNumber = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(min).max(max).nullable(),
  );

const optionalInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().int().min(min).max(max).nullable(),
  );

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(max).nullable(),
  );

const optionalDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.iso.date({ message: "Enter a valid date" }).nullable(),
);

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

/** "" means the group-wide catalogue (company_id null). */
const scopeCompanyId = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

const optionalCode = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z
    .string()
    .trim()
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, "Use only letters, numbers, hyphens, and underscores")
    .toUpperCase()
    .nullable(),
);

const requiredCode = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters")
  .max(30, "Use 30 characters or fewer")
  .regex(/^[A-Za-z0-9_-]+$/, "Use only letters, numbers, hyphens, and underscores")
  .toUpperCase();

const optionalCurrency = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z
    .string()
    .trim()
    .length(3, "Use a three-letter currency code")
    .regex(/^[A-Za-z]{3}$/, "Use a three-letter currency code")
    .toUpperCase()
    .nullable(),
);

const currencyField = z
  .string()
  .trim()
  .length(3, "Use a three-letter currency code")
  .regex(/^[A-Za-z]{3}$/, "Use a three-letter currency code")
  .toUpperCase();

/** Group-scoped catalogue rows need the plain permission; company rows the scoped one. */
async function requireManage(companyId: string | null) {
  return companyId
    ? requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, companyId)
    : requirePermission(PERMISSIONS.TRAINING_MANAGE);
}

/** The company a session belongs to, used to authorise every enrolment write. */
async function sessionCompany(
  sessionId: string,
): Promise<{ id: string; company_id: string; course_id: string } | null> {
  const supabase = await getServerSupabase();
  const { data } = await supabase
    .from("training_sessions")
    .select("id, company_id, course_id")
    .eq("id", sessionId)
    .maybeSingle();
  return data ?? null;
}

// ---------------------------------------------------------------------------
// Skills catalogue
// ---------------------------------------------------------------------------
//
// One catalogue, shared with the Phase 2 employee talent tab. `code` is
// optional so an entry can be created by name alone, and proficiency lives on
// a configurable rating scale rather than a fixed 1..5.

const skillFields = {
  code: optionalCode,
  name: z.string().trim().min(2, "Enter a skill name").max(150),
  description: optionalText(500),
  category: optionalText(60),
  rating_scale_id: optionalUuid,
  is_certifiable: checkbox,
  expires_after_months: optionalInt(1, 600),
};

const createSkillSchema = z.object({
  company_id: scopeCompanyId,
  ...skillFields,
});

export async function createSkillAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(createSkillSchema, formDataToObject(formData));
    await requireManage(input.company_id);
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("skills")
      .insert({
        company_id: input.company_id,
        code: input.code,
        name: input.name,
        description: input.description,
        category: input.category,
        rating_scale_id: input.rating_scale_id,
        is_certifiable: input.is_certifiable,
        expires_after_months: input.expires_after_months,
      })
      .select("id")
      .single();
    if (error || !created) {
      if (error?.code === "23505") {
        return fail("CONFLICT", "A skill with that name or code already exists in this scope.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "training.skill_created",
      entityType: "skills",
      entityId: created.id,
      companyId: input.company_id,
      newValues: { name: input.name, code: input.code, category: input.category },
    });
    revalidatePath(SKILLS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const updateSkillSchema = z.object({
  skill_id: uuidSchema,
  ...skillFields,
  is_archived: checkbox,
});

export async function updateSkillAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(updateSkillSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: existing } = await supabase
      .from("skills")
      .select("id, company_id, name, code, is_archived")
      .eq("id", input.skill_id)
      .maybeSingle();
    if (!existing) return fail("NOT_FOUND", "Skill not found.");
    // The scope is not editable: moving a skill between companies would move
    // every employee record hanging off it.
    await requireManage(existing.company_id);

    const { error } = await supabase
      .from("skills")
      .update({
        code: input.code,
        name: input.name,
        description: input.description,
        category: input.category,
        rating_scale_id: input.rating_scale_id,
        is_certifiable: input.is_certifiable,
        expires_after_months: input.expires_after_months,
        is_archived: input.is_archived,
      })
      .eq("id", input.skill_id);
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "A skill with that name or code already exists in this scope.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "training.skill_updated",
      entityType: "skills",
      entityId: input.skill_id,
      companyId: existing.company_id,
      previousValues: { name: existing.name, code: existing.code, is_archived: existing.is_archived },
      newValues: { name: input.name, code: input.code, is_archived: input.is_archived },
    });
    revalidatePath(SKILLS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Role skill requirements
// ---------------------------------------------------------------------------
//
// A requirement is what makes a gap a difference between two recorded facts.
// It must attach to at least one of position, grade, or department, otherwise
// analyse_skill_gaps can never match it to anybody.

const requirementFields = {
  skill_id: uuidSchema,
  position_id: optionalUuid,
  grade_id: optionalUuid,
  department_id: optionalUuid,
  required_level: requiredNumber(0, 9999),
  is_mandatory: checkbox,
};

function requirementScopeError(input: {
  position_id: string | null;
  grade_id: string | null;
  department_id: string | null;
}): ActionResult | null {
  if (input.position_id || input.grade_id || input.department_id) return null;
  return fail(
    "VALIDATION_ERROR",
    "Attach the requirement to a position, a grade, or a department — otherwise it applies to nobody.",
    { position_id: ["Choose a position, grade, or department."] },
  );
}

const createRequirementSchema = z.object({
  company_id: uuidSchema,
  ...requirementFields,
});

export async function createRoleSkillRequirementAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(createRequirementSchema, formDataToObject(formData));
    const scopeError = requirementScopeError(input);
    if (scopeError) return scopeError;
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, input.company_id);
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("role_skill_requirements")
      .insert({
        company_id: input.company_id,
        skill_id: input.skill_id,
        position_id: input.position_id,
        grade_id: input.grade_id,
        department_id: input.department_id,
        required_level: input.required_level,
        is_mandatory: input.is_mandatory,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "training.role_requirement_created",
      entityType: "role_skill_requirements",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        skill_id: input.skill_id,
        required_level: input.required_level,
        is_mandatory: input.is_mandatory,
      },
    });
    revalidatePath(SKILLS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const updateRequirementSchema = z.object({
  requirement_id: uuidSchema,
  ...requirementFields,
});

export async function updateRoleSkillRequirementAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(updateRequirementSchema, formDataToObject(formData));
    const scopeError = requirementScopeError(input);
    if (scopeError) return scopeError;
    const supabase = await getServerSupabase();

    const { data: existing } = await supabase
      .from("role_skill_requirements")
      .select("id, company_id, required_level, is_mandatory")
      .eq("id", input.requirement_id)
      .maybeSingle();
    if (!existing) return fail("NOT_FOUND", "Requirement not found.");
    if (!existing.company_id) {
      return fail("VALIDATION_ERROR", "This requirement has no company and cannot be edited here.");
    }
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, existing.company_id);

    const { error } = await supabase
      .from("role_skill_requirements")
      .update({
        skill_id: input.skill_id,
        position_id: input.position_id,
        grade_id: input.grade_id,
        department_id: input.department_id,
        required_level: input.required_level,
        is_mandatory: input.is_mandatory,
      })
      .eq("id", input.requirement_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "training.role_requirement_updated",
      entityType: "role_skill_requirements",
      entityId: input.requirement_id,
      companyId: existing.company_id,
      previousValues: {
        required_level: existing.required_level,
        is_mandatory: existing.is_mandatory,
      },
      newValues: {
        skill_id: input.skill_id,
        required_level: input.required_level,
        is_mandatory: input.is_mandatory,
      },
    });
    revalidatePath(SKILLS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

const providerFields = {
  name: z.string().trim().min(2, "Enter the provider name").max(150),
  contact_name: optionalText(120),
  contact_email: z.preprocess(
    (v) => (v === "" || v === undefined ? null : String(v).trim().toLowerCase()),
    z.email({ message: "Enter a valid email address" }).nullable(),
  ),
  contact_phone: optionalText(40),
  is_accredited: checkbox,
  accreditation_body: optionalText(150),
  notes: optionalText(500),
};

const createProviderSchema = z.object({
  company_id: scopeCompanyId,
  ...providerFields,
});

export async function createTrainingProviderAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(createProviderSchema, formDataToObject(formData));
    await requireManage(input.company_id);
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("training_providers")
      .insert({
        company_id: input.company_id,
        name: input.name,
        contact_name: input.contact_name,
        contact_email: input.contact_email,
        contact_phone: input.contact_phone,
        is_accredited: input.is_accredited,
        accreditation_body: input.accreditation_body,
        notes: input.notes,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "training.provider_created",
      entityType: "training_providers",
      entityId: created.id,
      companyId: input.company_id,
      newValues: { name: input.name, is_accredited: input.is_accredited },
    });
    revalidatePath(TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const updateProviderSchema = z.object({
  provider_id: uuidSchema,
  ...providerFields,
  is_archived: checkbox,
});

export async function updateTrainingProviderAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(updateProviderSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: existing } = await supabase
      .from("training_providers")
      .select("id, company_id, name, is_archived")
      .eq("id", input.provider_id)
      .maybeSingle();
    if (!existing) return fail("NOT_FOUND", "Provider not found.");
    await requireManage(existing.company_id);

    const { error } = await supabase
      .from("training_providers")
      .update({
        name: input.name,
        contact_name: input.contact_name,
        contact_email: input.contact_email,
        contact_phone: input.contact_phone,
        is_accredited: input.is_accredited,
        accreditation_body: input.accreditation_body,
        notes: input.notes,
        is_archived: input.is_archived,
      })
      .eq("id", input.provider_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "training.provider_updated",
      entityType: "training_providers",
      entityId: input.provider_id,
      companyId: existing.company_id,
      previousValues: { name: existing.name, is_archived: existing.is_archived },
      newValues: { name: input.name, is_archived: input.is_archived },
    });
    revalidatePath(TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Courses and the skills they teach
// ---------------------------------------------------------------------------

const DELIVERY_MODES = [
  "classroom",
  "online",
  "blended",
  "on_the_job",
  "coaching",
  "conference",
] as const;

const courseFields = {
  provider_id: optionalUuid,
  title: z.string().trim().min(3, "Enter a course title").max(200),
  description: optionalText(1000),
  delivery_mode: z.enum(DELIVERY_MODES),
  duration_hours: optionalNumber(0, 9999),
  cost_per_participant: optionalNumber(0, 100_000_000),
  currency_code: optionalCurrency,
  is_certifiable: checkbox,
  certificate_valid_months: optionalInt(1, 600),
  is_mandatory: checkbox,
};

const createCourseSchema = z.object({
  company_id: scopeCompanyId,
  code: requiredCode,
  ...courseFields,
});

export async function createTrainingCourseAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(createCourseSchema, formDataToObject(formData));
    await requireManage(input.company_id);
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("training_courses")
      .insert({
        company_id: input.company_id,
        provider_id: input.provider_id,
        code: input.code,
        title: input.title,
        description: input.description,
        delivery_mode: input.delivery_mode,
        duration_hours: input.duration_hours,
        cost_per_participant: input.cost_per_participant,
        currency_code: input.currency_code,
        is_certifiable: input.is_certifiable,
        certificate_valid_months: input.certificate_valid_months,
        is_mandatory: input.is_mandatory,
      })
      .select("id")
      .single();
    if (error || !created) {
      if (error?.code === "23505") {
        return fail("CONFLICT", "That course code is already in use for this scope.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "training.course_created",
      entityType: "training_courses",
      entityId: created.id,
      companyId: input.company_id,
      newValues: { code: input.code, title: input.title, delivery_mode: input.delivery_mode },
    });
    revalidatePath(TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const updateCourseSchema = z.object({
  course_id: uuidSchema,
  ...courseFields,
  is_archived: checkbox,
});

export async function updateTrainingCourseAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(updateCourseSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: existing } = await supabase
      .from("training_courses")
      .select("id, company_id, code, title, is_archived")
      .eq("id", input.course_id)
      .maybeSingle();
    if (!existing) return fail("NOT_FOUND", "Course not found.");
    await requireManage(existing.company_id);

    const { error } = await supabase
      .from("training_courses")
      .update({
        provider_id: input.provider_id,
        title: input.title,
        description: input.description,
        delivery_mode: input.delivery_mode,
        duration_hours: input.duration_hours,
        cost_per_participant: input.cost_per_participant,
        currency_code: input.currency_code,
        is_certifiable: input.is_certifiable,
        certificate_valid_months: input.certificate_valid_months,
        is_mandatory: input.is_mandatory,
        is_archived: input.is_archived,
      })
      .eq("id", input.course_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "training.course_updated",
      entityType: "training_courses",
      entityId: input.course_id,
      companyId: existing.company_id,
      previousValues: { title: existing.title, is_archived: existing.is_archived },
      newValues: { title: input.title, is_archived: input.is_archived },
    });
    revalidatePath(TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const courseSkillSchema = z.object({
  course_id: uuidSchema,
  skill_id: uuidSchema,
  // The level a pass on this course evidences. Without it the skill trigger has
  // nothing to raise the employee to, so it is required here.
  target_level: requiredNumber(0, 9999),
});

export async function linkCourseSkillAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(courseSkillSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: course } = await supabase
      .from("training_courses")
      .select("id, company_id, code")
      .eq("id", input.course_id)
      .maybeSingle();
    if (!course) return fail("NOT_FOUND", "Course not found.");
    await requireManage(course.company_id);

    const { error } = await supabase
      .from("training_course_skills")
      .upsert(
        {
          course_id: input.course_id,
          skill_id: input.skill_id,
          target_level: input.target_level,
        },
        { onConflict: "course_id,skill_id" },
      );
    if (error) return sqlFail(error);

    await writeAudit({
      action: "training.course_skill_linked",
      entityType: "training_course_skills",
      entityId: input.course_id,
      companyId: course.company_id,
      newValues: { skill_id: input.skill_id, target_level: input.target_level },
    });
    revalidatePath(TRAINING_PATH);
    revalidatePath(SKILLS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function unlinkCourseSkillAction(linkId: string): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, linkId);
    const supabase = await getServerSupabase();

    const { data: link } = await supabase
      .from("training_course_skills")
      .select("id, course_id, skill_id")
      .eq("id", linkId)
      .maybeSingle();
    if (!link) return fail("NOT_FOUND", "Link not found.");

    const { data: course } = await supabase
      .from("training_courses")
      .select("id, company_id")
      .eq("id", link.course_id)
      .maybeSingle();
    if (!course) return fail("NOT_FOUND", "Course not found.");
    await requireManage(course.company_id);

    const { error } = await supabase
      .from("training_course_skills")
      .delete()
      .eq("id", linkId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "training.course_skill_unlinked",
      entityType: "training_course_skills",
      entityId: link.course_id,
      companyId: course.company_id,
      previousValues: { skill_id: link.skill_id },
    });
    revalidatePath(TRAINING_PATH);
    revalidatePath(SKILLS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Budgets
// ---------------------------------------------------------------------------
//
// Budgets are financial: the RLS on training_budgets requires training.manage
// to read as well as write, so figures never reach an ordinary employee.

const createBudgetSchema = z.object({
  company_id: uuidSchema,
  department_id: optionalUuid,
  financial_year: requiredInt(2000, 2100),
  budget_amount: requiredNumber(0, 1_000_000_000),
  currency_code: currencyField,
  notes: optionalText(300),
});

export async function createTrainingBudgetAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(createBudgetSchema, formDataToObject(formData));
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.TRAINING_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("training_budgets")
      .insert({
        company_id: input.company_id,
        department_id: input.department_id,
        financial_year: input.financial_year,
        budget_amount: input.budget_amount,
        currency_code: input.currency_code,
        notes: input.notes,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) {
      if (error?.code === "23505") {
        return fail(
          "CONFLICT",
          "A budget already exists for that department and financial year.",
        );
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "training.budget_created",
      entityType: "training_budgets",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        financial_year: input.financial_year,
        budget_amount: input.budget_amount,
        currency_code: input.currency_code,
      },
    });
    revalidatePath(TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const updateBudgetSchema = z.object({
  budget_id: uuidSchema,
  budget_amount: requiredNumber(0, 1_000_000_000),
  committed_amount: requiredNumber(0, 1_000_000_000),
  spent_amount: requiredNumber(0, 1_000_000_000),
  notes: optionalText(300),
});

export async function updateTrainingBudgetAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(updateBudgetSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: existing } = await supabase
      .from("training_budgets")
      .select("id, company_id, budget_amount, committed_amount, spent_amount")
      .eq("id", input.budget_id)
      .maybeSingle();
    if (!existing) return fail("NOT_FOUND", "Budget not found.");
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.TRAINING_MANAGE,
      existing.company_id,
    );

    const { error } = await supabase
      .from("training_budgets")
      .update({
        budget_amount: input.budget_amount,
        committed_amount: input.committed_amount,
        spent_amount: input.spent_amount,
        notes: input.notes,
        updated_by: ctx.userId,
      })
      .eq("id", input.budget_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "training.budget_updated",
      entityType: "training_budgets",
      entityId: input.budget_id,
      companyId: existing.company_id,
      previousValues: {
        budget_amount: existing.budget_amount,
        committed_amount: existing.committed_amount,
        spent_amount: existing.spent_amount,
      },
      newValues: {
        budget_amount: input.budget_amount,
        committed_amount: input.committed_amount,
        spent_amount: input.spent_amount,
      },
    });
    revalidatePath(TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Training plans
// ---------------------------------------------------------------------------

const PLAN_SOURCES = [
  "gap_analysis",
  "performance_review",
  "improvement_plan",
  "succession",
  "statutory",
  "request",
  "other",
] as const;

const createPlanSchema = z.object({
  company_id: uuidSchema,
  employee_id: optionalUuid,
  department_id: optionalUuid,
  financial_year: requiredInt(2000, 2100),
  title: z.string().trim().min(3, "Give the plan a title").max(200),
  rationale: optionalText(1000),
  source: z.enum(PLAN_SOURCES),
  estimated_cost: optionalNumber(0, 100_000_000),
  currency_code: optionalCurrency,
});

export async function createTrainingPlanAction(
  _prev: ActionResult<{ planId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ planId: string }>> {
  try {
    const input = parseOrThrow(createPlanSchema, formDataToObject(formData));
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.TRAINING_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("training_plans")
      .insert({
        company_id: input.company_id,
        employee_id: input.employee_id,
        department_id: input.department_id,
        financial_year: input.financial_year,
        title: input.title,
        rationale: input.rationale,
        source: input.source,
        estimated_cost: input.estimated_cost,
        currency_code: input.currency_code,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "training.plan_created",
      entityType: "training_plans",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        title: input.title,
        source: input.source,
        financial_year: input.financial_year,
      },
    });
    revalidatePath(TRAINING_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok({ planId: created.id });
  } catch (err) {
    return toActionResult(err);
  }
}

const planItemSchema = z.object({
  plan_id: uuidSchema,
  course_id: optionalUuid,
  skill_id: optionalUuid,
  description: optionalText(300),
  target_quarter: optionalText(10),
  estimated_cost: optionalNumber(0, 100_000_000),
  priority: z.enum(["low", "medium", "high", "critical"]),
});

export async function addTrainingPlanItemAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(planItemSchema, formDataToObject(formData));
    if (!input.course_id && !input.skill_id && !input.description) {
      return fail(
        "VALIDATION_ERROR",
        "Say what the item is: choose a course, a skill, or write a description.",
        { description: ["Choose a course or skill, or describe the item."] },
      );
    }
    const supabase = await getServerSupabase();

    const { data: plan } = await supabase
      .from("training_plans")
      .select("id, company_id, status, title")
      .eq("id", input.plan_id)
      .maybeSingle();
    if (!plan) return fail("NOT_FOUND", "Training plan not found.");
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, plan.company_id);
    if (plan.status !== "draft" && plan.status !== "submitted") {
      return fail(
        "CONFLICT",
        `Items can only be added while a plan is in draft or submitted; this one is ${plan.status}.`,
      );
    }

    const { data: created, error } = await supabase
      .from("training_plan_items")
      .insert({
        plan_id: input.plan_id,
        course_id: input.course_id,
        skill_id: input.skill_id,
        description: input.description,
        target_quarter: input.target_quarter,
        estimated_cost: input.estimated_cost,
        priority: input.priority,
      })
      .select("id")
      .single();
    if (error || !created) return sqlFail(error);

    await writeAudit({
      action: "training.plan_item_added",
      entityType: "training_plan_items",
      entityId: created.id,
      companyId: plan.company_id,
      newValues: { plan_id: input.plan_id, priority: input.priority },
    });
    revalidatePath(TRAINING_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Approve or reject a plan. A rejection carries a reason, because the person
 * whose development is being declined is entitled to know why.
 */
export async function decideTrainingPlanAction(
  planId: string,
  decision: "approve" | "reject",
  note?: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, planId);
    const trimmed = note?.trim() ?? "";
    if (decision === "reject" && trimmed.length < 10) {
      return fail(
        "VALIDATION_ERROR",
        "Rejecting a plan requires a reason of at least 10 characters.",
      );
    }
    const supabase = await getServerSupabase();

    const { data: plan } = await supabase
      .from("training_plans")
      .select("id, company_id, status, title")
      .eq("id", planId)
      .maybeSingle();
    if (!plan) return fail("NOT_FOUND", "Training plan not found.");
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, plan.company_id);
    if (plan.status === "approved" || plan.status === "rejected") {
      return fail("CONFLICT", `This plan has already been ${plan.status}.`);
    }
    if (plan.status === "completed" || plan.status === "cancelled") {
      return fail("CONFLICT", `A ${plan.status} plan cannot be decided.`);
    }

    const { error } = await supabase
      .from("training_plans")
      .update({
        status: decision === "approve" ? "approved" : "rejected",
        approved_by: ctx.userId,
        approved_at: new Date().toISOString(),
        decision_note: trimmed === "" ? null : trimmed,
        updated_by: ctx.userId,
      })
      .eq("id", planId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: decision === "approve" ? "training.plan_approved" : "training.plan_rejected",
      entityType: "training_plans",
      entityId: planId,
      companyId: plan.company_id,
      previousValues: { status: plan.status },
      newValues: { status: decision === "approve" ? "approved" : "rejected" },
      reason: trimmed === "" ? null : trimmed,
    });
    revalidatePath(TRAINING_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

const sessionSchema = z.object({
  company_id: uuidSchema,
  course_id: uuidSchema,
  provider_id: optionalUuid,
  reference: optionalText(60),
  // Sent as a UTC ISO string by the dialog, which converts from the browser's
  // own zone — the server's zone is not the user's and must not decide this.
  starts_at: z.iso.datetime({ message: "Enter a valid start date and time" }),
  ends_at: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.iso.datetime({ message: "Enter a valid end date and time" }).nullable(),
  ),
  location: optionalText(200),
  trainer_name: optionalText(150),
  max_participants: optionalInt(1, 10_000),
  cost_total: optionalNumber(0, 100_000_000),
  currency_code: optionalCurrency,
  budget_id: optionalUuid,
});

export async function scheduleTrainingSessionAction(
  _prev: ActionResult<{ sessionId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ sessionId: string }>> {
  try {
    const input = parseOrThrow(sessionSchema, formDataToObject(formData));
    if (input.ends_at && input.ends_at < input.starts_at) {
      return fail("VALIDATION_ERROR", "The session cannot end before it starts.", {
        ends_at: ["The end must fall on or after the start."],
      });
    }
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.TRAINING_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data: created, error } = await supabase
      .from("training_sessions")
      .insert({
        company_id: input.company_id,
        course_id: input.course_id,
        provider_id: input.provider_id,
        reference: input.reference,
        starts_at: input.starts_at,
        ends_at: input.ends_at,
        location: input.location,
        trainer_name: input.trainer_name,
        max_participants: input.max_participants,
        cost_total: input.cost_total,
        currency_code: input.currency_code,
        budget_id: input.budget_id,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) {
      if (error?.code === "23505") {
        return fail("CONFLICT", "That session reference is already used in this company.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "training.session_scheduled",
      entityType: "training_sessions",
      entityId: created.id,
      companyId: input.company_id,
      newValues: {
        course_id: input.course_id,
        starts_at: input.starts_at,
        max_participants: input.max_participants,
      },
    });
    revalidatePath(TRAINING_PATH);
    return ok({ sessionId: created.id });
  } catch (err) {
    return toActionResult(err);
  }
}

const SESSION_STATUSES = [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
  "postponed",
] as const;

export async function setSessionStatusAction(
  sessionId: string,
  status: (typeof SESSION_STATUSES)[number],
  reason?: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, sessionId);
    parseOrThrow(z.enum(SESSION_STATUSES), status);
    const trimmed = reason?.trim() ?? "";
    if (status === "cancelled" && trimmed.length < 5) {
      return fail("VALIDATION_ERROR", "Say why the session is being cancelled.");
    }

    const session = await sessionCompany(sessionId);
    if (!session) return fail("NOT_FOUND", "Session not found.");
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, session.company_id);

    const supabase = await getServerSupabase();
    const { error } = await supabase
      .from("training_sessions")
      .update({
        status,
        cancellation_reason: status === "cancelled" ? trimmed : null,
        updated_by: ctx.userId,
      })
      .eq("id", sessionId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "training.session_status_changed",
      entityType: "training_sessions",
      entityId: sessionId,
      companyId: session.company_id,
      newValues: { status },
      reason: trimmed === "" ? null : trimmed,
    });
    revalidatePath(TRAINING_PATH);
    revalidatePath(`/training/sessions/${sessionId}`);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Enrolments: nominate, confirm, withdraw
// ---------------------------------------------------------------------------

/**
 * Nominate an employee onto a session. `waitlisted` bypasses the capacity
 * guard by design — it is the status the guard tells the caller to use.
 */
export async function nominateForSessionAction(
  sessionId: string,
  employeeId: string,
  status: "nominated" | "waitlisted" = "nominated",
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, sessionId);
    parseOrThrow(uuidSchema, employeeId);
    parseOrThrow(z.enum(["nominated", "waitlisted"]), status);

    const session = await sessionCompany(sessionId);
    if (!session) return fail("NOT_FOUND", "Session not found.");
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, session.company_id);

    const supabase = await getServerSupabase();
    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", employeeId)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    if (employee.company_id !== session.company_id) {
      return fail("VALIDATION_ERROR", "That employee belongs to another company.");
    }

    const { data: created, error } = await supabase
      .from("training_enrolments")
      .insert({
        session_id: sessionId,
        employee_id: employeeId,
        status,
        nominated_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return enrolmentFail(error);

    await writeAudit({
      action: "training.enrolment_created",
      entityType: "training_enrolments",
      entityId: created.id,
      companyId: session.company_id,
      newValues: { session_id: sessionId, employee_id: employeeId, status },
    });
    revalidatePath(`/training/sessions/${sessionId}`);
    revalidatePath(TRAINING_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Load an enrolment together with the company that authorises writing to it. */
async function enrolmentContext(enrolmentId: string) {
  const supabase = await getServerSupabase();
  const { data: enrolment } = await supabase
    .from("training_enrolments")
    .select("id, session_id, employee_id, status, result")
    .eq("id", enrolmentId)
    .maybeSingle();
  if (!enrolment) return null;
  const session = await sessionCompany(enrolment.session_id);
  if (!session) return null;
  return { supabase, enrolment, session };
}

export async function confirmEnrolmentAction(enrolmentId: string): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, enrolmentId);
    const context = await enrolmentContext(enrolmentId);
    if (!context) return fail("NOT_FOUND", "Enrolment not found.");
    const { supabase, enrolment, session } = context;
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, session.company_id);

    if (enrolment.status === "confirmed") {
      return fail("CONFLICT", "That enrolment is already confirmed.");
    }

    // Moving a waitlisted place to confirmed re-runs the capacity guard, which
    // is exactly right: the place may have been taken in the meantime.
    const { error } = await supabase
      .from("training_enrolments")
      .update({ status: "confirmed", confirmed_at: new Date().toISOString() })
      .eq("id", enrolmentId);
    if (error) return enrolmentFail(error);

    await writeAudit({
      action: "training.enrolment_confirmed",
      entityType: "training_enrolments",
      entityId: enrolmentId,
      companyId: session.company_id,
      previousValues: { status: enrolment.status },
      newValues: { status: "confirmed" },
    });
    revalidatePath(`/training/sessions/${enrolment.session_id}`);
    revalidatePath(TRAINING_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function withdrawEnrolmentAction(
  enrolmentId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, enrolmentId);
    const trimmed = reason?.trim() ?? "";
    if (trimmed.length < 5) {
      return fail("VALIDATION_ERROR", "Say why the place is being given up.");
    }
    const context = await enrolmentContext(enrolmentId);
    if (!context) return fail("NOT_FOUND", "Enrolment not found.");
    const { supabase, enrolment, session } = context;
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, session.company_id);

    if (enrolment.status === "withdrawn") {
      return fail("CONFLICT", "That enrolment has already been withdrawn.");
    }

    const { error } = await supabase
      .from("training_enrolments")
      .update({ status: "withdrawn", attendance_note: trimmed })
      .eq("id", enrolmentId);
    if (error) return enrolmentFail(error);

    await writeAudit({
      action: "training.enrolment_withdrawn",
      entityType: "training_enrolments",
      entityId: enrolmentId,
      companyId: session.company_id,
      previousValues: { status: enrolment.status },
      newValues: { status: "withdrawn" },
      reason: trimmed,
    });
    revalidatePath(`/training/sessions/${enrolment.session_id}`);
    revalidatePath(TRAINING_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Attendance, results, effectiveness
// ---------------------------------------------------------------------------

const ATTENDANCE_STATUSES = ["attended", "partially_attended", "absent"] as const;

export async function recordAttendanceAction(
  enrolmentId: string,
  status: (typeof ATTENDANCE_STATUSES)[number],
  note?: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, enrolmentId);
    parseOrThrow(z.enum(ATTENDANCE_STATUSES), status);
    const trimmed = note?.trim() ?? "";
    if (status !== "attended" && trimmed.length < 5) {
      return fail(
        "VALIDATION_ERROR",
        "Record what happened — a partial attendance or an absence needs a note.",
      );
    }
    const context = await enrolmentContext(enrolmentId);
    if (!context) return fail("NOT_FOUND", "Enrolment not found.");
    const { supabase, enrolment, session } = context;
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, session.company_id);

    const { error } = await supabase
      .from("training_enrolments")
      .update({
        status,
        attendance_note: trimmed === "" ? null : trimmed,
      })
      .eq("id", enrolmentId);
    if (error) return enrolmentFail(error);

    await writeAudit({
      action: "training.attendance_recorded",
      entityType: "training_enrolments",
      entityId: enrolmentId,
      companyId: session.company_id,
      previousValues: { status: enrolment.status },
      newValues: { status },
      reason: trimmed === "" ? null : trimmed,
    });
    revalidatePath(`/training/sessions/${enrolment.session_id}`);
    revalidatePath(TRAINING_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const resultSchema = z.object({
  enrolment_id: uuidSchema,
  result: z.enum(["pass", "fail", "distinction", "merit", "incomplete"]),
  score: optionalNumber(0, 100),
  completed_on: optionalDate,
  certificate_number: optionalText(80),
  certificate_expires_on: optionalDate,
});

/**
 * Record the outcome of a session for one participant. A passing result on a
 * course that teaches a skill raises the employee's recorded level by database
 * trigger — nothing here duplicates that; the caller re-reads instead.
 */
export async function recordResultAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(resultSchema, formDataToObject(formData));
    if (
      input.certificate_expires_on &&
      input.completed_on &&
      input.certificate_expires_on < input.completed_on
    ) {
      return fail("VALIDATION_ERROR", "A certificate cannot expire before it was earned.", {
        certificate_expires_on: ["Choose a date after the completion date."],
      });
    }
    const context = await enrolmentContext(input.enrolment_id);
    if (!context) return fail("NOT_FOUND", "Enrolment not found.");
    const { supabase, enrolment, session } = context;
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, session.company_id);

    if (enrolment.status === "cancelled" || enrolment.status === "withdrawn") {
      return fail(
        "CONFLICT",
        "That place was given up — record attendance first if the employee did in fact attend.",
      );
    }

    const passed =
      input.result === "pass" || input.result === "distinction" || input.result === "merit";

    const { error } = await supabase
      .from("training_enrolments")
      .update({
        result: input.result,
        score: input.score,
        completed_on: input.completed_on,
        certificate_number: input.certificate_number,
        certificate_expires_on: input.certificate_expires_on,
        // A result implies the person was there; absences are recorded through
        // recordAttendanceAction and keep their status.
        status: enrolment.status === "absent" ? enrolment.status : "attended",
      })
      .eq("id", input.enrolment_id);
    if (error) return enrolmentFail(error);

    await writeAudit({
      action: "training.result_recorded",
      entityType: "training_enrolments",
      entityId: input.enrolment_id,
      companyId: session.company_id,
      previousValues: { result: enrolment.result },
      newValues: {
        result: input.result,
        score: input.score,
        certificate_expires_on: input.certificate_expires_on,
        raises_skill: passed,
      },
    });
    revalidatePath(`/training/sessions/${enrolment.session_id}`);
    revalidatePath(TRAINING_PATH);
    revalidatePath(SKILLS_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const effectivenessSchema = z.object({
  enrolment_id: uuidSchema,
  effectiveness_rating: requiredNumber(0, 100),
  effectiveness_note: z
    .string()
    .trim()
    .min(10, "Say what changed in the work — a number on its own explains nothing")
    .max(1000),
  effectiveness_assessed_on: z.iso.date({ message: "Enter a valid assessment date" }),
});

/**
 * Effectiveness is assessed after the fact, by a person, against observed work.
 * It is never inferred from the result or the score.
 */
export async function recordEffectivenessAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(effectivenessSchema, formDataToObject(formData));
    const context = await enrolmentContext(input.enrolment_id);
    if (!context) return fail("NOT_FOUND", "Enrolment not found.");
    const { supabase, enrolment, session } = context;
    await requirePermissionInCompany(PERMISSIONS.TRAINING_MANAGE, session.company_id);

    if (!enrolment.result) {
      return fail(
        "CONFLICT",
        "Record the result of the training before assessing whether it worked.",
      );
    }

    const { error } = await supabase
      .from("training_enrolments")
      .update({
        effectiveness_rating: input.effectiveness_rating,
        effectiveness_note: input.effectiveness_note,
        effectiveness_assessed_on: input.effectiveness_assessed_on,
      })
      .eq("id", input.enrolment_id);
    if (error) return enrolmentFail(error);

    await writeAudit({
      action: "training.effectiveness_recorded",
      entityType: "training_enrolments",
      entityId: input.enrolment_id,
      companyId: session.company_id,
      newValues: {
        effectiveness_rating: input.effectiveness_rating,
        effectiveness_assessed_on: input.effectiveness_assessed_on,
      },
      reason: input.effectiveness_note,
    });
    revalidatePath(`/training/sessions/${enrolment.session_id}`);
    revalidatePath(TRAINING_PATH);
    revalidatePath(MY_TRAINING_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Skill assessment
// ---------------------------------------------------------------------------

const assessmentSchema = z.object({
  employee_id: uuidSchema,
  skill_id: uuidSchema,
  // On the skill's own rating scale — never a hardcoded 1..5.
  current_level: requiredNumber(0, 9999),
  years_experience: optionalNumber(0, 80),
  assessment_method: z.enum([
    "self",
    "manager",
    "test",
    "certification",
    "observation",
    "other",
  ]),
  assessed_on: z.iso.date({ message: "Enter a valid assessment date" }),
  evidence_note: optionalText(500),
  certificate_number: optionalText(80),
  certified_on: optionalDate,
  expires_on: optionalDate,
});

/**
 * Record an employee's level on a skill. One row per employee and skill, so a
 * re-assessment replaces the previous judgement rather than accumulating.
 */
export async function assessEmployeeSkillAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(assessmentSchema, formDataToObject(formData));
    if (input.expires_on && input.certified_on && input.expires_on < input.certified_on) {
      return fail("VALIDATION_ERROR", "A certificate cannot expire before it was earned.", {
        expires_on: ["Choose a date after the certification date."],
      });
    }
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", input.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.TRAINING_MANAGE,
      employee.company_id,
    );

    // The assessor is recorded as an employee, so the judgement is attributable
    // to a person in the organisation. HR users with no employee record leave
    // it null rather than pointing at somebody else.
    const { data: assessorEmployeeId } = await supabase.rpc("current_employee_id");

    const { data: existing } = await supabase
      .from("employee_skills")
      .select("id, current_level")
      .eq("employee_id", input.employee_id)
      .eq("skill_id", input.skill_id)
      .maybeSingle();

    const values = {
      company_id: employee.company_id,
      employee_id: input.employee_id,
      skill_id: input.skill_id,
      current_level: input.current_level,
      years_experience: input.years_experience,
      assessed_by: assessorEmployeeId ?? null,
      assessed_on: input.assessed_on,
      assessment_method: input.assessment_method,
      evidence_note: input.evidence_note,
      certificate_number: input.certificate_number,
      certified_on: input.certified_on,
      expires_on: input.expires_on,
      updated_by: ctx.userId,
    };

    const { error } = existing
      ? await supabase.from("employee_skills").update(values).eq("id", existing.id)
      : await supabase
          .from("employee_skills")
          .insert({ ...values, created_by: ctx.userId });
    if (error) return sqlFail(error);

    await writeAudit({
      action: existing ? "training.skill_reassessed" : "training.skill_assessed",
      entityType: "employee_skills",
      entityId: input.employee_id,
      companyId: employee.company_id,
      previousValues: existing ? { current_level: existing.current_level } : null,
      newValues: {
        skill_id: input.skill_id,
        current_level: input.current_level,
        assessment_method: input.assessment_method,
      },
    });
    revalidatePath(SKILLS_PATH);
    revalidatePath(MY_TRAINING_PATH);
    revalidatePath(`/employees/${input.employee_id}/talent`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
