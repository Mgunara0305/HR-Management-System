import { describe, expect, it } from "vitest";

/**
 * Independent reimplementation of the performance and interview scoring the
 * database performs. These are specification tests: if the SQL and this file
 * ever disagree, one of them is wrong, and pgTAP suites 13 and 14 — which
 * assert the same figures against the live database — will say so too.
 *
 * PRF-002 requires every score to be explainable. That is only meaningful if
 * the explanation is arithmetic anyone can redo, which is what this file
 * checks: the same numbers, derived a second way.
 */

export interface Component {
  name: string;
  weight: number;
  score: number | null;
}

export interface Explained extends Component {
  weightShare: number;
  normalisedPercent: number;
  contribution: number;
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/**
 * Mirrors explain_performance_review for one section (goals or competencies).
 * Each rated component carries a share of the section's percentage in
 * proportion to its weight, scaled by how far up the rating scale it sits.
 */
export function explainSection(
  components: Component[],
  sectionPercent: number,
  scaleMax: number,
): Explained[] {
  const rated = components.filter((c) => c.score !== null);
  const totalWeight = rated.reduce((sum, c) => sum + c.weight, 0);

  return rated.map((c) => {
    const weightShare =
      totalWeight > 0 ? round4((c.weight / totalWeight) * sectionPercent) : 0;
    const normalisedPercent = round4(((c.score as number) / scaleMax) * 100);
    const contribution =
      totalWeight > 0
        ? round4(
            (c.weight / totalWeight) *
              sectionPercent *
              ((c.score as number) / scaleMax),
          )
        : 0;
    return { ...c, weightShare, normalisedPercent, contribution };
  });
}

export function reviewScore(
  goals: Component[],
  competencies: Component[],
  goalPercent: number,
  competencyPercent: number,
  scaleMax: number,
): { goalScore: number; competencyScore: number; total: number } {
  const goalScore = explainSection(goals, goalPercent, scaleMax).reduce(
    (sum, c) => sum + c.contribution,
    0,
  );
  const competencyScore = explainSection(
    competencies,
    competencyPercent,
    scaleMax,
  ).reduce((sum, c) => sum + c.contribution, 0);
  return {
    goalScore: round4(goalScore),
    competencyScore: round4(competencyScore),
    total: round4(goalScore + competencyScore),
  };
}

/** Mirrors app.recalc_scorecard for an interview scorecard. */
export function scorecardPercent(
  lines: { score: number; weight: number; maxScore: number }[],
): number | null {
  const denominator = lines.reduce((sum, l) => sum + l.weight * l.maxScore, 0);
  if (denominator <= 0) return null;
  const numerator = lines.reduce((sum, l) => sum + l.score * l.weight, 0);
  return round4((numerator / denominator) * 100);
}

// The seeded Acacia review of ACA-0004, cycle PC-2026 (70/30, scale 1..5)
const GOALS: Component[] = [
  { name: "Till accuracy", weight: 3, score: 4 },
  { name: "Customer service score", weight: 2, score: 5 },
  { name: "Complete stock handling training", weight: 1, score: 4 },
];
const COMPETENCIES: Component[] = [
  { name: "Customer focus", weight: 2, score: 4 },
  { name: "Teamwork", weight: 1.5, score: 3 },
  { name: "Accountability", weight: 1.5, score: 4 },
  { name: "Safety and compliance", weight: 1, score: 3 },
];

describe("review scoring", () => {
  it("reproduces the seeded review score asserted by pgTAP suite 14", () => {
    const { goalScore, competencyScore, total } = reviewScore(
      GOALS,
      COMPETENCIES,
      70,
      30,
      5,
    );
    expect(goalScore).toBe(60.6666);
    expect(competencyScore).toBe(21.5);
    expect(total).toBe(82.1666);
  });

  it("explains each goal's contribution", () => {
    const explained = explainSection(GOALS, 70, 5);
    expect(explained.find((c) => c.name === "Till accuracy")?.contribution).toBe(
      28,
    );
    expect(
      explained.find((c) => c.name === "Customer service score")?.contribution,
    ).toBe(23.3333);
    expect(
      explained.find((c) => c.name === "Complete stock handling training")
        ?.contribution,
    ).toBe(9.3333);
  });

  it("shares the section percentage across the weights", () => {
    const explained = explainSection(GOALS, 70, 5);
    const totalShare = explained.reduce((s, c) => s + c.weightShare, 0);
    expect(round4(totalShare)).toBe(70);
  });

  it("gives full marks the whole section when every rating is top", () => {
    const top = GOALS.map((g) => ({ ...g, score: 5 }));
    const { goalScore } = reviewScore(top, [], 70, 30, 5);
    expect(goalScore).toBe(70);
  });

  it("ignores unrated components rather than scoring them zero", () => {
    // An unrated goal must not silently drag the score down; the database
    // refuses to finalise until it is rated, and until then it is excluded.
    const withUnrated = [...GOALS, { name: "Unrated", weight: 5, score: null }];
    const { total } = reviewScore(withUnrated, COMPETENCIES, 70, 30, 5);
    expect(total).toBe(82.1666);
  });

  it("weights a heavier goal more than a lighter one at the same rating", () => {
    const explained = explainSection(
      [
        { name: "Heavy", weight: 3, score: 4 },
        { name: "Light", weight: 1, score: 4 },
      ],
      70,
      5,
    );
    const heavy = explained[0].contribution;
    const light = explained[1].contribution;
    expect(heavy).toBeCloseTo(light * 3, 4);
  });

  it("is monotonic — a higher rating never lowers the score", () => {
    let previous = -1;
    for (let score = 1; score <= 5; score += 0.5) {
      const { total } = reviewScore(
        GOALS.map((g) => ({ ...g, score })),
        COMPETENCIES.map((c) => ({ ...c, score })),
        70,
        30,
        5,
      );
      expect(total).toBeGreaterThanOrEqual(previous);
      previous = total;
    }
  });

  it("never exceeds 100", () => {
    const { total } = reviewScore(
      GOALS.map((g) => ({ ...g, score: 5 })),
      COMPETENCIES.map((c) => ({ ...c, score: 5 })),
      70,
      30,
      5,
    );
    expect(total).toBe(100);
  });

  it("works on a scale that is not 1..5", () => {
    // Rating scales are configuration; nothing may assume five points.
    const { total } = reviewScore(
      [{ name: "Only goal", weight: 1, score: 7 }],
      [{ name: "Only competency", weight: 1, score: 10 }],
      50,
      50,
      10,
    );
    // 50 x 0.7 + 50 x 1.0
    expect(total).toBe(85);
  });

  it("returns zero for a section with no rated components", () => {
    const { competencyScore } = reviewScore(GOALS, [], 70, 30, 5);
    expect(competencyScore).toBe(0);
  });
});

describe("interview scorecards", () => {
  const LINES = [
    { score: 4, weight: 2, maxScore: 5 }, // Relevant experience
    { score: 5, weight: 2, maxScore: 5 }, // Customer handling
    { score: 4, weight: 1.5, maxScore: 5 }, // Numeracy
    { score: 4, weight: 1, maxScore: 5 }, // Values alignment
  ];

  it("reproduces the seeded scorecard asserted by pgTAP suite 13", () => {
    // 28 / 32.5 x 100
    expect(scorecardPercent(LINES)).toBe(86.1538);
  });

  it("recomputes when a line changes", () => {
    const edited = [{ ...LINES[0], score: 5 }, ...LINES.slice(1)];
    // 30 / 32.5 x 100
    expect(scorecardPercent(edited)).toBe(92.3077);
  });

  it("is 100 when every criterion is at its maximum", () => {
    expect(scorecardPercent(LINES.map((l) => ({ ...l, score: l.maxScore })))).toBe(
      100,
    );
  });

  it("is 0 when every criterion scores nothing", () => {
    expect(scorecardPercent(LINES.map((l) => ({ ...l, score: 0 })))).toBe(0);
  });

  it("returns null rather than dividing by zero", () => {
    expect(scorecardPercent([])).toBeNull();
    expect(scorecardPercent([{ score: 3, weight: 0, maxScore: 5 }])).toBeNull();
  });
});

describe("skill gaps", () => {
  const gap = (required: number, current: number | null) =>
    Math.max(required - (current ?? 0), 0);

  it("is the shortfall against the requirement", () => {
    expect(gap(3, 1)).toBe(2);
    expect(gap(4, 3)).toBe(1);
  });

  it("is zero when the requirement is met or exceeded", () => {
    expect(gap(4, 4)).toBe(0);
    expect(gap(4, 5)).toBe(0);
  });

  it("treats an unrecorded skill as the full requirement", () => {
    expect(gap(2, null)).toBe(2);
  });
});
