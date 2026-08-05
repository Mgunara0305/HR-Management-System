import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The frame every chart sits in.
 *
 * Carries the parts a chart is wrong without: a title that says what is being
 * measured, a sentence explaining how to read it, a legend, and — for the
 * cases colour cannot cover — the numbers themselves.
 *
 * `series` is not decoration. Two or more series always get a legend, so
 * identity is never carried by colour alone, and the same list feeds the table
 * fallback. A chart that renders without declaring its series cannot do either.
 */
export type ChartSeries = {
  /** Shown in the legend and the table header. */
  label: string;
  /** A `var(--chart-*)` reference from `lib/charts/palette`. */
  colour: string;
  /** Mark shape, so the legend distinguishes without relying on hue. */
  shape?: "square" | "line" | "dashed";
};

export function ChartCard({
  title,
  description,
  series,
  children,
  footer,
  isEmpty,
  emptyMessage = "No data for this period yet.",
  className,
}: {
  title: string;
  /** One sentence on how to read it. Required — a chart nobody can read is decoration. */
  description: string;
  series: ChartSeries[];
  children: ReactNode;
  footer?: ReactNode;
  isEmpty?: boolean;
  emptyMessage?: string;
  className?: string;
}) {
  return (
    <figure
      className={cn(
        "flex flex-col rounded-xl border bg-card p-5 shadow-sm",
        className,
      )}
    >
      <figcaption className="mb-1">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </figcaption>

      {/* A single series needs no legend — the title already names it. */}
      {series.length > 1 && (
        <ul className="mb-3 mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
          {series.map((s) => (
            <li
              key={s.label}
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <LegendMark colour={s.colour} shape={s.shape ?? "square"} />
              {/* Text stays in ink, never the series colour. */}
              <span>{s.label}</span>
            </li>
          ))}
        </ul>
      )}

      {isEmpty ? (
        <div className="flex min-h-[180px] flex-1 items-center justify-center rounded-lg border border-dashed bg-muted/20">
          <p className="px-6 text-center text-sm text-muted-foreground">
            {emptyMessage}
          </p>
        </div>
      ) : (
        <div className="min-h-[180px] flex-1">{children}</div>
      )}

      {footer && <div className="mt-3 border-t pt-3">{footer}</div>}
    </figure>
  );
}

function LegendMark({ colour, shape }: { colour: string; shape: ChartSeries["shape"] }) {
  if (shape === "line" || shape === "dashed") {
    return (
      <span
        aria-hidden
        className="inline-block h-0 w-4 shrink-0 rounded-full border-t-2"
        style={{
          borderColor: colour,
          borderTopStyle: shape === "dashed" ? "dashed" : "solid",
        }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="inline-block size-2.5 shrink-0 rounded-[3px]"
      style={{ background: colour }}
    />
  );
}

/**
 * The numbers behind a chart, as a real table.
 *
 * This is the accessibility floor rather than a nicety: it is what a screen
 * reader reads, what survives a printout, and what settles an argument about a
 * value someone thinks they can see. Collapsed by default so it does not
 * compete with the chart.
 */
export function ChartDataTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: (string | number)[][];
}) {
  if (rows.length === 0) return null;
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
        <span className="group-open:hidden">Show the numbers</span>
        <span className="hidden group-open:inline">Hide the numbers</span>
      </summary>
      <div className="mt-2 max-h-56 overflow-auto">
        <table className="w-full text-xs">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-card">
            <tr className="border-b text-left text-muted-foreground">
              {columns.map((c, i) => (
                <th
                  key={c}
                  scope="col"
                  className={cn("py-1.5 pr-3 font-medium", i > 0 && "text-right")}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri} className="border-b last:border-0">
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    className={cn(
                      "py-1.5 pr-3 tabular-nums",
                      ci === 0 ? "text-foreground" : "text-right text-muted-foreground",
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Matches the chart frame exactly, so nothing shifts when data arrives. */
export function ChartCardSkeleton() {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm" aria-hidden>
      <div className="h-4 w-40 rounded bg-muted" />
      <div className="mt-2 h-3 w-56 rounded bg-muted/60" />
      <div className="mt-4 flex gap-4">
        <div className="h-3 w-16 rounded bg-muted/50" />
        <div className="h-3 w-16 rounded bg-muted/50" />
      </div>
      <div className="mt-3 min-h-[180px] flex-1 rounded-lg bg-muted/30" />
    </div>
  );
}
