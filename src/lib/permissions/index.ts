import "server-only";

import { cache } from "react";

import { getServerSupabase } from "@/lib/database/server";
import type { CompanyRow, ProfileRow } from "@/lib/database/types";
import { AppError } from "@/lib/errors";
import type { PermissionKey } from "@/lib/permissions/keys";

export interface AccessContext {
  userId: string;
  profile: ProfileRow;
  permissions: ReadonlySet<string>;
  /** Companies visible to this user (already filtered by RLS). */
  companies: CompanyRow[];
}

/**
 * Load the caller's identity, permission set, and visible companies.
 * Cached per request. Throws UNAUTHENTICATED when there is no active session
 * or the account has been deactivated.
 */
export const getAccessContext = cache(async (): Promise<AccessContext> => {
  const supabase = await getServerSupabase();

  // `getClaims()` rather than `getUser()`, and the difference is 305ms versus
  // 0.9ms on this project — a network round trip to the Auth server against a
  // local signature check. It is not a weaker check: this project uses
  // asymmetric signing keys, so the JWT is verified cryptographically against
  // the published JWKS. `getSession()` would be the unsafe option, because it
  // trusts the cookie without verifying anything; that is not what this is.
  //
  // It ran on every navigation. `cache()` deduplicates within one request, not
  // across them, so each move between modules paid for it again.
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || !userId) {
    throw new AppError("UNAUTHENTICATED", "You must sign in to continue.");
  }
  const user = { id: userId };

  const [{ data: profile }, { data: perms }, { data: companies }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).single(),
      supabase.rpc("current_user_permissions"),
      supabase
        .from("companies")
        .select("*")
        .eq("is_archived", false)
        .order("name"),
    ]);

  if (!profile || !profile.is_active) {
    throw new AppError("UNAUTHENTICATED", "This account is not active.");
  }

  return {
    userId: user.id,
    profile,
    permissions: new Set((perms ?? []).map((p) => p.permission_key)),
    companies: companies ?? [],
  };
});

/** Throw FORBIDDEN unless the caller holds the permission. */
export async function requirePermission(
  permission: PermissionKey,
): Promise<AccessContext> {
  const ctx = await getAccessContext();
  if (!ctx.permissions.has(permission)) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }
  return ctx;
}

/**
 * Throw FORBIDDEN unless the caller holds the permission for the given
 * company. Re-checked in the database so the answer matches RLS exactly.
 */
export async function requirePermissionInCompany(
  permission: PermissionKey,
  companyId: string,
): Promise<AccessContext> {
  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();
  const { data: allowed } = await supabase.rpc(
    "user_has_permission_in_company",
    { perm: permission, target_company: companyId },
  );
  if (!allowed) {
    throw new AppError(
      "OUTSIDE_APPROVAL_SCOPE",
      "You do not have permission for this company.",
    );
  }
  return ctx;
}

/** Non-throwing check used for navigation and UI gating. */
export async function hasPermission(
  permission: PermissionKey,
): Promise<boolean> {
  try {
    const ctx = await getAccessContext();
    return ctx.permissions.has(permission);
  } catch {
    return false;
  }
}
