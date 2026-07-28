import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getServerSupabase } from "@/lib/database/server";
import type { Database, Tables } from "@/lib/database/database.types";
import { assertPublicSupabaseEnv, publicEnv } from "@/lib/env";

/**
 * Row aliases over the generated schema (ADR-006).
 *
 * These were hand-written while `database.types.ts` lagged the Phase 6
 * migrations. The generated file has caught up, so the shapes now come from
 * it and cannot drift from the database.
 */

export type WhistleblowingReportRow = Tables<"whistleblowing_reports">;
export type WhistleblowingMessageRow = Tables<"whistleblowing_messages">;
export type WhistleblowingInvestigationRow = Tables<"whistleblowing_investigations">;

/**
 * The request-scoped client. Still the signed-in user's client — row level
 * security applies exactly as it does everywhere else.
 */
export const getWhistleblowingSupabase = getServerSupabase;

/**
 * A client with **no session at all**, for the two anonymous RPCs.
 *
 * `submit_anonymous_report` and `open_anonymous_report` are granted to `anon`
 * precisely so that raising or checking a concern needs no account. Using the
 * signed-in user's client would attach their JWT to the request for no reason;
 * this one carries nothing, so the database is never in a position to know who
 * lodged or opened an anonymous report. Both functions are `security definer`
 * and are the only things this client is used for.
 */
export function getAnonymousReportingSupabase(): SupabaseClient<Database> {
  assertPublicSupabaseEnv();
  return createClient<Database>(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
