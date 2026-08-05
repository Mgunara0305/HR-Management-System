"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_INK } from "@/lib/charts/palette";

/**
 * The two plot forms this dashboard needs.
 *
 * Bars for comparing categories, lines for change over time. That is the whole
 * decision — a pie would only earn its place for a small set of parts making a
 * meaningful whole, and nothing here is that.
 *
 * Deliberately absent: dual axes, gradients, 3D, and a number printed on every
 * point. Grid and axes are recessive; the data is the subject.
 *
 * Client components, so they are the only part of the dashboard shipping
 * Recharts. The frame, the legend and the table are server-rendered.
 */

const AXIS = {
  stroke: CHART_INK.axis,
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const;

/** Shared tooltip. Values are tabular so digits line up as the pointer moves. */
function TooltipBox({
  active,
  payload,
  label,
  unit,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string | number;
  unit?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-popover-foreground">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-muted-foreground">
          <span
            aria-hidden
            className="inline-block size-2 rounded-[2px]"
            style={{ background: p.color }}
          />
          <span>{p.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums text-foreground">
            {p.value?.toLocaleString()}
            {unit ?? ""}
          </span>
        </p>
      ))}
    </div>
  );
}

export type Datum = Record<string, string | number>;

export function CategoryBars({
  data,
  xKey,
  bars,
  unit,
  height = 220,
}: {
  data: Datum[];
  xKey: string;
  bars: { key: string; label: string; colour: string }[];
  unit?: string;
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
        {/* Horizontal only: vertical lines add nothing to a category read. */}
        <CartesianGrid stroke={CHART_INK.grid} vertical={false} />
        <XAxis
          dataKey={xKey}
          {...AXIS}
          interval={0}
          // Angled rather than truncated. Department names are long and a
          // clipped label is worse than a tilted one.
          angle={data.length > 5 ? -30 : 0}
          textAnchor={data.length > 5 ? "end" : "middle"}
          height={data.length > 5 ? 56 : 24}
        />
        <YAxis {...AXIS} allowDecimals={false} width={44} />
        <Tooltip
          cursor={{ fill: "var(--muted)", opacity: 0.4 }}
          content={<TooltipBox unit={unit} />}
        />
        {bars.map((b) => (
          <Bar
            key={b.key}
            dataKey={b.key}
            name={b.label}
            fill={b.colour}
            // 4px rounded data-end, anchored to the baseline.
            radius={[4, 4, 0, 0]}
            maxBarSize={38}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TrendLines({
  data,
  xKey,
  lines,
  unit,
  height = 220,
}: {
  data: Datum[];
  xKey: string;
  lines: { key: string; label: string; colour: string; dashed?: boolean }[];
  unit?: string;
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid stroke={CHART_INK.grid} vertical={false} />
        <XAxis dataKey={xKey} {...AXIS} minTickGap={16} />
        <YAxis {...AXIS} allowDecimals={false} width={44} />
        <Tooltip
          cursor={{ stroke: CHART_INK.axis, strokeWidth: 1 }}
          content={<TooltipBox unit={unit} />}
        />
        {lines.map((l) => (
          <Line
            key={l.key}
            type="monotone"
            dataKey={l.key}
            name={l.label}
            stroke={l.colour}
            strokeWidth={2}
            // Dash is a second channel, so a pair that is close under colour
            // vision deficiency stays separable without it.
            strokeDasharray={l.dashed ? "5 4" : undefined}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
