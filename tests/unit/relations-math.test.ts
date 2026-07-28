import { describe, expect, it } from "vitest";

/**
 * Independent reimplementation of the Phase 6 arithmetic the database
 * performs: whether a sanction is still live, whether an acknowledgement is
 * overdue, and the lost-time injury frequency rate.
 *
 * These matter because each one decides something about a person — whether an
 * old warning counts against them, whether they are chased, whether a
 * workplace looks safe. A figure like that should be reproducible by hand.
 */

const day = 86_400_000;
const addDays = (from: Date, days: number) => new Date(from.getTime() + days * day);

export interface Sanction {
  status: "active" | "expired" | "revoked" | "superseded_on_appeal";
  effectiveFrom: Date;
  expiresOn: Date | null;
  severityRank: number;
}

/** Mirrors public.live_sanctions. */
export function isLive(s: Sanction, on: Date): boolean {
  if (s.status !== "active") return false;
  if (s.effectiveFrom > on) return false;
  if (s.expiresOn !== null && s.expiresOn < on) return false;
  return true;
}

/** Mirrors the expiry defaulting in app.guard_sanction. */
export function defaultExpiry(effectiveFrom: Date, validityMonths: number | null): Date | null {
  if (validityMonths === null) return null;
  const d = new Date(effectiveFrom);
  d.setMonth(d.getMonth() + validityMonths);
  return d;
}

/** Mirrors public.outstanding_policy_acknowledgements. */
export function acknowledgementDue(effectiveFrom: Date, dueDays: number) {
  return addDays(effectiveFrom, dueDays);
}

export function isOverdue(effectiveFrom: Date, dueDays: number, today: Date): boolean {
  return today > acknowledgementDue(effectiveFrom, dueDays);
}

/** Lost-time injury frequency rate, per million hours worked. */
export function ltifr(lostTimeInjuries: number, hoursWorked: number): number | null {
  if (hoursWorked <= 0) return null;
  return Math.round((lostTimeInjuries * 1_000_000) / hoursWorked * 100) / 100;
}

const TODAY = new Date("2026-07-28T00:00:00Z");

describe("live sanctions", () => {
  const base: Sanction = {
    status: "active",
    effectiveFrom: new Date("2026-01-01T00:00:00Z"),
    expiresOn: new Date("2027-01-01T00:00:00Z"),
    severityRank: 2,
  };

  it("counts a warning inside its validity period", () => {
    expect(isLive(base, TODAY)).toBe(true);
  });

  it("stops counting a warning the day after it expires", () => {
    const expired = { ...base, expiresOn: addDays(TODAY, -1) };
    expect(isLive(expired, TODAY)).toBe(false);
  });

  it("still counts a warning on its final day", () => {
    const lastDay = { ...base, expiresOn: TODAY };
    expect(isLive(lastDay, TODAY)).toBe(true);
  });

  it("does not count a warning that has not taken effect", () => {
    const future = { ...base, effectiveFrom: addDays(TODAY, 1) };
    expect(isLive(future, TODAY)).toBe(false);
  });

  it("does not count a sanction set aside on appeal", () => {
    expect(isLive({ ...base, status: "superseded_on_appeal" }, TODAY)).toBe(false);
  });

  it("does not count a revoked sanction", () => {
    expect(isLive({ ...base, status: "revoked" }, TODAY)).toBe(false);
  });

  it("counts a sanction with no expiry indefinitely", () => {
    const permanent = { ...base, expiresOn: null };
    expect(isLive(permanent, TODAY)).toBe(true);
    expect(isLive(permanent, new Date("2046-01-01T00:00:00Z"))).toBe(true);
  });
});

describe("sanction expiry defaults", () => {
  it("takes the validity period from the sanction type", () => {
    const from = new Date("2026-07-28T00:00:00Z");
    expect(defaultExpiry(from, 6)?.toISOString().slice(0, 10)).toBe("2027-01-28");
    expect(defaultExpiry(from, 12)?.toISOString().slice(0, 10)).toBe("2027-07-28");
  });

  it("leaves a sanction with no configured validity open-ended", () => {
    expect(defaultExpiry(new Date("2026-07-28T00:00:00Z"), null)).toBeNull();
  });
});

describe("policy acknowledgement deadlines", () => {
  const effective = new Date("2026-07-01T00:00:00Z");

  it("is due the configured number of days after the effective date", () => {
    expect(acknowledgementDue(effective, 14).toISOString().slice(0, 10)).toBe("2026-07-15");
  });

  it("is not overdue on the due date itself", () => {
    expect(isOverdue(effective, 14, new Date("2026-07-15T00:00:00Z"))).toBe(false);
  });

  it("is overdue the day after", () => {
    expect(isOverdue(effective, 14, new Date("2026-07-16T00:00:00Z"))).toBe(true);
  });
});

describe("lost-time injury frequency rate", () => {
  it("is injuries per million hours worked", () => {
    // 3 injuries across 500,000 hours
    expect(ltifr(3, 500_000)).toBe(6);
  });

  it("is zero when nobody was injured", () => {
    expect(ltifr(0, 500_000)).toBe(0);
  });

  it("returns null rather than dividing by zero", () => {
    expect(ltifr(2, 0)).toBeNull();
  });

  it("produces a large, unstable figure on very few hours", () => {
    // The reason the database attaches a caveat to this measure: one injury in
    // a small workplace yields a number that looks catastrophic next to an
    // industry benchmark built on millions of hours.
    // 1 injury in 2,000 hours reads as 500 per million, against a typical
    // industry benchmark of single digits.
    expect(ltifr(1, 2_000)).toBe(500);
  });

  it("scales linearly with injuries", () => {
    expect(ltifr(2, 1_000_000)).toBe(ltifr(1, 500_000));
  });
});
