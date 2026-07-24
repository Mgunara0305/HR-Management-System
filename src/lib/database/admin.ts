import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";
import type { Database } from "@/lib/database/types";

/**
 * Service-role client. Bypasses RLS — use only inside server modules that
 * have already performed their own permission checks (user administration,
 * background jobs, login-failure recording). Never import from client code;
 * the `server-only` import makes that a build error.
 */
export function getAdminSupabase(): SupabaseClient<Database> {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!publicEnv.supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Service-role Supabase is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server (never in the browser).",
    );
  }
  return createClient<Database>(publicEnv.supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
