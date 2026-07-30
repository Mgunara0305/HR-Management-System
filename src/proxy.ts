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
  const {
    data: { user },
  } = await supabase.auth.getUser();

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
