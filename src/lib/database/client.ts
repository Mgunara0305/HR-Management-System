"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { assertPublicSupabaseEnv, publicEnv } from "@/lib/env";
import type { Database } from "@/lib/database/types";

let browserClient: SupabaseClient<Database> | undefined;

/** Browser Supabase client (anon key only, RLS enforced). */
export function getBrowserSupabase(): SupabaseClient<Database> {
  assertPublicSupabaseEnv();
  browserClient ??= createBrowserClient<Database>(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
  );
  return browserClient;
}
