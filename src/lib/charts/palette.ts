/**
 * The chart palette, and the rules that come with it.
 *
 * Six hues, validated rather than picked: lightness band, chroma floor,
 * adjacent-pair separation under deuteranopia / protanopia / tritanopia, a
 * normal-vision floor, and contrast against the surface. The same six pass in
 * light and dark mode.
 *
 * What was here before was the shadcn placeholder — `--chart-2` through
 * `--chart-5` at chroma 0. Any chart with more than one series was drawn in
 * four shades of grey.
 *
 * Two rules matter more than the values.
 *
 * **Colour follows the entity, never its position.** `SERIES.exits` is rose
 * because exits are rose, not because exits happen to be third in the array. A
 * filter that removes a series must never repaint the ones left behind.
 *
 * **Colour is never the only channel.** Every chart carries a legend at two or
 * more series, and the pairs listed in `NEEDS_SECOND_CHANNEL` additionally
 * require direct labels, because their separation sits in the 6–8 band where
 * colour alone is not sufficient.
 */

/** Semantic slots. Read from CSS so light and dark resolve themselves. */
export const CHART = {
  blue: "var(--chart-blue)",
  teal: "var(--chart-teal)",
  purple: "var(--chart-purple)",
  green: "var(--chart-green)",
  amber: "var(--chart-amber)",
  rose: "var(--chart-rose)",
  /** Reserved. Neutral and inactive only — never a categorical series. */
  slate: "var(--chart-slate)",
} as const;

export type ChartHue = keyof typeof CHART;

/**
 * What each hue means, applied consistently across the application. A reader
 * who learns "rose is people leaving" on the dashboard should not have to
 * relearn it on the reports page.
 */
export const SERIES = {
  // Time and attendance
  attendance: "blue",
  present: "blue",
  overtime: "blue",
  // Workforce
  headcount: "teal",
  active: "teal",
  hires: "teal",
  // Leave and employment change
  leave: "purple",
  transfers: "purple",
  promotions: "purple",
  // Outcomes
  completed: "green",
  approved: "green",
  // Attention
  pending: "amber",
  late: "amber",
  overdue: "amber",
  // Loss and failure
  exits: "rose",
  absent: "rose",
  critical: "rose",
  // Neutral
  inactive: "slate",
} as const satisfies Record<string, ChartHue>;

export const hueOf = (key: keyof typeof SERIES): string => CHART[SERIES[key]];

/**
 * Pairs whose separation is in the 6–8 band under at least one form of colour
 * vision deficiency. Legal, but only when a second channel carries the same
 * distinction — a direct label, a differing mark, or a texture.
 *
 * amber/green is the one that bites in practice: "completed against overdue"
 * is a chart this application genuinely wants, and at ΔE 6.5 under protanopia
 * those two are close. `assertSecondChannel` exists so that is a decision
 * someone makes rather than forgets.
 */
export const NEEDS_SECOND_CHANNEL: ReadonlyArray<readonly [ChartHue, ChartHue]> = [
  ["amber", "green"],
];

/** True when a set of hues contains a pair that cannot rely on colour alone. */
export function needsSecondChannel(hues: readonly ChartHue[]): boolean {
  return NEEDS_SECOND_CHANNEL.some(
    ([a, b]) => hues.includes(a) && hues.includes(b),
  );
}

/**
 * Ordered hues for a chart with no semantic mapping — a breakdown by
 * department, say, where the categories carry no inherent meaning.
 *
 * Fixed order, never cycled. A ninth category is not a generated hue: group
 * the tail into "Other", or split the chart.
 */
export const CATEGORICAL: readonly ChartHue[] = [
  "blue",
  "teal",
  "purple",
  "green",
  "amber",
  "rose",
] as const;

export const MAX_CATEGORIES = CATEGORICAL.length;

/**
 * A hue per position, for **decoration only**, cycling when it runs out.
 *
 * Deliberately separate from `categorical()`, which throws rather than cycle.
 * That rule exists because a repeated hue in a chart makes two different things
 * look like the same thing — a real misreading. A row of dashboard stat tiles
 * carries no such claim: each card is already labelled, and the colour is
 * there to make the row scannable rather than to encode anything. Two amber
 * tiles in a row of eight say nothing false.
 *
 * Keyed by position so it is stable — the same card is the same colour on
 * every render, which is the difference between a design and a lava lamp.
 *
 * **Never use this for a data series.** If the colour means something, use
 * `SERIES` or `categorical()` and accept the six-hue ceiling.
 */
export function decorativeHue(index: number): ChartHue {
  return CATEGORICAL[index % CATEGORICAL.length];
}

export function categorical(count: number): string[] {
  if (count > MAX_CATEGORIES) {
    throw new Error(
      `${count} categories exceeds the ${MAX_CATEGORIES} validated hues. ` +
        `Group the tail into "Other" or use small multiples — do not cycle.`,
    );
  }
  return CATEGORICAL.slice(0, count).map((h) => CHART[h]);
}

/** Axis, grid and tooltip ink. Recessive on purpose: the data is the subject. */
export const CHART_INK = {
  grid: "var(--border)",
  axis: "var(--muted-foreground)",
  label: "var(--muted-foreground)",
} as const;
