"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getPolicySupabase } from "@/domains/policies/schema";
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
 * Policy server actions.
 *
 * A published version is what someone was held to, so nothing here rewrites
 * one. The immutability rule, the "approved before published" rule and the
 * supersede-and-notify behaviour all live in SQL
 * (`20260728000053_policies_acknowledgements.sql`); these actions call it and
 * pass its refusals back word for word.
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

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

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

function optionalInteger(min: number, max: number) {
  return z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().int().min(min).max(max).nullable(),
  );
}

/**
 * A policy is either group-wide (no company) or owned by one company, and the
 * permission is checked against whichever it is — exactly as the row-level
 * policy on `policies` does.
 */
async function requirePolicyManage(companyId: string | null): Promise<void> {
  if (companyId) {
    await requirePermissionInCompany(PERMISSIONS.POLICIES_MANAGE, companyId);
  } else {
    await requirePermission(PERMISSIONS.POLICIES_MANAGE);
  }
}

// ---------------------------------------------------------------------------
// Policies
// ---------------------------------------------------------------------------

const policySchema = z.object({
  policy_id: optionalUuid,
  company_id: optionalUuid,
  code: z.string().trim().min(2, "Give the policy a short code").max(30).toUpperCase(),
  title: z.string().trim().min(3, "Give the policy a title").max(200),
  category: z.enum([
    "general",
    "conduct",
    "hr",
    "safety",
    "it",
    "finance",
    "privacy",
    "compliance",
    "other",
  ]),
  description: optionalText(1000),
  owner_employee_id: optionalUuid,
  review_cycle_months: optionalInteger(1, 120),
});

/**
 * Create a policy, or edit the wrapper around its versions. The title,
 * category and owner belong to the policy rather than to any one version, so
 * changing them here does not touch published text.
 */
export async function savePolicyAction(
  _prev: ActionResult<{ policyId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ policyId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(policySchema, formDataToObject(formData));
    await requirePolicyManage(input.company_id);
    const supabase = await getPolicySupabase();

    const values = {
      company_id: input.company_id,
      code: input.code,
      title: input.title,
      category: input.category,
      description: input.description,
      owner_employee_id: input.owner_employee_id,
      review_cycle_months: input.review_cycle_months,
      updated_by: ctx.userId,
    };

    if (input.policy_id) {
      const { error } = await supabase
        .from("policies")
        .update(values)
        .eq("id", input.policy_id);
      if (error) return sqlFail(error);

      await writeAudit({
        action: "policy.updated",
        entityType: "policies",
        entityId: input.policy_id,
        companyId: input.company_id,
        newValues: { code: input.code, title: input.title, category: input.category },
      });
      revalidatePath("/policies");
      return ok({ policyId: input.policy_id });
    }

    const policyId = crypto.randomUUID();
    const { error } = await supabase
      .from("policies")
      .insert({ ...values, id: policyId, created_by: ctx.userId });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", `A policy with the code ${input.code} already exists.`);
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "policy.created",
      entityType: "policies",
      entityId: policyId,
      companyId: input.company_id,
      newValues: { code: input.code, title: input.title, category: input.category },
    });
    revalidatePath("/policies");
    return ok({ policyId });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Archive a policy so it stops appearing in the library. Its versions and the
 * acknowledgements against them are untouched: what people agreed to remains
 * on the record.
 */
export async function archivePolicyAction(
  policyId: string,
  archived: boolean,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, policyId);
    const supabase = await getPolicySupabase();

    const { data: policy } = await supabase
      .from("policies")
      .select("id, code, company_id")
      .eq("id", policyId)
      .maybeSingle();
    if (!policy) return fail("NOT_FOUND", "Policy not found.");
    await requirePolicyManage(policy.company_id);

    const { error } = await supabase
      .from("policies")
      .update({ is_archived: archived })
      .eq("id", policyId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: archived ? "policy.archived" : "policy.restored",
      entityType: "policies",
      entityId: policyId,
      companyId: policy.company_id,
      newValues: { code: policy.code, is_archived: archived },
    });
    revalidatePath("/policies");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------

const versionSchema = z.object({
  version_id: optionalUuid,
  policy_id: uuidSchema,
  body: z.string().trim().min(10, "Enter the policy text").max(200_000),
  summary_of_changes: optionalText(2000),
  effective_from: z.iso.date({ message: "Enter a valid effective date" }),
  requires_acknowledgement: checkbox,
  acknowledgement_due_days: z.preprocess(
    (v) => (v === "" || v === undefined ? 14 : Number(v)),
    z.number().int().min(0).max(365),
  ),
});

/**
 * Save a draft version. A new version is numbered from the highest number the
 * policy already has, so two people cannot accidentally issue the same one.
 *
 * Editing is only ever offered on a draft. If a published version reaches this
 * action anyway, the database refuses it and that refusal is what the caller
 * sees.
 */
export async function savePolicyVersionAction(
  _prev: ActionResult<{ versionId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ versionId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(versionSchema, formDataToObject(formData));
    const supabase = await getPolicySupabase();

    const { data: policy } = await supabase
      .from("policies")
      .select("id, code, company_id")
      .eq("id", input.policy_id)
      .maybeSingle();
    if (!policy) return fail("NOT_FOUND", "Policy not found.");
    await requirePolicyManage(policy.company_id);

    const values = {
      body: input.body,
      summary_of_changes: input.summary_of_changes,
      effective_from: input.effective_from,
      requires_acknowledgement: input.requires_acknowledgement,
      acknowledgement_due_days: input.acknowledgement_due_days,
    };

    if (input.version_id) {
      const { error } = await supabase
        .from("policy_versions")
        .update(values)
        .eq("id", input.version_id);
      if (error) return sqlFail(error);

      await writeAudit({
        action: "policy.version_updated",
        entityType: "policy_versions",
        entityId: input.version_id,
        companyId: policy.company_id,
        newValues: { policy: policy.code, effective_from: input.effective_from },
      });
      revalidatePath("/policies");
      return ok({ versionId: input.version_id });
    }

    const { data: existing } = await supabase
      .from("policy_versions")
      .select("version_number")
      .eq("policy_id", input.policy_id)
      .order("version_number", { ascending: false })
      .limit(1);
    const nextNumber = (existing?.[0]?.version_number ?? 0) + 1;

    const versionId = crypto.randomUUID();
    const { error } = await supabase.from("policy_versions").insert({
      ...values,
      id: versionId,
      policy_id: input.policy_id,
      version_number: nextNumber,
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "policy.version_created",
      entityType: "policy_versions",
      entityId: versionId,
      companyId: policy.company_id,
      newValues: {
        policy: policy.code,
        version: nextNumber,
        effective_from: input.effective_from,
      },
    });
    revalidatePath("/policies");
    return ok({ versionId });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Approve a draft version. `publish_policy_version` refuses to publish a
 * version that nobody has approved, so this is the step where a second pair of
 * eyes confirms the text before it binds anyone.
 */
export async function approvePolicyVersionAction(
  versionId: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, versionId);
    const supabase = await getPolicySupabase();

    const { data: version } = await supabase
      .from("policy_versions")
      .select("id, policy_id, version_number, status, approved_by")
      .eq("id", versionId)
      .maybeSingle();
    if (!version) return fail("NOT_FOUND", "Policy version not found.");
    if (version.status !== "draft") {
      return fail(
        "CONFLICT",
        `Only a draft version can be approved (this one is ${version.status}).`,
      );
    }

    const { data: policy } = await supabase
      .from("policies")
      .select("id, code, company_id")
      .eq("id", version.policy_id)
      .maybeSingle();
    if (!policy) return fail("NOT_FOUND", "Policy not found.");
    await requirePolicyManage(policy.company_id);

    const { error } = await supabase
      .from("policy_versions")
      .update({ approved_by: ctx.userId, approved_at: new Date().toISOString() })
      .eq("id", versionId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "policy.version_approved",
      entityType: "policy_versions",
      entityId: versionId,
      companyId: policy.company_id,
      newValues: { policy: policy.code, version: version.version_number },
    });
    revalidatePath("/policies");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Publish an approved draft. The database supersedes the previous version,
 * closes its effective period the day before, and notifies everyone the new
 * version applies to; the number returned is how many people were asked to
 * acknowledge it.
 */
export async function publishPolicyVersionAction(
  versionId: string,
): Promise<ActionResult<{ notified: number }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, versionId);
    const supabase = await getPolicySupabase();

    const { data: version } = await supabase
      .from("policy_versions")
      .select("id, policy_id, version_number")
      .eq("id", versionId)
      .maybeSingle();
    if (!version) return fail("NOT_FOUND", "Policy version not found.");

    const { data: policy } = await supabase
      .from("policies")
      .select("id, code, company_id")
      .eq("id", version.policy_id)
      .maybeSingle();
    if (!policy) return fail("NOT_FOUND", "Policy not found.");
    await requirePolicyManage(policy.company_id);

    const { data, error } = await supabase.rpc("publish_policy_version", {
      p_version: versionId,
    });
    if (error) return sqlFail(error);

    // The function writes its own audit entry; this one records the request
    // that reached it.
    await writeAudit({
      action: "policy.version_published",
      entityType: "policy_versions",
      entityId: versionId,
      companyId: policy.company_id,
      newValues: {
        policy: policy.code,
        version: version.version_number,
        notified: data ?? 0,
      },
    });
    revalidatePath("/policies");
    revalidatePath("/my/policies");
    return ok({ notified: data ?? 0 });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Acknowledgement
// ---------------------------------------------------------------------------

const acknowledgeSchema = z.object({
  version_id: uuidSchema,
  note: optionalText(1000),
});

/**
 * Record that this employee has read and understood a published version.
 *
 * The record points at the version, not the policy, so it stays attached to
 * the exact text that was read. The row is immutable once written — a change
 * of mind is a new record against a new version, never an edit of this one.
 */
export async function acknowledgePolicyVersionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await requirePermission(PERMISSIONS.POLICIES_READ);
    const input = parseOrThrow(acknowledgeSchema, formDataToObject(formData));
    const supabase = await getPolicySupabase();

    const { data: employeeId } = await supabase.rpc("current_employee_id");
    if (!employeeId) {
      return fail(
        "NOT_FOUND",
        "No employee record is linked to your account, so an acknowledgement cannot be recorded against you.",
      );
    }

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", employeeId)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee record not found.");

    const { data: version } = await supabase
      .from("policy_versions")
      .select("id, policy_id, version_number, status")
      .eq("id", input.version_id)
      .maybeSingle();
    if (!version) return fail("NOT_FOUND", "Policy version not found.");
    if (version.status !== "published") {
      return fail(
        "CONFLICT",
        "Only a published version can be acknowledged. This one is not in force.",
      );
    }

    // The acknowledgement is evidence, so it carries where it came from.
    const headerList = await headers();
    const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    const { error } = await supabase.from("policy_acknowledgements").insert({
      company_id: employee.company_id,
      version_id: input.version_id,
      employee_id: employee.id,
      acknowledged_by: ctx.userId,
      method: "in_app",
      ip_address: ip,
      note: input.note,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "You have already acknowledged this version.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "policy.acknowledged",
      entityType: "policy_versions",
      entityId: input.version_id,
      companyId: employee.company_id,
      newValues: { version: version.version_number, employee_id: employee.id },
    });
    revalidatePath("/my/policies");
    revalidatePath("/policies");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
