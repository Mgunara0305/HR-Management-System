import "server-only";

import { cookies } from "next/headers";

import type { AccessContext } from "@/lib/permissions";
import type { CompanyRow } from "@/lib/database/types";

export const ACTIVE_COMPANY_COOKIE = "ihrms_active_company";

/**
 * Resolve the active company for the current request: the cookie value when
 * it is still within the user's visible companies, otherwise the first
 * visible company. Returns null when the user has no company visibility.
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
  return ctx.companies[0] ?? null;
}
