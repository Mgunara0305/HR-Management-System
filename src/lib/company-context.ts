import "server-only";

import { cookies } from "next/headers";

import type { AccessContext } from "@/lib/permissions";
import type { CompanyRow } from "@/lib/database/types";

export const ACTIVE_COMPANY_COOKIE = "ihrms_active_company";

/**
 * Resolve the active company for the current request: the cookie value when
 * it is still within the user's visible companies, otherwise the highest
 * company they can see. Returns null when the user has no company visibility.
 *
 * The fallback used to be `companies[0]`, which is whatever sorts first by
 * name. With one flat list of three that was arbitrary and harmless; against
 * the group tree it opened everybody on "Continental Treasures Mining" — a
 * mining subsidiary four levels down — when they could see all twenty-two.
 *
 * The right default is the top of the tree the viewer can actually reach: a
 * company whose parent is not in their visible set. For somebody scoped to the
 * group that is Ensign Holdings and the dashboard covers everything; for
 * somebody scoped to Tarand Investments it is Tarand, which is correctly their
 * whole world. Ties break by name, and a viewer with no root visible — which
 * should not happen — still gets a company rather than nothing.
 */
export async function getActiveCompany(
  ctx: AccessContext,
): Promise<CompanyRow | null> {
  const cookieStore = await cookies();
  const requested = cookieStore.get(ACTIVE_COMPANY_COOKIE)?.value;
  if (requested) {
    const match = ctx.companies.find((c) => c.id === requested);
    if (match) return match;
  }

  const visible = new Set(ctx.companies.map((c) => c.id));
  const roots = ctx.companies.filter(
    (c) => !c.parent_company_id || !visible.has(c.parent_company_id),
  );
  return roots[0] ?? ctx.companies[0] ?? null;
}
