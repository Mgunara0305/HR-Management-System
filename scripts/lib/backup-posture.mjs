/**
 * Analyse a Supabase backup series (R-041).
 *
 * Pure, so it can be tested against series that have not happened yet. The
 * gap check fired against real data the day it was written; the freshness,
 * completion and retention checks did not, and a check whose alarm has never
 * been heard is the thing `docs/MONITORING.md` warns about at length. They are
 * exercised by `tests/unit/backup-posture.test.ts` instead.
 */

/** Supabase takes daily physical backups; observed here at ~05:55–06:00 UTC. */
export const CADENCE_HOURS = 24;
/**
 * A backup may run late. A quarter of the period, the same reasoning as the
 * job-cadence check in `check-signals.mjs`: enough slack for a delayed run,
 * not enough for a stopped one to hide.
 */
export const GRACE_HOURS = 6;
export const EXPECTED_RETENTION_DAYS = 7;

const hoursBetween = (later, earlier) => (later - earlier) / 3.6e6;

/**
 * @param backups {{at: Date, status: string}[]} newest first
 * @param now     {Date}
 * @returns {{checks: {name: string, state: "ok"|"FAIL", detail: string}[],
 *            widestGapHours: number|null, newestAgeHours: number|null}}
 */
export function assessBackups(backups, pitrEnabled, now) {
  const checks = [];
  const check = (name, ok, detail) =>
    checks.push({ name, state: ok ? "ok" : "FAIL", detail });

  check("backups exist", backups.length > 0, `${backups.length} in the retention window`);
  if (backups.length === 0) {
    return { checks, widestGapHours: null, newestAgeHours: null };
  }

  // The structural question, not a schedule question. Without PITR the best
  // possible recovery point is the last nightly backup, so the RPO is bounded
  // below by the cadence no matter how reliably it runs.
  check(
    "point-in-time recovery enabled",
    pitrEnabled,
    pitrEnabled
      ? "recovery point is continuous"
      : `disabled — the best achievable recovery point is the last nightly backup, so RPO under ${CADENCE_HOURS}h is structurally unreachable`,
  );

  const newestAgeHours = hoursBetween(now, backups[0].at);
  check(
    "the newest backup is within cadence",
    newestAgeHours <= CADENCE_HOURS + GRACE_HOURS,
    `${newestAgeHours.toFixed(1)}h old, budget ${CADENCE_HOURS + GRACE_HOURS}h`,
  );

  // A row in the list is not a backup. A FAILED one still occupies a slot in
  // the retention window and still counts as coverage in a count.
  const incomplete = backups.filter((b) => b.status !== "COMPLETED");
  check(
    "every backup completed",
    incomplete.length === 0,
    incomplete.length === 0
      ? `all ${backups.length} COMPLETED`
      : incomplete.map((b) => `${b.at.toISOString().slice(0, 10)} ${b.status}`).join(", "),
  );

  // The failure that prompted this script. Seven backups looks like seven days
  // of coverage; it is not, if two of them are 48 hours apart. Any window
  // wider than the cadence is a window with no recovery point inside it.
  const gaps = [];
  let widestGapHours = null;
  for (let i = 0; i < backups.length - 1; i++) {
    const delta = hoursBetween(backups[i].at, backups[i + 1].at);
    if (widestGapHours === null || delta > widestGapHours) widestGapHours = delta;
    if (delta > CADENCE_HOURS + GRACE_HOURS) {
      gaps.push(
        `${backups[i + 1].at.toISOString().slice(0, 10)} → ${backups[i].at
          .toISOString()
          .slice(0, 10)} (${delta.toFixed(0)}h)`,
      );
    }
  }
  check(
    "no gap in the series",
    gaps.length === 0,
    gaps.length === 0 ? `${backups.length} backups, all within cadence` : gaps.join("; "),
  );

  const depthDays = hoursBetween(now, backups[backups.length - 1].at) / 24;
  check(
    "retention depth",
    depthDays >= EXPECTED_RETENTION_DAYS - 1,
    `oldest is ${depthDays.toFixed(1)} days back, expected about ${EXPECTED_RETENTION_DAYS}`,
  );

  return { checks, widestGapHours, newestAgeHours };
}
