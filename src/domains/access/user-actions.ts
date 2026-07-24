"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAdminSupabase } from "@/lib/database/admin";
import type { Database } from "@/lib/database/types";
import { publicEnv } from "@/lib/env";
import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import {
  fail,
  ok,
  toActionResult,
  type ActionResult,
} from "@/lib/errors";
import {
  emailSchema,
  formDataToObject,
  nameSchema,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

/** Optional UUID form field: empty string means "not selected". */
const optionalUuid = uuidSchema
  .nullable()
  .or(z.literal("").transform(() => null))
  .optional();

const inviteSchema = z.object({
  email: emailSchema,
  full_name: nameSchema,
  role_id: uuidSchema,
  company_id: optionalUuid,
  grant_scope_company_id: optionalUuid,
});

const assignRoleSchema = z.object({
  user_id: uuidSchema,
  role_id: uuidSchema,
  company_id: optionalUuid,
});

const grantScopeSchema = z.object({
  user_id: uuidSchema,
  company_id: uuidSchema,
});

/**
 * Invite a new user by email. Requires the server service-role key because
 * invitations go through the Supabase auth admin API. The auth trigger
 * creates the profile row; we then set the display name, assign the initial
 * role, and optionally grant a company scope.
 */
export async function inviteUserAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await requirePermission(PERMISSIONS.USERS_MANAGE);
    const input = parseOrThrow(inviteSchema, formDataToObject(formData));

    let admin: SupabaseClient<Database>;
    try {
      admin = getAdminSupabase();
    } catch {
      return fail(
        "NOT_CONFIGURED",
        "User invitations require the server service-role key. See .env.example.",
      );
    }

    const { data, error } = await admin.auth.admin.inviteUserByEmail(
      input.email,
      {
        data: { full_name: input.full_name },
        redirectTo: publicEnv.appUrl + "/auth/confirm?next=/welcome",
      },
    );

    if (error || !data.user) {
      if (error?.code === "email_exists" || error?.status === 422) {
        return fail("CONFLICT", "A user with that email already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not send the invitation.");
    }

    const newUserId = data.user.id;

    // The auth trigger creates the profile; ensure the display name is set.
    await admin.from("profiles").upsert({
      id: newUserId,
      email: input.email,
      full_name: input.full_name,
    });

    // Role and scope inserts run as the acting user so RLS applies.
    const supabase = await getServerSupabase();

    const { error: roleError } = await supabase.from("user_roles").insert({
      user_id: newUserId,
      role_id: input.role_id,
      company_id: input.company_id ?? null,
      assigned_by: ctx.userId,
    });

    if (input.grant_scope_company_id) {
      await supabase.from("user_company_scopes").insert({
        user_id: newUserId,
        company_id: input.grant_scope_company_id,
        granted_by: ctx.userId,
      });
    }

    // Never put the email address in audit values.
    await writeAudit({
      action: "user.invited",
      entityType: "profiles",
      entityId: newUserId,
      newValues: {
        full_name: input.full_name,
        role_id: input.role_id,
        company_id: input.company_id ?? null,
      },
    });

    revalidatePath("/admin/users");

    if (roleError) {
      return fail(
        "INTERNAL_ERROR",
        "The invitation was sent but the role could not be assigned. Assign it from the user list.",
      );
    }
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function assignRoleAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await requirePermission(PERMISSIONS.USERS_MANAGE);
    const input = parseOrThrow(assignRoleSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { error } = await supabase.from("user_roles").insert({
      user_id: input.user_id,
      role_id: input.role_id,
      company_id: input.company_id ?? null,
      assigned_by: ctx.userId,
    });

    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That role is already assigned.");
      }
      return fail("INTERNAL_ERROR", "Could not assign the role.");
    }

    const { data: role } = await supabase
      .from("roles")
      .select("key")
      .eq("id", input.role_id)
      .single();

    await writeAudit({
      action: "user.role_assigned",
      entityType: "profiles",
      entityId: input.user_id,
      companyId: input.company_id ?? null,
      newValues: {
        role_key: role?.key ?? input.role_id,
        company_id: input.company_id ?? null,
      },
    });

    revalidatePath("/admin/users");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function removeRoleAction(
  userRoleId: string,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, userRoleId);
    await requirePermission(PERMISSIONS.USERS_MANAGE);
    const supabase = await getServerSupabase();

    const { data: existing } = await supabase
      .from("user_roles")
      .select("user_id, role_id, company_id")
      .eq("id", id)
      .single();
    if (!existing) return fail("NOT_FOUND", "Role assignment not found.");

    const { error } = await supabase.from("user_roles").delete().eq("id", id);
    if (error) {
      return fail("INTERNAL_ERROR", "Could not remove the role assignment.");
    }

    await writeAudit({
      action: "user.role_removed",
      entityType: "profiles",
      entityId: existing.user_id,
      companyId: existing.company_id,
      previousValues: {
        role_id: existing.role_id,
        company_id: existing.company_id,
      },
    });

    revalidatePath("/admin/users");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function grantCompanyScopeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await requirePermission(PERMISSIONS.USERS_MANAGE);
    const input = parseOrThrow(grantScopeSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { error } = await supabase.from("user_company_scopes").insert({
      user_id: input.user_id,
      company_id: input.company_id,
      granted_by: ctx.userId,
    });

    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That company scope is already granted.");
      }
      return fail("INTERNAL_ERROR", "Could not grant the company scope.");
    }

    await writeAudit({
      action: "user.scope_granted",
      entityType: "profiles",
      entityId: input.user_id,
      companyId: input.company_id,
      newValues: { company_id: input.company_id },
    });

    revalidatePath("/admin/users");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function revokeCompanyScopeAction(
  scopeId: string,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, scopeId);
    await requirePermission(PERMISSIONS.USERS_MANAGE);
    const supabase = await getServerSupabase();

    const { data: existing } = await supabase
      .from("user_company_scopes")
      .select("user_id, company_id")
      .eq("id", id)
      .single();
    if (!existing) return fail("NOT_FOUND", "Company scope not found.");

    const { error } = await supabase
      .from("user_company_scopes")
      .delete()
      .eq("id", id);
    if (error) {
      return fail("INTERNAL_ERROR", "Could not revoke the company scope.");
    }

    await writeAudit({
      action: "user.scope_revoked",
      entityType: "profiles",
      entityId: existing.user_id,
      companyId: existing.company_id,
      previousValues: { company_id: existing.company_id },
    });

    revalidatePath("/admin/users");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function setUserActiveAction(
  userId: string,
  active: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, userId);
    const ctx = await requirePermission(PERMISSIONS.USERS_MANAGE);

    if (!active && id === ctx.userId) {
      return fail(
        "VALIDATION_ERROR",
        "You cannot deactivate your own account",
      );
    }

    const supabase = await getServerSupabase();
    const { error } = await supabase
      .from("profiles")
      .update({
        is_active: active,
        deactivated_at: active ? null : new Date().toISOString(),
        deactivated_by: active ? null : ctx.userId,
      })
      .eq("id", id);
    if (error) {
      return fail("INTERNAL_ERROR", "Could not update the account status.");
    }

    // Best effort: block or unblock sign-in at the auth layer too. The RLS
    // is_active check already locks a deactivated account out of all data.
    try {
      const admin = getAdminSupabase();
      await admin.auth.admin.updateUserById(id, {
        ban_duration: active ? "none" : "876600h",
      });
    } catch {
      // Service key not configured — profile deactivation still applies.
    }

    await writeAudit({
      action: active ? "user.reactivated" : "user.deactivated",
      entityType: "profiles",
      entityId: id,
    });

    revalidatePath("/admin/users");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
