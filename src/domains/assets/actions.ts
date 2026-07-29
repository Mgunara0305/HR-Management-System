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
import type { PermissionKey } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { AppError, fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";

/**
 * Company asset register writes (AST-001).
 *
 * Three rules shape this file.
 *
 * **An assignment is an accountability record.** It says a named person holds a
 * specific item, so the acknowledgement is that person's own act and goes
 * through `acknowledge_asset_assignment`, which refuses to record anybody
 * else's confirmation. `asset_assignments` RLS admits updates from
 * `assets.assign` and `assets.manage` — correct for issuing and receiving,
 * wrong for "yes, I have it".
 *
 * **Recovering a cost is a deduction from somebody's pay.** The decision is
 * gated on `assets.write_off` alone rather than the wider set RLS admits, and
 * the database refuses it without a stated amount and a recorded reason. Once
 * taken, the figure is frozen; a change means a new decision, not an edit.
 *
 * **Nothing here re-derives what the database owns.** The asset's own status
 * follows its live assignment through `app.sync_asset_status`, an asset that is
 * not available is refused issue by `app.guard_asset_issue`, and one live
 * holder per asset is a unique index rather than a check taken here, where it
 * would race.
 */

const ASSETS_PATH = "/assets";
const MY_ASSETS_PATH = "/my/assets";

function assetPath(assetId: string): string {
  return `/assets/${assetId}`;
}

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

/** Non-throwing company permission test, asked of the database. */
async function holdsInCompany(
  permission: PermissionKey,
  companyId: string,
): Promise<boolean> {
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc("user_has_permission_in_company", {
    perm: permission,
    target_company: companyId,
  });
  return data === true;
}

/**
 * `asset_assignments` and `asset_incidents` each accept a write from more than
 * one permission. Mirroring that here keeps the action layer and RLS in step
 * instead of failing later as an empty result.
 */
async function requireAnyInCompany(
  permissions: readonly PermissionKey[],
  companyId: string,
): Promise<void> {
  for (const permission of permissions) {
    if (await holdsInCompany(permission, companyId)) return;
  }
  throw new AppError(
    "OUTSIDE_APPROVAL_SCOPE",
    "You do not have permission for this company.",
  );
}

// Field helpers --------------------------------------------------------------

const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());

/** Trimmed free text that becomes null when the field is left empty. */
function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Keep this to ${max} characters or fewer.`)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null));
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || DATE_PATTERN.test(value), {
    message: "Enter a valid date.",
  });

const requiredDate = z
  .string()
  .trim()
  .refine((value) => DATE_PATTERN.test(value), { message: "Enter a valid date." });

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || uuidSchema.safeParse(value).success, {
    message: "Invalid identifier",
  });

function optionalNumber(min: number, max: number) {
  return z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? Number(value) : null))
    .refine(
      (value) => value === null || (Number.isFinite(value) && value >= min && value <= max),
      { message: `Enter a number between ${min} and ${max}.` },
    );
}

/** Three-letter ISO code, or null when the field is left empty. */
const optionalCurrency = z
  .string()
  .trim()
  .toUpperCase()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || /^[A-Z]{3}$/.test(value), {
    message: "Use a three-letter currency code.",
  });

const CONDITIONS = ["new", "good", "fair", "poor", "damaged", "beyond_repair"] as const;
const ISSUE_CONDITIONS = ["new", "good", "fair", "poor", "damaged"] as const;
const RETURN_OUTCOMES = ["returned", "damaged", "lost", "written_off"] as const;
const INCIDENT_TYPES = ["loss", "theft", "damage", "malfunction", "other"] as const;
const RECOVERY_DECISIONS = [
  "no_recovery",
  "partial_recovery",
  "full_recovery",
] as const;

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

const categorySchema = z.object({
  category_id: optionalUuid,
  company_id: optionalUuid,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Give the category a short code.")
    .max(20)
    .regex(/^[A-Z0-9_-]+$/, "Use only letters, numbers, hyphens and underscores."),
  name: z.string().trim().min(2, "Name the category.").max(120),
  description: optionalText(500),
  requires_return: checkbox,
  useful_life_months: optionalNumber(1, 600),
  is_archived: checkbox,
});

/**
 * Create or amend an asset category.
 *
 * `requires_return` is the field that matters: a uniform is issued and never
 * comes back, a laptop is, and offboarding clearance reads that distinction
 * rather than guessing from the category name.
 */
export async function saveAssetCategoryAction(
  _prev: ActionResult<{ categoryId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ categoryId: string }>> {
  try {
    const input = parseOrThrow(categorySchema, formDataToObject(formData));
    // A null company is the group-wide catalogue, which RLS gates on the
    // unscoped permission rather than a company one.
    if (input.company_id) {
      await requirePermissionInCompany(PERMISSIONS.ASSETS_MANAGE, input.company_id);
    } else {
      await requirePermission(PERMISSIONS.ASSETS_MANAGE);
    }

    const supabase = await getServerSupabase();
    const values = {
      company_id: input.company_id,
      code: input.code,
      name: input.name,
      description: input.description,
      requires_return: input.requires_return,
      useful_life_months: input.useful_life_months,
      is_archived: input.is_archived,
    };

    let categoryId = input.category_id;
    if (categoryId) {
      const { error } = await supabase
        .from("asset_categories")
        .update(values)
        .eq("id", categoryId);
      if (error) {
        if (error.code === "23505") {
          return fail("CONFLICT", "Another category in this scope already uses that code.");
        }
        return sqlFail(error);
      }
    } else {
      categoryId = crypto.randomUUID();
      const { error } = await supabase
        .from("asset_categories")
        .insert({ id: categoryId, ...values });
      if (error) {
        if (error.code === "23505") {
          return fail("CONFLICT", "A category with that code already exists in this scope.");
        }
        return sqlFail(error);
      }
    }

    await writeAudit({
      action: input.category_id ? "assets.category_updated" : "assets.category_created",
      entityType: "asset_categories",
      entityId: categoryId,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        name: input.name,
        requires_return: input.requires_return,
      },
    });

    revalidatePath(ASSETS_PATH);
    return ok({ categoryId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

const assetSchema = z.object({
  asset_id: optionalUuid,
  company_id: uuidSchema,
  category_id: uuidSchema,
  asset_tag: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Every asset needs a tag you can read off the item.")
    .max(40),
  name: z.string().trim().min(2, "Name the item.").max(150),
  description: optionalText(500),
  serial_number: optionalText(80),
  make: optionalText(80),
  model: optionalText(80),
  branch_id: optionalUuid,
  department_id: optionalUuid,
  purchase_date: optionalDate,
  purchase_cost: optionalNumber(0, 100_000_000),
  currency_code: optionalCurrency,
  supplier: optionalText(150),
  warranty_expires_on: optionalDate,
  condition: z.enum(CONDITIONS),
  notes: optionalText(1000),
});

/**
 * Register a new item, or correct the details of one already registered.
 *
 * The asset's `status` is deliberately absent: it follows the live assignment
 * through `app.sync_asset_status`, and a status typed in here would immediately
 * disagree with whether anybody is actually holding the item.
 */
export async function saveAssetAction(
  _prev: ActionResult<{ assetId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ assetId: string }>> {
  try {
    const input = parseOrThrow(assetSchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.ASSETS_MANAGE, input.company_id);

    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();
    const values = {
      company_id: input.company_id,
      category_id: input.category_id,
      asset_tag: input.asset_tag,
      name: input.name,
      description: input.description,
      serial_number: input.serial_number,
      make: input.make,
      model: input.model,
      branch_id: input.branch_id,
      department_id: input.department_id,
      purchase_date: input.purchase_date,
      purchase_cost: input.purchase_cost,
      currency_code: input.currency_code,
      supplier: input.supplier,
      warranty_expires_on: input.warranty_expires_on,
      condition: input.condition,
      notes: input.notes,
    };

    let assetId = input.asset_id;
    if (assetId) {
      const { error } = await supabase
        .from("assets")
        .update({ ...values, updated_by: ctx.userId })
        .eq("id", assetId);
      if (error) {
        if (error.code === "23505") {
          return fail(
            "CONFLICT",
            "Another asset in this company already uses that tag or serial number.",
          );
        }
        return sqlFail(error);
      }
    } else {
      assetId = crypto.randomUUID();
      const { error } = await supabase
        .from("assets")
        .insert({ id: assetId, ...values, created_by: ctx.userId });
      if (error) {
        if (error.code === "23505") {
          return fail(
            "CONFLICT",
            "An asset with that tag or serial number is already registered in this company.",
          );
        }
        return sqlFail(error);
      }
    }

    await writeAudit({
      action: input.asset_id ? "assets.asset_updated" : "assets.asset_registered",
      entityType: "assets",
      entityId: assetId,
      companyId: input.company_id,
      newValues: {
        asset_tag: input.asset_tag,
        name: input.name,
        condition: input.condition,
      },
    });

    revalidatePath(ASSETS_PATH);
    revalidatePath(assetPath(assetId));
    return ok({ assetId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Issue
// ---------------------------------------------------------------------------

const issueSchema = z.object({
  asset_id: uuidSchema,
  employee_id: uuidSchema,
  issued_on: requiredDate,
  purpose: optionalText(500),
  condition_on_issue: z.enum(ISSUE_CONDITIONS),
  expected_return_date: optionalDate,
});

/**
 * Issue an asset to a named person.
 *
 * Two database rules do the work and their messages are passed back untouched:
 * `app.guard_asset_issue` refuses an item that is lost, written off, disposed
 * of or in repair, and a unique index refuses a second live holder. Both would
 * race if they were checked here instead.
 */
export async function issueAssetAction(
  _prev: ActionResult<{ assignmentId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ assignmentId: string }>> {
  try {
    const input = parseOrThrow(issueSchema, formDataToObject(formData));
    if (
      input.expected_return_date !== null &&
      input.expected_return_date < input.issued_on
    ) {
      return fail("VALIDATION_ERROR", "An item cannot be due back before it is issued.");
    }

    const supabase = await getServerSupabase();
    const { data: asset } = await supabase
      .from("assets")
      .select("id, company_id, asset_tag, name, status")
      .eq("id", input.asset_id)
      .maybeSingle();
    if (!asset) return fail("NOT_FOUND", "Asset not found.");
    await requireAnyInCompany(
      [PERMISSIONS.ASSETS_ASSIGN, PERMISSIONS.ASSETS_MANAGE],
      asset.company_id,
    );

    const ctx = await getAccessContext();
    const assignmentId = crypto.randomUUID();
    const { error } = await supabase.from("asset_assignments").insert({
      id: assignmentId,
      company_id: asset.company_id,
      asset_id: input.asset_id,
      employee_id: input.employee_id,
      issued_on: input.issued_on,
      issued_by: ctx.userId,
      purpose: input.purpose,
      condition_on_issue: input.condition_on_issue,
      expected_return_date: input.expected_return_date,
      status: "issued",
    });
    if (error) {
      // The guard's own message covers unavailable items; the unique index on
      // live assignments says nothing useful on its own.
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "This asset is already issued to someone. Record its return before issuing it again.",
        );
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "assets.issued",
      entityType: "asset_assignments",
      entityId: assignmentId,
      companyId: asset.company_id,
      newValues: {
        asset_tag: asset.asset_tag,
        employee_id: input.employee_id,
        issued_on: input.issued_on,
        expected_return_date: input.expected_return_date,
      },
    });

    revalidatePath(ASSETS_PATH);
    revalidatePath(assetPath(input.asset_id));
    revalidatePath(MY_ASSETS_PATH);
    return ok({ assignmentId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Acknowledgement — the employee's own act
// ---------------------------------------------------------------------------

/**
 * Confirm receipt of an item issued to you.
 *
 * This goes through `acknowledge_asset_assignment` rather than an ordinary
 * update: the function refuses anybody who is not the holder, touches only the
 * acknowledgement fields, and is idempotent — a second confirmation returns the
 * first one's timestamp rather than overwriting it. There is deliberately no
 * path for somebody else to acknowledge on the employee's behalf, because the
 * acknowledgement is the evidence that the handover happened.
 */
export async function acknowledgeAssignmentAction(
  assignmentId: string,
  note?: string,
): Promise<ActionResult<{ acknowledgedAt: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, assignmentId);
    const trimmed = note?.trim();

    const supabase = await getServerSupabase();
    const { data: assignment } = await supabase
      .from("asset_assignments")
      .select("id, company_id, asset_id")
      .eq("id", assignmentId)
      .maybeSingle();
    if (!assignment) return fail("NOT_FOUND", "Assignment not found.");

    const { data, error } = await supabase.rpc("acknowledge_asset_assignment", {
      p_assignment: assignmentId,
      p_note: trimmed && trimmed.length > 0 ? trimmed : undefined,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "assets.acknowledged",
      entityType: "asset_assignments",
      entityId: assignmentId,
      companyId: assignment.company_id,
      newValues: { acknowledged_at: data },
    });

    revalidatePath(MY_ASSETS_PATH);
    revalidatePath(ASSETS_PATH);
    revalidatePath(assetPath(assignment.asset_id));
    return ok({ acknowledgedAt: (data as string | null) ?? new Date().toISOString() });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Return
// ---------------------------------------------------------------------------

const returnSchema = z.object({
  assignment_id: uuidSchema,
  outcome: z.enum(RETURN_OUTCOMES),
  returned_on: requiredDate,
  condition_on_return: z.enum(CONDITIONS).optional(),
  return_note: optionalText(1000),
});

/**
 * Take an item back in, and say what condition it came back in.
 *
 * The condition is not decoration: `app.sync_asset_status` copies it onto the
 * asset, so an item returned damaged reads as damaged the next time somebody
 * looks at issuing it.
 *
 * An item that never came back carries no return condition. The assignment
 * table has a `not_returned` value for that column, but writing it would drive
 * `assets.condition` to a value its own check constraint rejects, so the
 * outcome is recorded in the status and the condition is left alone.
 */
export async function recordAssetReturnAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(returnSchema, formDataToObject(formData));
    const itemCameBack = input.outcome === "returned" || input.outcome === "damaged";
    if (itemCameBack && !input.condition_on_return) {
      return fail("VALIDATION_ERROR", "Say what condition the item came back in.");
    }

    const supabase = await getServerSupabase();
    const { data: assignment } = await supabase
      .from("asset_assignments")
      .select("id, company_id, asset_id, employee_id, issued_on, status")
      .eq("id", input.assignment_id)
      .maybeSingle();
    if (!assignment) return fail("NOT_FOUND", "Assignment not found.");
    if (assignment.status !== "issued") {
      return fail("CONFLICT", "This item is no longer recorded as on issue.");
    }
    if (input.returned_on < assignment.issued_on) {
      return fail("VALIDATION_ERROR", "An item cannot come back before it was issued.");
    }
    await requireAnyInCompany(
      [PERMISSIONS.ASSETS_ASSIGN, PERMISSIONS.ASSETS_MANAGE],
      assignment.company_id,
    );

    const ctx = await getAccessContext();
    const { error } = await supabase
      .from("asset_assignments")
      .update({
        status: input.outcome,
        returned_on: input.returned_on,
        received_by: ctx.userId,
        condition_on_return: itemCameBack ? (input.condition_on_return ?? null) : null,
        return_note: input.return_note,
      })
      .eq("id", input.assignment_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "assets.returned",
      entityType: "asset_assignments",
      entityId: input.assignment_id,
      companyId: assignment.company_id,
      previousValues: { status: assignment.status },
      newValues: {
        status: input.outcome,
        returned_on: input.returned_on,
        condition_on_return: itemCameBack ? (input.condition_on_return ?? null) : null,
      },
    });

    revalidatePath(ASSETS_PATH);
    revalidatePath(assetPath(assignment.asset_id));
    revalidatePath(MY_ASSETS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Loss, theft and damage
// ---------------------------------------------------------------------------

const incidentSchema = z.object({
  asset_id: uuidSchema,
  assignment_id: optionalUuid,
  employee_id: optionalUuid,
  incident_type: z.enum(INCIDENT_TYPES),
  occurred_on: requiredDate,
  description: z
    .string()
    .trim()
    .min(10, "Describe what happened in enough detail for someone else to follow it.")
    .max(2000),
  police_reference: optionalText(80),
  estimated_cost: optionalNumber(0, 100_000_000),
  currency_code: optionalCurrency,
  employee_statement: optionalText(2000),
});

/**
 * Record that an item was lost, stolen, damaged or has stopped working.
 *
 * The incident is opened `undecided`: whether the employee is asked to
 * contribute anything is a separate, named decision, taken later and with a
 * reason. Recording the loss and deciding the consequence in one step is how
 * "we'll take it out of your wages" becomes the default, which is exactly what
 * the schema is built to prevent.
 */
export async function recordAssetIncidentAction(
  _prev: ActionResult<{ incidentId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ incidentId: string }>> {
  try {
    const input = parseOrThrow(incidentSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: asset } = await supabase
      .from("assets")
      .select("id, company_id, asset_tag, currency_code")
      .eq("id", input.asset_id)
      .maybeSingle();
    if (!asset) return fail("NOT_FOUND", "Asset not found.");
    await requireAnyInCompany(
      [PERMISSIONS.ASSETS_WRITE_OFF, PERMISSIONS.ASSETS_MANAGE],
      asset.company_id,
    );

    const ctx = await getAccessContext();
    const incidentId = crypto.randomUUID();
    const { error } = await supabase.from("asset_incidents").insert({
      id: incidentId,
      company_id: asset.company_id,
      asset_id: input.asset_id,
      assignment_id: input.assignment_id,
      employee_id: input.employee_id,
      incident_type: input.incident_type,
      occurred_on: input.occurred_on,
      description: input.description,
      police_reference: input.police_reference,
      estimated_cost: input.estimated_cost,
      currency_code: input.currency_code ?? asset.currency_code,
      employee_statement: input.employee_statement,
      recovery_decision: "undecided",
      status: "open",
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "assets.incident_recorded",
      entityType: "asset_incidents",
      entityId: incidentId,
      companyId: asset.company_id,
      newValues: {
        asset_tag: asset.asset_tag,
        incident_type: input.incident_type,
        occurred_on: input.occurred_on,
        estimated_cost: input.estimated_cost,
      },
    });

    revalidatePath(ASSETS_PATH);
    revalidatePath(assetPath(input.asset_id));
    return ok({ incidentId });
  } catch (err) {
    return toActionResult(err);
  }
}

const recoverySchema = z.object({
  incident_id: uuidSchema,
  recovery_decision: z.enum(RECOVERY_DECISIONS),
  recovery_amount: optionalNumber(0, 100_000_000),
  recovery_reason: z.string().trim().max(2000),
});

/**
 * Record what happens about the cost.
 *
 * Gated on `assets.write_off` alone, narrower than RLS, which would also admit
 * `assets.manage`: taking money off somebody's pay is a different act from
 * keeping the register tidy.
 *
 * `app.guard_asset_recovery` refuses a recovery without an amount, without at
 * least ten characters of reasoning, or above the estimated cost, and refuses
 * to let a decision already taken be edited. Those messages go straight back to
 * the caller.
 */
export async function recordRecoveryDecisionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(recoverySchema, formDataToObject(formData));
    const recovering =
      input.recovery_decision === "partial_recovery" ||
      input.recovery_decision === "full_recovery";

    const supabase = await getServerSupabase();
    const { data: incident } = await supabase
      .from("asset_incidents")
      .select("id, company_id, asset_id, recovery_decision, estimated_cost")
      .eq("id", input.incident_id)
      .maybeSingle();
    if (!incident) return fail("NOT_FOUND", "Incident not found.");
    await requirePermissionInCompany(PERMISSIONS.ASSETS_WRITE_OFF, incident.company_id);

    const ctx = await getAccessContext();
    const { error } = await supabase
      .from("asset_incidents")
      .update({
        recovery_decision: input.recovery_decision,
        recovery_amount: recovering ? input.recovery_amount : null,
        recovery_reason: input.recovery_reason.length > 0 ? input.recovery_reason : null,
        decided_by: ctx.userId,
        decided_at: new Date().toISOString(),
        status: recovering ? "decided" : "waived",
      })
      .eq("id", input.incident_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "assets.recovery_decided",
      entityType: "asset_incidents",
      entityId: input.incident_id,
      companyId: incident.company_id,
      previousValues: { recovery_decision: incident.recovery_decision },
      newValues: {
        recovery_decision: input.recovery_decision,
        recovery_amount: recovering ? input.recovery_amount : null,
      },
      reason: input.recovery_reason.length > 0 ? input.recovery_reason : null,
    });

    revalidatePath(ASSETS_PATH);
    revalidatePath(assetPath(incident.asset_id));
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
