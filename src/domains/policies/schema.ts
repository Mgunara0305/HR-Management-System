import "server-only";

import { getServerSupabase } from "@/lib/database/server";
import type { Database, Tables } from "@/lib/database/database.types";

/**
 * Row aliases over the generated schema (ADR-006).
 *
 * These were hand-written while `database.types.ts` lagged the Phase 6
 * migrations. The generated file has caught up, so the shapes now come from
 * it and cannot drift from the database.
 */

export type PolicyRow = Tables<"policies">;
export type PolicyVersionRow = Tables<"policy_versions">;
export type PolicyAcknowledgementRow = Tables<"policy_acknowledgements">;

/** Shapes returned by database functions, which have no generated row type. */
export type OutstandingAcknowledgementRow = {
  version_id: string;
  policy_code: string;
  policy_title: string;
  version_number: number;
  effective_from: string;
  due_on: string;
  is_overdue: boolean;
};

/** Retained for call sites that name the schema explicitly. */
export type PolicyDatabase = Database;

/**
 * The request-scoped client. Still the signed-in user's client — row level
 * security applies exactly as it does everywhere else.
 */
export const getPolicySupabase = getServerSupabase;
