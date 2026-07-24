/**
 * Central environment access. Client-safe values only in `publicEnv`;
 * everything else must be read through `serverEnv` inside server-only code.
 */

export const publicEnv = {
  appName:
    process.env.NEXT_PUBLIC_APP_NAME ??
    "Intelligent Human Resources Management System",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  defaultTimezone: process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE ?? "Africa/Harare",
  defaultCurrency: process.env.NEXT_PUBLIC_DEFAULT_CURRENCY ?? "USD",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
} as const;

export function assertPublicSupabaseEnv(): void {
  if (!publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see .env.example).",
    );
  }
}

/** True when the deployment has a Supabase project configured. */
export function isSupabaseConfigured(): boolean {
  return Boolean(publicEnv.supabaseUrl && publicEnv.supabaseAnonKey);
}
