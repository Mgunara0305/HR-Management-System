import { describe, expect, it } from "vitest";

/**
 * Independent reimplementation of the Phase 7 arithmetic the database
 * performs: expense pricing from effective-dated rates, final settlement
 * totals, survey suppression, and service-level deadlines.
 *
 * Each of these decides something a person will be paid, told, or judged by,
 * so each should be reproducible by hand.
 */

const round2 = (n: number) => Math.round(n * 100) / 100;

// --- Expenses ---------------------------------------------------------------

export interface PerDiemRate {
  dailyAmount: number;
  accommodationProvidedAmount: number | null;
  mealsProvidedAmount: number | null;
}

/** Mirrors the per-diem branch of app.price_expense_line. */
export function perDiem(
  rate: PerDiemRate,
  days: number,
  provided: { accommodation?: boolean; meals?: boolean } = {},
): number {
  let amount = rate.dailyAmount;
  if (provided.accommodation && rate.accommodationProvidedAmount !== null) {
    amount = rate.accommodationProvidedAmount;
  }
  if (provided.meals && rate.mealsProvidedAmount !== null) {
    amount = Math.min(amount, rate.mealsProvidedAmount);
  }
  return round2(amount * days);
}

export interface MileageRate {
  ratePerKm: number;
  thresholdKm: number | null;
  rateAboveThreshold: number | null;
}

/** Mirrors the mileage branch of app.price_expense_line. */
export function mileage(rate: MileageRate, km: number): number {
  if (rate.thresholdKm !== null && km > rate.thresholdKm) {
    const above = rate.rateAboveThreshold ?? rate.ratePerKm;
    return round2(rate.thresholdKm * rate.ratePerKm + (km - rate.thresholdKm) * above);
  }
  return round2(km * rate.ratePerKm);
}

// --- Final settlement -------------------------------------------------------

export interface SettlementComponents {
  outstandingSalary: number;
  leavePayment: number;
  noticePayment: number;
  severancePayment: number;
  otherPayments: number;
  loanRecovery: number;
  advanceRecovery: number;
  assetRecovery: number;
  otherDeductions: number;
}

/** Mirrors app.compute_final_settlement. */
export function settlementTotals(c: SettlementComponents) {
  const gross =
    c.outstandingSalary + c.leavePayment + c.noticePayment +
    c.severancePayment + c.otherPayments;
  const deductions =
    c.loanRecovery + c.advanceRecovery + c.assetRecovery + c.otherDeductions;
  return { gross: round2(gross), deductions: round2(deductions), net: round2(gross - deductions) };
}

// --- Survey suppression -----------------------------------------------------

export function suppress(responses: number[], minimum: number) {
  const n = responses.length;
  if (n < minimum) {
    return { count: 0, average: null as number | null, suppressed: true };
  }
  const avg = responses.reduce((a, b) => a + b, 0) / n;
  return { count: n, average: round2(avg), suppressed: false };
}

// --- Helpdesk ---------------------------------------------------------------

export function dueAt(openedAt: Date, withinHours: number): Date {
  return new Date(openedAt.getTime() + withinHours * 3_600_000);
}

// The seeded Acacia rates
const DOMESTIC: PerDiemRate = {
  dailyAmount: 45,
  accommodationProvidedAmount: 25,
  mealsProvidedAmount: 20,
};
const PRIVATE_CAR: MileageRate = {
  ratePerKm: 0.45,
  thresholdKm: 500,
  rateAboveThreshold: 0.25,
};

describe("per diem", () => {
  it("reproduces the seeded claim line asserted by pgTAP suite 22", () => {
    expect(perDiem(DOMESTIC, 4)).toBe(180);
  });

  it("drops to the reduced rate when accommodation is provided", () => {
    expect(perDiem(DOMESTIC, 4, { accommodation: true })).toBe(100);
  });

  it("takes the lower figure when meals are also provided", () => {
    expect(perDiem(DOMESTIC, 4, { accommodation: true, meals: true })).toBe(80);
  });

  it("ignores a provision the rate does not define", () => {
    const noReduction: PerDiemRate = {
      dailyAmount: 45,
      accommodationProvidedAmount: null,
      mealsProvidedAmount: null,
    };
    expect(perDiem(noReduction, 4, { accommodation: true })).toBe(180);
  });

  it("handles a part day", () => {
    expect(perDiem(DOMESTIC, 0.5)).toBe(22.5);
  });
});

describe("mileage", () => {
  it("reproduces the seeded claim line asserted by pgTAP suite 22", () => {
    // 500 x 0.45 + 380 x 0.25
    expect(mileage(PRIVATE_CAR, 880)).toBe(320);
  });

  it("uses the base rate below the threshold", () => {
    expect(mileage(PRIVATE_CAR, 400)).toBe(180);
  });

  it("is continuous at the threshold", () => {
    expect(mileage(PRIVATE_CAR, 500)).toBe(225);
    expect(mileage(PRIVATE_CAR, 500.01)).toBeCloseTo(225, 1);
  });

  it("applies a flat rate when no threshold is configured", () => {
    const flat: MileageRate = { ratePerKm: 0.24, thresholdKm: null, rateAboveThreshold: null };
    expect(mileage(flat, 1000)).toBe(240);
  });

  it("never rewards a longer journey with less money", () => {
    let previous = -1;
    for (let km = 0; km <= 2000; km += 50) {
      const amount = mileage(PRIVATE_CAR, km);
      expect(amount).toBeGreaterThanOrEqual(previous);
      previous = amount;
    }
  });
});

describe("final settlement", () => {
  it("reproduces the figures asserted by pgTAP suite 24", () => {
    const totals = settlementTotals({
      outstandingSalary: 1200,
      leavePayment: 340,
      noticePayment: 800,
      severancePayment: 0,
      otherPayments: 0,
      loanRecovery: 250,
      advanceRecovery: 0,
      assetRecovery: 0,
      otherDeductions: 0,
    });
    expect(totals.gross).toBe(2340);
    expect(totals.deductions).toBe(250);
    expect(totals.net).toBe(2090);
  });

  it("can produce a negative net when recoveries exceed what is owed", () => {
    // This is a real situation — someone leaving with an unrepaid loan — and
    // the figure must be stated rather than clamped to zero, because the
    // balance is still owed.
    const totals = settlementTotals({
      outstandingSalary: 100,
      leavePayment: 0,
      noticePayment: 0,
      severancePayment: 0,
      otherPayments: 0,
      loanRecovery: 900,
      advanceRecovery: 0,
      assetRecovery: 0,
      otherDeductions: 0,
    });
    expect(totals.net).toBe(-800);
  });

  it("is zero when nothing is owed either way", () => {
    const totals = settlementTotals({
      outstandingSalary: 0, leavePayment: 0, noticePayment: 0,
      severancePayment: 0, otherPayments: 0, loanRecovery: 0,
      advanceRecovery: 0, assetRecovery: 0, otherDeductions: 0,
    });
    expect(totals.net).toBe(0);
  });
});

describe("survey suppression", () => {
  it("withholds everything below the configured minimum", () => {
    const r = suppress([4], 5);
    expect(r.suppressed).toBe(true);
    expect(r.average).toBeNull();
    expect(r.count).toBe(0);
  });

  it("does not even reveal the response count of a suppressed group", () => {
    // Revealing "3 responses, withheld" in a team of four identifies who did
    // not answer, which is the leak suppression exists to prevent.
    expect(suppress([5, 4, 3], 5).count).toBe(0);
  });

  it("reports once the minimum is reached", () => {
    const r = suppress([4, 4, 5, 3, 4], 5);
    expect(r.suppressed).toBe(false);
    expect(r.count).toBe(5);
    expect(r.average).toBe(4);
  });

  it("honours a higher minimum for a larger organisation", () => {
    expect(suppress([4, 4, 5, 3, 4], 10).suppressed).toBe(true);
  });

  it("suppresses an empty group rather than dividing by zero", () => {
    const r = suppress([], 5);
    expect(r.suppressed).toBe(true);
    expect(r.average).toBeNull();
  });
});

describe("helpdesk service levels", () => {
  const opened = new Date("2026-07-28T09:00:00Z");

  it("computes the deadline from the configured target", () => {
    expect(dueAt(opened, 72).toISOString()).toBe("2026-07-31T09:00:00.000Z");
    expect(dueAt(opened, 4).toISOString()).toBe("2026-07-28T13:00:00.000Z");
  });

  it("treats a response inside the window as met", () => {
    const due = dueAt(opened, 4);
    expect(new Date("2026-07-28T12:59:00Z") <= due).toBe(true);
  });

  it("treats a response a minute late as missed", () => {
    const due = dueAt(opened, 4);
    expect(new Date("2026-07-28T13:01:00Z") <= due).toBe(false);
  });
});
