import { describe, expect, it } from "vitest";

/**
 * Mirrors of the SQL engine's arithmetic. These are specification tests: if
 * the SQL ever disagrees with them, one of the two is wrong and pgTAP suite
 * 10 (which asserts the same figures against the live database) will fail too.
 */

interface Band {
  lower: number;
  upper: number | null;
  rate: number;
}

/** Progressive band walk, matching app.calc_statutory. */
export function progressiveTax(amount: number, bands: Band[]): number {
  let tax = 0;
  for (const band of bands) {
    if (amount <= band.lower) continue;
    const slice = Math.min(amount, band.upper ?? amount) - band.lower;
    if (slice > 0) tax += (slice * band.rate) / 100;
  }
  return Math.round(tax * 100) / 100;
}

/** Percentage with an optional ceiling on the basis. */
export function cappedPercentage(
  basis: number,
  ratePercent: number,
  ceiling?: number,
): number {
  const capped = ceiling != null ? Math.min(basis, ceiling) : basis;
  return Math.round(((capped * ratePercent) / 100) * 100) / 100;
}

/** Proration for part-period service and unpaid days. */
export function prorationFactor(input: {
  hireDate?: string;
  periodStart: string;
  periodEnd: string;
  unpaidDays: number;
  periodDays: number;
}): number {
  const start = new Date(input.periodStart);
  const end = new Date(input.periodEnd);
  const totalDays = (end.getTime() - start.getTime()) / 86_400_000 + 1;
  let factor = 1;
  if (input.hireDate) {
    const hire = new Date(input.hireDate);
    if (hire > start) {
      factor = Math.min(
        1,
        ((end.getTime() - hire.getTime()) / 86_400_000 + 1) / totalDays,
      );
    }
  }
  if (input.periodDays > 0 && input.unpaidDays > 0) {
    factor = Math.max(0, factor - input.unpaidDays / input.periodDays);
  }
  return factor;
}

// Development placeholder bands, identical to seed_phase4.sql
const PLACEHOLDER_BANDS: Band[] = [
  { lower: 0, upper: 300, rate: 0 },
  { lower: 300, upper: 1000, rate: 20 },
  { lower: 1000, upper: 3000, rate: 25 },
  { lower: 3000, upper: 10000, rate: 30 },
  { lower: 10000, upper: null, rate: 40 },
];

describe("progressive tax bands", () => {
  it("charges nothing inside the zero band", () => {
    expect(progressiveTax(250, PLACEHOLDER_BANDS)).toBe(0);
  });

  it("charges only the marginal slice in the second band", () => {
    // (500 - 300) x 20%
    expect(progressiveTax(500, PLACEHOLDER_BANDS)).toBe(40);
  });

  it("accumulates across bands", () => {
    // 140 (band 2 full) + 500 (band 3 full) + 530.55 (part of band 4)
    expect(progressiveTax(4768.5, PLACEHOLDER_BANDS)).toBe(1170.55);
  });

  it("matches the figure asserted by pgTAP suite 10", () => {
    expect(progressiveTax(4768.5, PLACEHOLDER_BANDS)).toBe(1170.55);
  });

  it("handles the open-ended top band", () => {
    // 140 + 500 + 2100 + (12000-10000) x 40%
    expect(progressiveTax(12000, PLACEHOLDER_BANDS)).toBe(3540);
  });

  it("is monotonic — more pay never means less tax", () => {
    let previous = -1;
    for (let amount = 0; amount <= 20000; amount += 250) {
      const tax = progressiveTax(amount, PLACEHOLDER_BANDS);
      expect(tax).toBeGreaterThanOrEqual(previous);
      previous = tax;
    }
  });

  it("never taxes more than the amount itself", () => {
    for (const amount of [100, 1000, 5000, 50000]) {
      expect(progressiveTax(amount, PLACEHOLDER_BANDS)).toBeLessThan(amount);
    }
  });
});

describe("capped percentage contributions", () => {
  it("applies the rate below the ceiling", () => {
    expect(cappedPercentage(500, 4.5, 700)).toBe(22.5);
  });

  it("caps the basis at the ceiling", () => {
    expect(cappedPercentage(4800, 4.5, 700)).toBe(31.5);
  });

  it("ignores the ceiling when none is configured", () => {
    expect(cappedPercentage(4800, 4.5)).toBe(216);
  });

  it("returns zero for a zero rate", () => {
    expect(cappedPercentage(4800, 0, 700)).toBe(0);
  });
});

describe("proration", () => {
  it("is 1 for a full period with no unpaid days", () => {
    expect(
      prorationFactor({
        periodStart: "2026-06-01",
        periodEnd: "2026-06-30",
        unpaidDays: 0,
        periodDays: 22,
      }),
    ).toBe(1);
  });

  it("prorates a mid-period joiner", () => {
    // Hired 16 June: 15 of 30 days
    expect(
      prorationFactor({
        hireDate: "2026-06-16",
        periodStart: "2026-06-01",
        periodEnd: "2026-06-30",
        unpaidDays: 0,
        periodDays: 22,
      }),
    ).toBeCloseTo(0.5, 5);
  });

  it("subtracts unpaid days as a share of working days", () => {
    // 2 unpaid of 22 working days
    expect(
      prorationFactor({
        periodStart: "2026-06-01",
        periodEnd: "2026-06-30",
        unpaidDays: 2,
        periodDays: 22,
      }),
    ).toBeCloseTo(1 - 2 / 22, 5);
  });

  it("never goes negative", () => {
    expect(
      prorationFactor({
        periodStart: "2026-06-01",
        periodEnd: "2026-06-30",
        unpaidDays: 40,
        periodDays: 22,
      }),
    ).toBe(0);
  });
});

describe("gross to net", () => {
  it("reproduces the seeded ACA-0001 payslip exactly", () => {
    const gross = 4800;
    const socialSecurity = cappedPercentage(gross, 4.5, 700); // 31.50
    const taxable = gross - socialSecurity; // 4768.50
    const tax = progressiveTax(taxable, PLACEHOLDER_BANDS); // 1170.55
    const levy = Math.round(tax * 3) / 100; // 35.12 (3% of tax)
    const deductions = Math.round((tax + levy + socialSecurity) * 100) / 100;
    const net = Math.round((gross - deductions) * 100) / 100;

    expect(socialSecurity).toBe(31.5);
    expect(taxable).toBe(4768.5);
    expect(tax).toBe(1170.55);
    expect(levy).toBe(35.12);
    expect(deductions).toBe(1237.17);
    expect(net).toBe(3562.83);
  });
});
