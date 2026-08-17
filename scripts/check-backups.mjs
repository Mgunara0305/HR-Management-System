/**
 * Check that backups are actually being taken, and report the recovery point
 * they imply (R-041).
 *
 *   node scripts/check-backups.mjs
 *   node scripts/check-backups.mjs --json
 *
 * Exit 0 when the backup posture matches what is documented, 1 when it does
 * not.
 *
 * ## Why this is a separate script from `check-signals.mjs`
 *
 * It needs `SUPABASE_ACCESS_TOKEN`, which is a **personal access token for the
 * whole Supabase account** — it can read and change every project on it, not
 * just this one. That is a far larger credential than the database URL, and
 * putting it into whatever runner ends up executing the signals check on a
 * schedule would be a real increase in blast radius for a check that needs to
 * run once a day.
 *
 * So this is deliberately a script a person runs, or that a *trusted* operator
 * environment runs. If you do schedule it, schedule it somewhere you would be
 * willing to keep an account credential.
 *
 * ## Why it exists
 *
 * The backup series had a 48-hour gap — no backup on 2026-08-11 — and a person
 * found it by reading the list by hand while investigating something else.
 * Nothing watched it and nothing would have. A schedule documented as nightly
 * that is not nightly hands you a recovery point you do not have, which is
 * worse than knowing you have none.
 *
 * The project reference is redacted in all output, so this is safe to paste
 * into a ticket.
 */
import { readFileSync } from "node:fs";

import { assessBackups, CADENCE_HOURS } from "./lib/backup-posture.mjs";

const JSON_OUT = process.argv.includes("--json");

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const readEnv = (key) =>
  env
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${key}=`))
    ?.slice(key.length + 1)
    .trim();

const token = readEnv("SUPABASE_ACCESS_TOKEN");
const projectUrl = readEnv("NEXT_PUBLIC_SUPABASE_URL");
if (!token || !projectUrl) {
  console.error(
    "SUPABASE_ACCESS_TOKEN and NEXT_PUBLIC_SUPABASE_URL required in .env.local",
  );
  process.exit(2);
}
const ref = new URL(projectUrl).hostname.split(".")[0];
const redactedRef = `${ref.slice(0, 4)}…${ref.slice(-4)}`;

const response = await fetch(
  `https://api.supabase.com/v1/projects/${ref}/database/backups`,
  { headers: { Authorization: `Bearer ${token}` } },
);
if (!response.ok) {
  console.error(`Management API returned ${response.status}`);
  process.exit(2);
}
const body = await response.json();

const backups = (body.backups ?? [])
  .map((b) => ({ at: new Date(b.inserted_at), status: b.status }))
  .sort((a, b) => b.at - a.at);

const { checks, widestGapHours, newestAgeHours } = assessBackups(
  backups,
  body.pitr_enabled === true,
  new Date(),
);
const failed = checks.filter((c) => c.state === "FAIL");

if (JSON_OUT) {
  console.log(
    JSON.stringify(
      {
        project: redactedRef,
        pitr_enabled: body.pitr_enabled === true,
        backups: backups.length,
        newest_age_hours: newestAgeHours === null ? null : +newestAgeHours.toFixed(1),
        widest_gap_hours: widestGapHours === null ? null : +widestGapHours.toFixed(1),
        failed: failed.length,
        checks,
      },
      null,
      2,
    ),
  );
} else {
  console.log(`\n# Backup posture — project ${redactedRef}\n`);
  for (const c of checks) {
    console.log(`  ${c.state === "FAIL" ? "FAIL" : "ok  "}  ${c.name}`);
    console.log(`        ${c.detail}`);
  }
  if (widestGapHours !== null) {
    console.log(
      `\nWorst observed recovery point in this window: ${widestGapHours.toFixed(0)}h of data.`,
    );
    console.log(
      `That is the measured figure. The documented cadence says ${CADENCE_HOURS}h.\n` +
        "Quote the measured one.",
    );
  }
  console.log(
    failed.length === 0 ? "\nbackup posture as documented" : `\n${failed.length} failed`,
  );
}

// `process.exitCode` rather than `process.exit()`. Exiting hard while fetch's
// keep-alive socket is still open trips a libuv assertion on Windows —
// `!(handle->flags & UV_HANDLE_CLOSING)` — which prints after the report and
// reads like the check itself crashed. Setting the code lets Node drain and
// exit on its own.
process.exitCode = failed.length === 0 ? 0 : 1;
