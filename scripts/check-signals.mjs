/**
 * Compute the monitoring signals in `docs/MONITORING.md` that can be derived
 * from the database, and report each against its stated threshold.
 *
 *   node scripts/check-signals.mjs
 *   node scripts/check-signals.mjs --json     machine-readable, for a monitor
 *
 * This is not the alerting pipeline. It is the *query layer* underneath one:
 * fifteen signals were specified in prose and none of them had an
 * implementation, so there was no way to tell whether a threshold was even
 * computable, let alone whether it was currently breached. Nine of them are.
 *
 * Exit code is 0 when nothing is firing, 1 when something is, so a scheduler
 * can run this directly. `--json` prints one object per signal for a monitor
 * that would rather parse than read.
 *
 * What it deliberately does not print: any row content. A signal reports a
 * count and an identifier, never a name, an amount or a category value beyond
 * the one that defines the signal. §1 of MONITORING.md applies to this script
 * as much as to a log drain — the output is designed to be safe to ship to a
 * third-party monitoring service.
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const JSON_OUT = process.argv.includes("--json");

// ---------------------------------------------------------------------------
// Expected job cadence
// ---------------------------------------------------------------------------
// Signal 4 is "no successful run within its expected interval", and the
// expected interval is not in the database: `scheduled_jobs` exists, is
// readable by the settings page, and is empty. The real schedule lives in
// `vercel.json`, so that is what this reads. Deriving it from the deployment
// manifest is also the more honest source — a row in `scheduled_jobs` saying a
// job runs daily would not make it run daily.
//
// The tolerance is the cron period plus a grace margin, because a cron that
// fires at 01:00 and is checked at 01:00 the next day has not yet re-run.
const CRON_TO_KEY = {
  "/api/jobs/leave-accrual": "leave.monthly_accrual",
  "/api/jobs/carry-forward-expiry": "leave.carry_forward_expiry",
  "/api/jobs/detect-absences": "attendance.detect_absences",
  "/api/jobs/finalise-attendance": "attendance.finalise",
  "/api/jobs/expire-sanctions": "discipline.expire_sanctions",
  "/api/jobs/retention-sweep": "retention.sweep",
  "/api/jobs/expire-exports": "reports.expire_exports",
  "/api/jobs/onboarding-reminders": "onboarding.reminders",
  "/api/jobs/probation-reminders": "onboarding.probation_reminders",
  "/api/jobs/certificate-expiry": "training.certificate_expiry",
  "/api/jobs/performance-reminders": "performance.reminders",
  "/api/jobs/safety-reminders": "safety.reminders",
  "/api/jobs/relations-reminders": "relations.reminders",
  "/api/jobs/report-schedules": "reports.run_schedules",
  "/api/jobs/report-exports": "reports.process_exports",
};

/**
 * Period of a cron expression in hours, for the five shapes this project uses.
 * Not a general cron parser — a wrong answer here would produce a false alert,
 * so it refuses anything it does not recognise rather than guessing.
 */
function cronPeriodHours(expr) {
  const [min, hour, dom, month, dow] = expr.trim().split(/\s+/);
  if (month !== "*") return null;
  if (dom !== "*" && dow !== "*") return null;
  if (dom !== "*") return 24 * 31; // monthly, on a fixed day
  if (dow !== "*") return 24 * 7; // weekly
  if (hour !== "*") return 24; // daily at a fixed hour
  if (min !== "*") return 1; // hourly
  return null;
}

// A cron may fire late; alerting on the exact period produces noise. A quarter
// of the period, capped at a day, is enough slack for a delayed invocation
// without letting a stopped job hide for long.
const graceHours = (period) => Math.min(24, Math.max(1, period * 0.25));

// ---------------------------------------------------------------------------

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const dbUrl = env
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_DATABASE_URL="))
  ?.slice("SUPABASE_DATABASE_URL=".length)
  .trim();
if (!dbUrl) {
  console.error("SUPABASE_DATABASE_URL missing in .env.local");
  process.exit(2);
}

const client = new pg.Client({
  connectionString: dbUrl,
  ssl: { rejectUnauthorized: false },
});

const results = [];
/**
 * @param n      signal number in MONITORING.md §2
 * @param name   the signal's name there
 * @param firing whether the threshold is breached
 * @param detail a count and, at most, identifiers — never row content
 */
const signal = (n, name, firing, detail) =>
  results.push({ signal: n, name, state: firing ? "FIRING" : "ok", detail });

try {
  await client.connect();

  // -- 4. A scheduled job has not run --------------------------------------
  const crons = JSON.parse(
    readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
  ).crons;

  const lastRuns = new Map(
    (
      await client.query(
        `select job_key, max(finished_at) as last_success
           from job_runs where status = 'succeeded' group by job_key`,
      )
    ).rows.map((r) => [r.job_key, r.last_success]),
  );

  const stale = [];
  const unparsed = [];
  for (const cron of crons) {
    const key = CRON_TO_KEY[cron.path];
    if (!key) {
      unparsed.push(`${cron.path} has no ledger key`);
      continue;
    }
    const period = cronPeriodHours(cron.schedule);
    if (period === null) {
      unparsed.push(`${cron.path} schedule "${cron.schedule}" not recognised`);
      continue;
    }
    const budget = period + graceHours(period);
    const last = lastRuns.get(key);
    const ageHours = last ? (Date.now() - new Date(last).getTime()) / 3.6e6 : null;
    if (ageHours === null) stale.push(`${key} has never succeeded`);
    else if (ageHours > budget)
      stale.push(`${key} ${Math.round(ageHours)}h ago, budget ${Math.round(budget)}h`);
  }
  signal(
    4,
    "A scheduled job has not run",
    stale.length > 0,
    stale.length
      ? `${stale.length} of ${crons.length}: ${stale.join("; ")}`
      : `all ${crons.length} within their cadence`,
  );
  if (unparsed.length) {
    // Not a signal — a hole in this script's coverage. Silence here would read
    // as "checked and fine", which is the failure mode signal 4 exists to stop.
    signal(4.1, "Jobs this check could not evaluate", true, unparsed.join("; "));
  }

  // -- 5. A scheduled job failed -------------------------------------------
  const failed = (
    await client.query(
      `select job_key, count(*)::int as n, max(finished_at) as latest
         from job_runs where status = 'failed' group by job_key order by job_key`,
    )
  ).rows;
  signal(
    5,
    "A scheduled job failed",
    failed.length > 0,
    failed.length
      ? failed.map((r) => `${r.job_key} x${r.n}`).join(", ")
      : "no failed runs in the ledger",
  );

  // -- 6. Export jobs stuck -------------------------------------------------
  const stuckExports = (
    await client.query(
      `select count(*)::int as n
         from report_export_jobs
        where status in ('queued', 'running')
          and requested_at < now() - interval '30 minutes'`,
    )
  ).rows[0].n;
  signal(
    6,
    "Export jobs stuck",
    stuckExports > 0,
    `${stuckExports} queued or running for over 30 minutes`,
  );

  // -- 7. Export artefacts not sweeping -------------------------------------
  // An artefact past its expiry is personal data outliving its window. The
  // sweep job (`reports.expire_exports`) should have removed the object and
  // moved the row to `expired`; a `succeeded` row still holding a storage path
  // two hours after expiry means it has not.
  const unswept = (
    await client.query(
      `select count(*)::int as n
         from report_export_jobs
        where status = 'succeeded'
          and storage_path is not null
          and expires_at is not null
          and expires_at < now() - interval '2 hours'`,
    )
  ).rows[0].n;
  signal(
    7,
    "Export artefacts not sweeping",
    unswept > 0,
    `${unswept} artefacts past expiry by over 2 hours`,
  );

  // -- 8. Payroll run stalled -----------------------------------------------
  // `updated_at` rather than `created_at`: a run legitimately sits in draft for
  // days before anyone calculates it, and the stall being watched for is
  // "started calculating and stopped", not "exists".
  const stalled = (
    await client.query(
      `select count(*)::int as n
         from payroll_runs
        where status = 'calculating'
          and updated_at < now() - interval '30 minutes'`,
    )
  ).rows[0].n;
  signal(8, "Payroll run stalled", stalled > 0, `${stalled} calculating for over 30 minutes`);

  // -- 9. Retention run skipped records -------------------------------------
  const skipped = (
    await client.query(
      `select count(*)::int as runs, coalesce(sum(skipped_at_execution), 0)::int as total
         from retention_runs where coalesce(skipped_at_execution, 0) > 0`,
    )
  ).rows[0];
  signal(
    9,
    "Retention run skipped records",
    skipped.runs > 0,
    `${skipped.total} records skipped across ${skipped.runs} runs`,
  );

  // -- 12. Sensitive role assignment ----------------------------------------
  // Resolved through `role_permissions` rather than a hardcoded role list: the
  // signal is about who can approve payroll or grant roles, and which named
  // role carries that permission is configuration, not a constant.
  const sensitiveGrants = (
    await client.query(
      `select r.key as role_key, count(*)::int as n
         from user_roles ur
         join roles r on r.id = ur.role_id
        where ur.created_at > now() - interval '24 hours'
          and exists (
            select 1 from role_permissions rp
              join permissions p on p.id = rp.permission_id
             where rp.role_id = r.id
               and p.key in ('roles.manage', 'payroll.approve', 'users.manage'))
        group by r.key order by r.key`,
    )
  ).rows;
  signal(
    12,
    "Sensitive role assignment",
    sensitiveGrants.length > 0,
    sensitiveGrants.length
      ? sensitiveGrants.map((r) => `${r.role_key} x${r.n}`).join(", ")
      : "no privileged role granted in the last 24 hours",
  );

  // -- 13. Sensitive export taken -------------------------------------------
  const sensitiveExports = (
    await client.query(
      `select data_category, count(*)::int as n
         from report_exports
        where exported_at > now() - interval '24 hours'
          and data_category in ('payroll', 'medical', 'disciplinary')
        group by data_category order by data_category`,
    )
  ).rows;
  signal(
    13,
    "Sensitive export taken",
    sensitiveExports.length > 0,
    sensitiveExports.length
      ? sensitiveExports.map((r) => `${r.data_category} x${r.n}`).join(", ")
      : "no payroll, medical or disciplinary export in the last 24 hours",
  );

  // -- 3. Connection pool saturation ----------------------------------------
  // Approximate: this reads the database's own connection count, not the
  // pooler's. It will not see a pooler saturated by clients queuing in front of
  // it, so it is a floor on the problem rather than a measure of it.
  const conns = (
    await client.query(
      `select count(*)::int as used,
              current_setting('max_connections')::int as cap
         from pg_stat_activity`,
    )
  ).rows[0];
  const pct = Math.round((conns.used / conns.cap) * 100);
  signal(
    3,
    "Connection saturation (database, not pooler)",
    pct > 85,
    `${conns.used} of ${conns.cap} backends, ${pct}%`,
  );

  // -- 15. Storage growth ---------------------------------------------------
  // Signal 15 is "the bucket grows without the sweep reducing it", which needs
  // a series to answer. One reading cannot; what it can report is the standing
  // size and how much of it is past expiry, which is the part that should not
  // be there at all.
  //
  // Read from `storage.objects`, not from `report_export_jobs.storage_path`.
  // `expire_export_artefacts` sets `status = 'expired'` and *returns* the path
  // for the caller to delete from Storage — it does not null the column. So a
  // row with a storage path is not evidence of an object: of the 88 rows
  // carrying one here, 80 name objects the sweep already removed. Counting the
  // column reported ten times the real figure.
  const bucket = (
    await client.query(
      `select count(*)::int as objects,
              coalesce(sum((o.metadata->>'size')::bigint), 0)::bigint as bytes,
              count(*) filter (where j.expires_at < now())::int as expired_objects,
              coalesce(sum((o.metadata->>'size')::bigint)
                       filter (where j.expires_at < now()), 0)::bigint as expired_bytes
         from storage.objects o
         left join report_export_jobs j on j.storage_path = o.name
        where o.bucket_id = 'report-exports'`,
    )
  ).rows[0];
  const mb = (b) => (Number(b) / 1048576).toFixed(2);
  signal(
    15,
    "Export storage held",
    bucket.expired_objects > 0,
    `${bucket.objects} objects, ${mb(bucket.bytes)}MB in the bucket; ` +
      `${bucket.expired_objects} past expiry (${mb(bucket.expired_bytes)}MB)`,
  );
} finally {
  await client.end();
}

const firing = results.filter((r) => r.state === "FIRING");

if (JSON_OUT) {
  console.log(JSON.stringify({ firing: firing.length, signals: results }, null, 2));
} else {
  console.log("\n# Monitoring signals — docs/MONITORING.md §2\n");
  for (const r of results.sort((a, b) => a.signal - b.signal)) {
    const tag = r.state === "FIRING" ? "FIRING" : "ok    ";
    console.log(`  ${tag}  ${String(r.signal).padEnd(4)} ${r.name}`);
    console.log(`          ${r.detail}`);
  }
  console.log(
    firing.length === 0
      ? "\nno signal is firing"
      : `\n${firing.length} firing`,
  );
  console.log(
    "\nNot computable from the database: 1, 2 (use /api/health), 10, 11 (auth and\n" +
      "PostgREST logs), 14 (needs pg_stat_statements against the load-test budgets).",
  );
}

process.exit(firing.length === 0 ? 0 : 1);
