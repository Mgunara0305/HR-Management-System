import { NextResponse } from "next/server";

import { getAdminSupabase } from "@/lib/database/admin";

/**
 * Health probe.
 *
 *   GET /api/health        liveness — is the process answering
 *   GET /api/health?deep=1 readiness — is the database answering too
 *
 * Signals 1 and 2 in `docs/MONITORING.md` are defined against an endpoint like
 * this, and there was not one. A monitor pointed at `/login` would have told
 * you the process was up while every query failed, because that page renders
 * without touching the database.
 *
 * Unauthenticated by design, and therefore deliberately thin: it reports
 * whether the system is answering, never anything about what is in it. No
 * counts, no versions of anything private, no configuration. An availability
 * probe that leaks is worse than no probe.
 *
 * Cached responses would defeat the point entirely.
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** A deep check must not hang a monitor. Fail fast and say so. */
const DB_TIMEOUT_MS = 3000;

export async function GET(request: Request) {
  const started = Date.now();
  const deep = new URL(request.url).searchParams.get("deep") === "1";

  if (!deep) {
    return NextResponse.json(
      { status: "ok", check: "liveness" },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  }

  let database: "ok" | "slow" | "unreachable" = "ok";
  let detail: string | undefined;

  try {
    const supabase = getAdminSupabase();
    // The cheapest possible round trip that still proves the database
    // answered: a head count over one small catalogue table. Anything larger
    // makes the probe itself a load source at monitoring frequency.
    const query = supabase
      .from("permissions")
      .select("id", { count: "exact", head: true });

    const result = await Promise.race([
      query,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), DB_TIMEOUT_MS),
      ),
    ]);

    if (result.error) {
      database = "unreachable";
      detail = result.error.code;
    }
  } catch (error) {
    database = "unreachable";
    detail = error instanceof Error ? error.message : "unknown";
  }

  const ms = Date.now() - started;
  if (database === "ok" && ms > 1000) database = "slow";

  return NextResponse.json(
    { status: database === "unreachable" ? "error" : "ok", check: "readiness", database, ms, detail },
    {
      // 503 rather than 200-with-a-body: a monitor should not have to parse
      // JSON to know the system is down, and most will not.
      status: database === "unreachable" ? 503 : 200,
      headers: { "cache-control": "no-store" },
    },
  );
}
