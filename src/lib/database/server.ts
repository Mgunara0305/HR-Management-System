import "server-only";

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { assertPublicSupabaseEnv, publicEnv } from "@/lib/env";
import type { Database } from "@/lib/database/types";

/**
 * Request-scoped Supabase client for Server Components, Server Actions, and
 * Route Handlers. Runs as the signed-in user; RLS applies to every query.
 */
export async function getServerSupabase(): Promise<SupabaseClient<Database>> {
  // Touch the request cookies before asserting configuration: during a
  // production build with no env vars this marks the route dynamic (build
  // proceeds) instead of failing the prerender with a config error.
  const cookieStore = await cookies();
  assertPublicSupabaseEnv();

  return createServerClient<Database>(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component where cookies are read-only.
            // Session refresh is handled by the proxy middleware instead.
          }
        },
      },
    },
  );
}
