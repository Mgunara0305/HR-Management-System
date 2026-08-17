import { describe, expect, it } from "vitest";

// Plain .mjs helper, shared with scripts/check-backups.mjs so the script and
// the tests cannot drift apart.
import { assessBackups } from "../../scripts/lib/backup-posture.mjs";

type Check = { name: string; state: "ok" | "FAIL"; detail: string };

const NOW = new Date("2026-08-17T14:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3.6e6);

/** A healthy series: seven nightly backups, all complete. */
const healthy = () =>
  Array.from({ length: 7 }, (_, i) => ({
    at: hoursAgo(8 + i * 24),
    status: "COMPLETED",
  }));

const state = (checks: Check[], name: string) =>
  checks.find((c) => c.name === name)?.state;

describe("backup posture", () => {
  it("passes a healthy nightly series with PITR on", () => {
    const { checks } = assessBackups(healthy(), true, NOW);
    expect(checks.filter((c: Check) => c.state === "FAIL")).toEqual([]);
  });

  it("reports the absence of point-in-time recovery", () => {
    const { checks } = assessBackups(healthy(), false, NOW);
    expect(state(checks, "point-in-time recovery enabled")).toBe("FAIL");
    // Everything else about the series is fine — the finding must be that one
    // thing, not a cascade that buries it.
    expect(checks.filter((c: Check) => c.state === "FAIL")).toHaveLength(1);
  });

  // The check that fired against the real project on 2026-08-17.
  it("finds a missing night in the middle of the series", () => {
    const series = healthy().filter((_, i) => i !== 2);
    const { checks, widestGapHours } = assessBackups(series, false, NOW);
    expect(state(checks, "no gap in the series")).toBe("FAIL");
    expect(widestGapHours).toBeCloseTo(48, 1);
  });

  // A count of seven looks like seven days of coverage either way. These are
  // the assertions that had never fired against real data.
  it("catches a stalled schedule where the newest backup is stale", () => {
    const series = healthy().map((b) => ({ ...b, at: new Date(b.at.getTime() - 40 * 3.6e6) }));
    const { checks } = assessBackups(series, true, NOW);
    expect(state(checks, "the newest backup is within cadence")).toBe("FAIL");
  });

  it("does not fire on a backup that is merely late", () => {
    const series = healthy();
    series[0] = { at: hoursAgo(28), status: "COMPLETED" };
    const { checks } = assessBackups(series, true, NOW);
    expect(state(checks, "the newest backup is within cadence")).toBe("ok");
  });

  it("counts a FAILED backup as not covering its night", () => {
    const series = healthy();
    series[3] = { ...series[3], status: "FAILED" };
    const { checks } = assessBackups(series, true, NOW);
    expect(state(checks, "every backup completed")).toBe("FAIL");
  });

  it("notices a retention window that has shrunk", () => {
    const { checks } = assessBackups(healthy().slice(0, 3), true, NOW);
    expect(state(checks, "retention depth")).toBe("FAIL");
  });

  it("says so when there are no backups at all, without throwing", () => {
    const { checks, widestGapHours } = assessBackups([], false, NOW);
    expect(state(checks, "backups exist")).toBe("FAIL");
    expect(widestGapHours).toBeNull();
    // No point reporting a cadence for a series that does not exist.
    expect(checks).toHaveLength(1);
  });
});
