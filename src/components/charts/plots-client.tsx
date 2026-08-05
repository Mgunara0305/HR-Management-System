"use client";

import dynamic from "next/dynamic";

/**
 * The plots, loaded in the browser only.
 *
 * Recharts sizes itself by measuring its container. On the server there is no
 * container to measure, so it renders at zero width and the markup it produces
 * does not match what the browser produces a moment later — React error #418, a
 * hydration mismatch. It surfaced for exactly the roles that can see the
 * dashboard charts and for nobody else, which is what pointed at the charts
 * rather than at the shell.
 *
 * `ssr: false` is the fix rather than a workaround: a chart that must measure
 * its own width has nothing useful to say before it has been laid out.
 *
 * It also keeps Recharts out of the server render and off the initial payload,
 * which the dashboard cares about more than most routes — it is the slowest one
 * in the application.
 *
 * The placeholder reserves the plot's exact height, so nothing shifts when the
 * real chart arrives.
 */

const Placeholder = ({ height = 220 }: { height?: number }) => (
  <div style={{ height }} aria-hidden className="w-full rounded-lg bg-muted/30" />
);

export const CategoryBars = dynamic(
  () => import("./plots").then((m) => m.CategoryBars),
  { ssr: false, loading: () => <Placeholder /> },
);

export const TrendLines = dynamic(
  () => import("./plots").then((m) => m.TrendLines),
  { ssr: false, loading: () => <Placeholder /> },
);
