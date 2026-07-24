import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";

import { getServerSupabase } from "@/lib/database/server";

/**
 * Handles Supabase email links (invite, recovery, email change). Verifies the
 * token hash, establishes a session, and forwards to the requested page.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? "/dashboard";

  // Only allow internal redirect targets.
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

  if (tokenHash && type) {
    const supabase = await getServerSupabase();
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      const destination =
        type === "invite"
          ? "/welcome"
          : type === "recovery"
            ? "/reset-password"
            : safeNext;
      return NextResponse.redirect(new URL(destination, request.url));
    }
  }

  return NextResponse.redirect(
    new URL("/login?error=link_expired", request.url),
  );
}
