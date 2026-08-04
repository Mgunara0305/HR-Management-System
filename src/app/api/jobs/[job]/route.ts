import { timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { getAdminSupabase } from "@/lib/database/admin";
import { log } from "@/lib/logging";
import {
  processExportJobs,
  sweepExpiredArtefacts,
} from "@/lib/reports/worker";

/**
 * Scheduled-job endpoint (Vercel Cron or any scheduler).
 *
 *   GET  /api/jobs/<job>  with `Authorization: Bearer $CRON_SECRET`  (Vercel Cron)
 *   POST /api/jobs/<job>  with `x-cron-secret: $CRON_SECRET`         (anything else)
 *
 * Every run is recorded in job_runs with an idempotency key per logical
 * period; the underlying SQL functions are themselves idempotent, so retries
 * never duplicate accruals, absences, or notifications. Vercel documents cron
 * delivery as best-effort — it may skip a run or deliver one twice — so that
 * ledger is load-bearing rather than belt and braces.
 *
 * Vercel does not retry a failed invocation, and it does not follow redirects:
 * a 3xx is treated as a completed job. That is why `/api/jobs/` is in the proxy
 * allow-list; without it every run would "succeed" having done nothing.
 */

const JOBS = {
  "leave-accrual": {
    jobKey: "leave.monthly_accrual",
    // Previous calendar month
    logicalKey: (now: Date) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      return d.toISOString().slice(0, 7);
    },
    run: async (admin: ReturnType<typeof getAdminSupabase>, now: Date) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      return admin.rpc("run_leave_accrual", {
        p_period: d.toISOString().slice(0, 10),
      });
    },
  },
  "carry-forward-expiry": {
    jobKey: "leave.carry_forward_expiry",
    logicalKey: (now: Date) => now.toISOString().slice(0, 10),
    run: async (admin: ReturnType<typeof getAdminSupabase>) =>
      admin.rpc("run_carry_forward_expiry", {}),
  },
  "detect-absences": {
    jobKey: "attendance.detect_absences",
    logicalKey: (now: Date) => {
      const d = new Date(now.getTime() - 24 * 3600 * 1000);
      return d.toISOString().slice(0, 10);
    },
    run: async (admin: ReturnType<typeof getAdminSupabase>, now: Date) => {
      const d = new Date(now.getTime() - 24 * 3600 * 1000);
      return admin.rpc("detect_absences", { p_date: d.toISOString().slice(0, 10) });
    },
  },
  "finalise-attendance": {
    jobKey: "attendance.finalise",
    logicalKey: (now: Date) => {
      const d = new Date(now.getTime() - 48 * 3600 * 1000);
      return d.toISOString().slice(0, 10);
    },
    run: async (admin: ReturnType<typeof getAdminSupabase>, now: Date) => {
      const d = new Date(now.getTime() - 48 * 3600 * 1000);
      return admin.rpc("finalise_attendance", { p_date: d.toISOString().slice(0, 10) });
    },
  },
  // Phase 5. Each underlying function dedupes on the notification logical key,
  // so a retry or an accidental double schedule delivers nothing twice.
  "onboarding-reminders": {
    jobKey: "onboarding.reminders",
    logicalKey: (now: Date) => now.toISOString().slice(0, 10),
    run: async (admin: ReturnType<typeof getAdminSupabase>) =>
      admin.rpc("run_onboarding_reminders"),
  },
  "certificate-expiry": {
    jobKey: "training.certificate_expiry",
    logicalKey: (now: Date) => now.toISOString().slice(0, 10),
    run: async (admin: ReturnType<typeof getAdminSupabase>) =>
      admin.rpc("run_certificate_expiry_notices", {}),
  },
  "probation-reminders": {
    jobKey: "onboarding.probation_reminders",
    logicalKey: (now: Date) => now.toISOString().slice(0, 10),
    run: async (admin: ReturnType<typeof getAdminSupabase>) =>
      admin.rpc("run_probation_reminders", {}),
  },
  "performance-reminders": {
    jobKey: "performance.reminders",
    logicalKey: (now: Date) => now.toISOString().slice(0, 10),
    run: async (admin: ReturnType<typeof getAdminSupabase>) =>
      admin.rpc("run_performance_reminders"),
  },
  // Phase 6.
  "safety-reminders": {
    jobKey: "safety.reminders",
    logicalKey: (now: Date) => now.toISOString().slice(0, 10),
    run: async (admin: ReturnType<typeof getAdminSupabase>) =>
      admin.rpc("run_hse_reminders"),
  },
  "relations-reminders": {
    jobKey: "relations.reminders",
    logicalKey: (now: Date) => now.toISOString().slice(0, 10),
    run: async (admin: ReturnType<typeof getAdminSupabase>) =>
      admin.rpc("run_relations_reminders"),
  },
  "expire-sanctions": {
    jobKey: "discipline.expire_sanctions",
    logicalKey: (now: Date) => now.toISOString().slice(0, 10),
    run: async (admin: ReturnType<typeof getAdminSupabase>) =>
      admin.rpc("expire_disciplinary_sanctions"),
  },
  // Phase 8. Each recipient's permission is re-checked at send time rather
  // than when the schedule was created, so a schedule set up months ago stops
  // delivering to somebody who has since changed role. A skipped recipient is
  // recorded in the export log with the reason.
  "report-schedules": {
    jobKey: "reports.run_schedules",
    logicalKey: (now: Date) => now.toISOString().slice(0, 10),
    run: async (admin: ReturnType<typeof getAdminSupabase>, now: Date) =>
      admin.rpc("run_report_schedules", {
        p_on: now.toISOString().slice(0, 10),
      }),
  },
  // Release candidate. Both of these DRAIN rather than compute a period, so
  // they are marked `drain` and are not deduplicated. Period idempotency is
  // right for accrual — running July's twice would accrue twice — and wrong
  // here: a sweep that only got through half the expired artefacts before
  // timing out must be able to run again immediately, and refusing it because
  // "the hourly sweep already ran" leaves live files past their expiry. The
  // work these two do is idempotent by construction anyway: `skip locked` stops
  // two workers claiming the same job, and an already-swept artefact is simply
  // no longer selected.
  "report-exports": {
    jobKey: "reports.process_exports",
    drain: true,
    logicalKey: (now: Date) => now.toISOString(),
    run: async () => {
      const result = await processExportJobs(5);
      return { data: result as unknown, error: null };
    },
  },
  // An export is a snapshot of what somebody could read on the day they asked.
  // Left in place it becomes a copy of last quarter's salaries outliving the
  // access rights of the person who made it, so the bytes are deleted.
  "expire-exports": {
    jobKey: "reports.expire_exports",
    drain: true,
    logicalKey: (now: Date) => now.toISOString(),
    run: async () => {
      const result = await sweepExpiredArtefacts(500);
      return { data: result as unknown, error: null };
    },
  },
  // Carries out retention runs a second person has already approved. It never
  // decides what to delete — that list was built by a preview and reviewed by
  // a human — and it re-checks every exemption before touching anything, so a
  // hold placed since the approval wins.
  "retention-sweep": {
    jobKey: "retention.sweep",
    drain: true,
    logicalKey: (now: Date) => now.toISOString(),
    run: async (admin: ReturnType<typeof getAdminSupabase>) =>
      admin.rpc("run_retention_sweep"),
  },
} as const;

/**
 * Constant-time compare, so a wrong secret takes the same time as a right one
 * whatever the shared prefix. `timingSafeEqual` throws on a length mismatch —
 * which is itself a disclosure — so the lengths are checked first and the
 * result folded in rather than returned early.
 */
function secretMatches(offered: string | null, expected: string): boolean {
  if (!offered) return false;
  const a = Buffer.from(offered);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Two callers, two conventions, and neither is optional.
 *
 * Vercel Cron issues a **GET** and sends the secret as `Authorization: Bearer
 * <CRON_SECRET>` — that is the platform's contract and it cannot be configured.
 * This endpoint accepted only POST with `x-cron-secret`, so every scheduled
 * invocation would have been answered 405 and no job would ever have run.
 *
 * That is the same failure as the proxy redirect and the missing service_role
 * grants, arriving by a third route: the jobs work perfectly when called the
 * way the tests call them, and the scheduler cannot call them that way.
 * `x-cron-secret` stays for the harnesses and for any external scheduler.
 */
function authorise(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const bearer = request.headers.get("authorization");
  if (bearer?.startsWith("Bearer ") && secretMatches(bearer.slice(7), secret)) {
    return true;
  }
  return secretMatches(request.headers.get("x-cron-secret"), secret);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ job: string }> },
) {
  return runJob(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ job: string }> },
) {
  return runJob(request, context);
}

async function runJob(
  request: NextRequest,
  context: { params: Promise<{ job: string }> },
) {
  if (!authorise(request)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  const { job } = await context.params;
  const config = JOBS[job as keyof typeof JOBS];
  if (!config) {
    return NextResponse.json({ error: "unknown job" }, { status: 404 });
  }

  const admin = getAdminSupabase();
  const now = new Date();
  const logicalKey = config.logicalKey(now);

  // Job-run ledger idempotency: a completed run for the period short-circuits.
  // Drain jobs opt out — see the note on them above.
  const isDrain = "drain" in config && config.drain === true;
  const { data: existing } = isDrain
    ? { data: null }
    : await admin
        .from("job_runs")
        .select("id, status")
        .eq("job_key", config.jobKey)
        .eq("logical_key", logicalKey)
        .maybeSingle();
  if (existing?.status === "succeeded") {
    return NextResponse.json({ skipped: true, reason: "already ran", logicalKey });
  }

  const { data: runRow } = existing
    ? { data: existing }
    : await admin
        .from("job_runs")
        .insert({ job_key: config.jobKey, logical_key: logicalKey })
        .select("id")
        .single();

  try {
    const { data, error } = await config.run(admin, now);
    if (error) throw new Error(error.message);

    await admin
      .from("job_runs")
      .update({
        status: "succeeded",
        finished_at: new Date().toISOString(),
        detail: (data ?? {}) as import("@/lib/database/types").Json,
      })
      .eq("id", runRow!.id);

    return NextResponse.json({ ok: true, logicalKey, result: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown";
    log.error("job.failed", { job: config.jobKey, logicalKey, error: message });
    if (runRow) {
      await admin
        .from("job_runs")
        .update({
          status: "failed",
          finished_at: new Date().toISOString(),
          error: message,
        })
        .eq("id", runRow.id);
    }
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
