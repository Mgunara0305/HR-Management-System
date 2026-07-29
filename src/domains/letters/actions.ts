"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import {
  getAccessContext,
  requirePermission,
  requirePermissionInCompany,
} from "@/lib/permissions";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { AppError, fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";

/**
 * Letter server actions.
 *
 * The rules are in SQL (`20260728000069_letter_templates.sql`): only an
 * approved template version can generate a letter, a template that discloses
 * pay needs `employees.read_compensation`, an approved version cannot be
 * edited, and an issued letter cannot be rewritten — only voided with a reason.
 * None of that is re-implemented here.
 *
 * Nothing here ever renders a letter. `generate_letter` assembles the merge
 * values from the employee record using only the fields the version declares,
 * and stores the text it produced. That stored text is what was sent, and it is
 * what is displayed; re-rendering it from a template that may since have
 * changed would produce something different from the letter the recipient holds.
 */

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

// Shared field shapes -------------------------------------------------------

const checkbox = z.preprocess(
  (v) => v === "on" || v === "true" || v === true,
  z.boolean(),
);

function optionalText(max: number) {
  return z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(max).nullable(),
  );
}

/**
 * Hold any one of these permissions for the company, or stop.
 *
 * `generated_letters` is open to both letter permissions under row level
 * security; each key is put to the same database function the policies use, so
 * the answer here and the answer RLS gives are the same answer.
 */
async function requireAnyInCompany(
  companyId: string,
  permissions: readonly PermissionKey[],
  message: string,
): Promise<void> {
  const supabase = await getServerSupabase();
  for (const permission of permissions) {
    const { data } = await supabase.rpc("user_has_permission_in_company", {
      perm: permission,
      target_company: companyId,
    });
    if (data) return;
  }
  throw new AppError("OUTSIDE_APPROVAL_SCOPE", message);
}

/**
 * Configuring a template is scoped to its company, or to the whole group when
 * the template has none — which is exactly what the row-level policy tests.
 */
async function requireConfigure(companyId: string | null): Promise<void> {
  if (companyId) {
    await requirePermissionInCompany(PERMISSIONS.LETTERS_CONFIGURE, companyId);
  } else {
    await requirePermission(PERMISSIONS.LETTERS_CONFIGURE);
  }
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

const templateSchema = z.object({
  id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
  company_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
  code: z
    .string()
    .trim()
    .min(2, "Give the template a short code")
    .max(30)
    .toUpperCase(),
  name: z.string().trim().min(3, "Give the template a name").max(150),
  description: optionalText(500),
  category: z.enum([
    "employment",
    "confirmation",
    "offer",
    "contract",
    "disciplinary",
    "probation",
    "promotion",
    "transfer",
    "termination",
    "reference",
    "salary",
    "general",
  ]),
  discloses_compensation: checkbox,
  requires_approval_to_issue: checkbox,
  is_archived: checkbox,
});

/**
 * Create or update a template.
 *
 * `discloses_compensation` is the gate the database enforces at generation
 * time, not the category — so a "general" template cannot smuggle salary into
 * a letter. Setting it here is what makes the check bite later.
 */
export async function saveLetterTemplateAction(
  _prev: ActionResult<{ templateId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ templateId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(templateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    if (input.id) {
      const { data: existing } = await supabase
        .from("letter_templates")
        .select("id, company_id, discloses_compensation")
        .eq("id", input.id)
        .maybeSingle();
      if (!existing) return fail("NOT_FOUND", "Template not found.");
      // Both the old and the new scope, so a template cannot be moved into a
      // company the caller could not configure.
      await requireConfigure(existing.company_id);
      await requireConfigure(input.company_id);

      const { error } = await supabase
        .from("letter_templates")
        .update({
          company_id: input.company_id,
          code: input.code,
          name: input.name,
          description: input.description,
          category: input.category,
          discloses_compensation: input.discloses_compensation,
          requires_approval_to_issue: input.requires_approval_to_issue,
          is_archived: input.is_archived,
          updated_by: ctx.userId,
        })
        .eq("id", input.id);
      if (error) {
        if (error.code === "23505") {
          return fail("CONFLICT", "That code is already used in this scope.");
        }
        return sqlFail(error);
      }

      await writeAudit({
        action: "letters.template_updated",
        entityType: "letter_templates",
        entityId: input.id,
        companyId: input.company_id,
        previousValues: {
          discloses_compensation: existing.discloses_compensation,
        },
        newValues: {
          code: input.code,
          category: input.category,
          discloses_compensation: input.discloses_compensation,
          requires_approval_to_issue: input.requires_approval_to_issue,
          is_archived: input.is_archived,
        },
      });
      revalidatePath("/letters");
      revalidatePath(`/letters/templates/${input.id}`);
      return ok({ templateId: input.id });
    }

    await requireConfigure(input.company_id);
    const templateId = crypto.randomUUID();
    const { error } = await supabase.from("letter_templates").insert({
      id: templateId,
      company_id: input.company_id,
      code: input.code,
      name: input.name,
      description: input.description,
      category: input.category,
      discloses_compensation: input.discloses_compensation,
      requires_approval_to_issue: input.requires_approval_to_issue,
      is_archived: input.is_archived,
      created_by: ctx.userId,
      updated_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That code is already used in this scope.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "letters.template_created",
      entityType: "letter_templates",
      entityId: templateId,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        category: input.category,
        discloses_compensation: input.discloses_compensation,
        requires_approval_to_issue: input.requires_approval_to_issue,
      },
    });
    revalidatePath("/letters");
    return ok({ templateId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Template versions
// ---------------------------------------------------------------------------

const versionSchema = z.object({
  template_id: uuidSchema,
  /** Present when re-editing a draft; absent when starting a new version. */
  version_id: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    uuidSchema.nullable(),
  ),
  subject: optionalText(300),
  body: z.string().trim().min(20, "A letter needs a body").max(20_000),
  allowed_fields: z.preprocess(
    (v) =>
      typeof v === "string"
        ? v
            .split(",")
            .map((field) => field.trim())
            .filter(Boolean)
        : [],
    z
      .array(z.string().regex(/^[a-z0-9_]+$/, "Field names are lower case and underscores"))
      .max(40),
  ),
  notes: optionalText(1000),
});

/**
 * Save a draft version.
 *
 * `allowed_fields` is the declaration: a placeholder for a field not listed
 * here is never substituted, so widening a template is a deliberate act that
 * shows up in the version history. An approved version is not editable — the
 * trigger refuses it — so saving against one starts a new draft instead.
 */
export async function saveTemplateVersionAction(
  _prev: ActionResult<{ versionId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ versionId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(versionSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: template } = await supabase
      .from("letter_templates")
      .select("id, company_id")
      .eq("id", input.template_id)
      .maybeSingle();
    if (!template) return fail("NOT_FOUND", "Template not found.");
    await requireConfigure(template.company_id);

    const allowedFields = [...new Set(input.allowed_fields)];

    if (input.version_id) {
      const { data: existing } = await supabase
        .from("letter_template_versions")
        .select("id, status, version_number, template_id")
        .eq("id", input.version_id)
        .maybeSingle();
      if (!existing || existing.template_id !== input.template_id) {
        return fail("NOT_FOUND", "Version not found on this template.");
      }
      if (existing.status !== "draft") {
        return fail(
          "CONFLICT",
          `Version ${existing.version_number} is ${existing.status} — create a new version rather than editing it.`,
        );
      }

      const { error } = await supabase
        .from("letter_template_versions")
        .update({
          subject: input.subject,
          body: input.body,
          allowed_fields: allowedFields,
          notes: input.notes,
        })
        .eq("id", input.version_id);
      if (error) return sqlFail(error);

      await writeAudit({
        action: "letters.template_version_updated",
        entityType: "letter_template_versions",
        entityId: input.version_id,
        companyId: template.company_id,
        newValues: {
          template_id: input.template_id,
          version_number: existing.version_number,
          allowed_fields: allowedFields,
        },
      });
      revalidatePath(`/letters/templates/${input.template_id}`);
      return ok({ versionId: input.version_id });
    }

    const { data: latest } = await supabase
      .from("letter_template_versions")
      .select("version_number")
      .eq("template_id", input.template_id)
      .order("version_number", { ascending: false })
      .limit(1);
    const versionNumber = (latest?.[0]?.version_number ?? 0) + 1;

    const versionId = crypto.randomUUID();
    const { error } = await supabase.from("letter_template_versions").insert({
      id: versionId,
      template_id: input.template_id,
      version_number: versionNumber,
      subject: input.subject,
      body: input.body,
      allowed_fields: allowedFields,
      notes: input.notes,
      status: "draft",
      created_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "Another version was created at the same time. Reload and try again.",
        );
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "letters.template_version_created",
      entityType: "letter_template_versions",
      entityId: versionId,
      companyId: template.company_id,
      newValues: {
        template_id: input.template_id,
        version_number: versionNumber,
        allowed_fields: allowedFields,
      },
    });
    revalidatePath(`/letters/templates/${input.template_id}`);
    return ok({ versionId });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Approve a draft version, and supersede the one it replaces.
 *
 * Approving freezes the body, subject and declared fields: the trigger refuses
 * any later change, because letters were generated from this text.
 */
export async function approveTemplateVersionAction(
  versionId: string,
  note?: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, versionId);
    const supabase = await getServerSupabase();

    const { data: version } = await supabase
      .from("letter_template_versions")
      .select("id, template_id, version_number, status, notes")
      .eq("id", versionId)
      .maybeSingle();
    if (!version) return fail("NOT_FOUND", "Version not found.");

    const { data: template } = await supabase
      .from("letter_templates")
      .select("id, company_id, code")
      .eq("id", version.template_id)
      .maybeSingle();
    if (!template) return fail("NOT_FOUND", "Template not found.");
    await requireConfigure(template.company_id);

    if (version.status !== "draft") {
      return fail(
        "CONFLICT",
        `Only a draft version can be approved (version ${version.version_number} is ${version.status}).`,
      );
    }

    // Supersede first, so there is never a moment with two approved versions.
    const { data: superseded, error: supersedeError } = await supabase
      .from("letter_template_versions")
      .update({ status: "superseded" })
      .eq("template_id", version.template_id)
      .eq("status", "approved")
      .select("id");
    if (supersedeError) return sqlFail(supersedeError);

    const { error } = await supabase
      .from("letter_template_versions")
      .update({
        status: "approved",
        approved_by: ctx.userId,
        approved_at: new Date().toISOString(),
        notes: note?.trim() || version.notes,
      })
      .eq("id", versionId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "letters.template_version_approved",
      entityType: "letter_template_versions",
      entityId: versionId,
      companyId: template.company_id,
      newValues: {
        template: template.code,
        version_number: version.version_number,
        superseded: (superseded ?? []).length,
      },
      reason: note?.trim() || null,
    });
    revalidatePath(`/letters/templates/${version.template_id}`);
    revalidatePath("/letters");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Generating, issuing and voiding
// ---------------------------------------------------------------------------

const generateSchema = z.object({
  template_version_id: uuidSchema,
  employee_id: uuidSchema,
  purpose: optionalText(300),
  addressed_to: optionalText(200),
  /**
   * Values for fields a version declares that `generate_letter` has no rule
   * for. Posted as JSON by the dialog; anything else is refused rather than
   * guessed at.
   */
  extra: z.preprocess((v) => {
    if (v === "" || v === undefined || v === null) return {};
    if (typeof v !== "string") return v;
    try {
      const parsed: unknown = JSON.parse(v);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }, z.record(z.string(), z.string().max(500))),
});

/**
 * Generate a letter from an approved template version.
 *
 * The function does the rendering and writes its own audit entry, so this
 * action does not add a second. It also refuses when the template discloses pay
 * and the caller lacks the compensation permission — that refusal is passed
 * through word for word.
 */
export async function generateLetterAction(
  _prev: ActionResult<{ letterId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ letterId: string }>> {
  try {
    await getAccessContext();
    const input = parseOrThrow(generateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", input.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    await requirePermissionInCompany(
      PERMISSIONS.LETTERS_GENERATE,
      employee.company_id,
    );

    const { data, error } = await supabase.rpc("generate_letter", {
      p_template_version: input.template_version_id,
      p_employee: input.employee_id,
      p_purpose: input.purpose ?? undefined,
      p_addressed_to: input.addressed_to ?? undefined,
      p_extra: input.extra,
    });
    if (error) return sqlFail(error);

    revalidatePath("/letters");
    return ok({ letterId: data as string });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Approve a letter that is waiting for it.
 *
 * A template marked `requires_approval_to_issue` produces a letter in
 * `pending_approval`, and `issue_letter` refuses to send one in that state.
 * Approving is the separate reading step that lets it be issued; the text is
 * not touched, only the decision that it may go out.
 */
export async function approveLetterAction(
  letterId: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, letterId);
    const supabase = await getServerSupabase();

    const { data: letter } = await supabase
      .from("generated_letters")
      .select("id, company_id, status, employee_id")
      .eq("id", letterId)
      .maybeSingle();
    if (!letter) return fail("NOT_FOUND", "Letter not found.");
    await requirePermissionInCompany(PERMISSIONS.LETTERS_ISSUE, letter.company_id);

    if (letter.status !== "pending_approval") {
      return fail(
        "CONFLICT",
        `Only a letter awaiting approval can be approved (this one is ${letter.status}).`,
      );
    }

    const { error } = await supabase
      .from("generated_letters")
      .update({
        status: "approved",
        approved_by: ctx.userId,
        approved_at: new Date().toISOString(),
      })
      .eq("id", letterId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "letters.letter_approved",
      entityType: "generated_letters",
      entityId: letterId,
      companyId: letter.company_id,
      previousValues: { status: letter.status },
      newValues: { status: "approved", employee_id: letter.employee_id },
    });
    revalidatePath(`/letters/${letterId}`);
    revalidatePath("/letters");
    return ok({ status: "approved" });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Issue a letter.
 *
 * The function writes its own audit entry, so this action does not add a
 * second. Once issued the text is frozen: the trigger refuses any change to the
 * body, subject or employee.
 */
export async function issueLetterAction(
  letterId: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, letterId);
    const supabase = await getServerSupabase();

    const { data: letter } = await supabase
      .from("generated_letters")
      .select("id, company_id")
      .eq("id", letterId)
      .maybeSingle();
    if (!letter) return fail("NOT_FOUND", "Letter not found.");
    await requirePermissionInCompany(PERMISSIONS.LETTERS_ISSUE, letter.company_id);

    const { data, error } = await supabase.rpc("issue_letter", {
      p_letter: letterId,
    });
    if (error) return sqlFail(error);

    revalidatePath(`/letters/${letterId}`);
    revalidatePath("/letters");
    return ok({ status: (data as string | null) ?? "issued" });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Void a letter, with a reason.
 *
 * This is the only way to withdraw a statement already made. The letter stays
 * on the record, marked void, and a corrected one is generated afresh — the
 * stored text is never rewritten.
 */
export async function voidLetterAction(
  letterId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, letterId);
    const trimmed = reason?.trim() ?? "";
    if (trimmed.length < 5) {
      return fail(
        "VALIDATION_ERROR",
        "Voiding a letter requires a reason of at least 5 characters.",
      );
    }

    const supabase = await getServerSupabase();
    const { data: letter } = await supabase
      .from("generated_letters")
      .select("id, company_id, status, employee_id")
      .eq("id", letterId)
      .maybeSingle();
    if (!letter) return fail("NOT_FOUND", "Letter not found.");
    if (letter.status === "void") {
      return fail("CONFLICT", "This letter has already been voided.");
    }
    await requireAnyInCompany(
      letter.company_id,
      [PERMISSIONS.LETTERS_ISSUE, PERMISSIONS.LETTERS_GENERATE],
      "You do not have permission to void a letter in this company.",
    );

    const { error } = await supabase
      .from("generated_letters")
      .update({ status: "void", void_reason: trimmed })
      .eq("id", letterId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "letters.letter_voided",
      entityType: "generated_letters",
      entityId: letterId,
      companyId: letter.company_id,
      previousValues: { status: letter.status },
      newValues: { status: "void", employee_id: letter.employee_id },
      reason: trimmed,
    });
    revalidatePath(`/letters/${letterId}`);
    revalidatePath("/letters");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
