import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

import { isSupabaseConfigured, publicEnv } from "@/lib/env";

const PUBLIC_PATHS = new Set([
  "/login",
  "/forgot-password",
  "/setup-required",
]);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/auth/")) return true;
  // Scheduled jobs arrive from a scheduler, which has no session and never
  // will. They are not unauthenticated: the route requires `x-cron-secret` and
  // returns 401 without it. Sending them to the sign-in page instead meant
  // every job in the system — leave accrual, absence detection, attendance
  // finalisation, report schedules — was answered with a redirect and never
  // ran. The SQL functions were all tested directly, so nothing noticed.
  if (pathname.startsWith("/api/jobs/")) return true;
  // The availability probe, for the same reason: a monitor has no session, and
  // answering it with a redirect to the sign-in page would report the system
  // as healthy no matter what state it was actually in. It exposes nothing
  // beyond whether the process and the database are answering.
  if (pathname === "/api/health") return true;
  return false;
}

/**
 * Session-refresh and route-protection proxy (Next 16 replacement for
 * middleware). Keeps Supabase auth cookies fresh and redirects
 * unauthenticated visitors to the sign-in page.
 */
export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Without Supabase configuration the app can only show setup guidance.
  if (!isSupabaseConfigured()) {
    if (pathname === "/setup-required") return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = "/setup-required";
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Refresh the session if needed; do not run app logic here.
  //
  // `getClaims()` verifies the JWT against the project's published signing keys
  // locally — 0.9ms here, against 305ms for `getUser()`, which asks the Auth
  // server. Both verify; only one crosses the network, and this ran on every
  // single request including every client-side navigation.
  //
  // The cookie handling above still refreshes an expired session, and this
  // decides a redirect, not an authorisation. The real gates are unchanged and
  // downstream: `getAccessContext()` builds the permission set, every server
  // action goes through `requirePermission`, and row level security is forced
  // on all 285 tables. A wrong answer here would send someone to the login page
  // or let them reach a route that then refuses them — it cannot expose a row.
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null;

  if (!user && !isPublicPath(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (user && (pathname === "/login" || pathname === "/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and images.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
