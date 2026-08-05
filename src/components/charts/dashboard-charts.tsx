import { Suspense } from "react";

import {
  ChartCard,
  ChartCardSkeleton,
  ChartDataTable,
} from "@/components/charts/chart-card";
import {
  CategoryBars,
  TrendLines,
} from "@/components/charts/plots-client";
import { CHART, hueOf } from "@/lib/charts/palette";
import {
  fetchHeadcountByDepartment,
  fetchHiresVsExits,
} from "@/lib/charts/dashboard-queries";

/**
 * The charts below the metric sections.
 *
 * Each one streams in its own Suspense boundary. The dashboard is the slowest
 * route in the application — 671ms to first byte and 2176ms to finish, after
 * the auth fix — and charts are the most expensive thing on it. Behind their
 * own boundaries the cards paint on the server's first flush and the charts
 * arrive when they are ready, so adding them costs nothing above the fold.
 */
export function DashboardCharts({ companyId }: { companyId: string | null }) {
  return (
    <section aria-labelledby="dashboard-charts" className="grid gap-4 lg:grid-cols-2">
      <h2 id="dashboard-charts" className="sr-only">
        Workforce charts
      </h2>
      <Suspense fallback={<ChartCardSkeleton />}>
        <HeadcountChart companyId={companyId} />
      </Suspense>
      <Suspense fallback={<ChartCardSkeleton />}>
        <FlowChart companyId={companyId} />
      </Suspense>
    </section>
  );
}

async function HeadcountChart({ companyId }: { companyId: string | null }) {
  const data = await fetchHeadcountByDepartment(companyId);
  const rows = data ?? [];

  // Two series that are separable on colour alone — teal against purple is
  // well clear of the floor under every simulation, so no dashing is needed.
  const series = [
    { label: "Women", colour: CHART.teal, shape: "square" as const },
    { label: "Men", colour: CHART.purple, shape: "square" as const },
  ];

  return (
    <ChartCard
      title="Headcount by department"
      description="Active employees in each department, split by gender. Departments beyond the largest seven are grouped as Other."
      series={series}
      isEmpty={rows.length === 0}
      emptyMessage={
        data === null
          ? "This chart could not be loaded."
          : "No departments with active employees yet."
      }
      footer={
        <ChartDataTable
          caption="Headcount by department, split by gender"
          columns={["Department", "Women", "Men", "Total"]}
          rows={rows.map((r) => [
            r.department,
            r.women,
            r.men,
            r.women + r.men,
          ])}
        />
      }
    >
      <CategoryBars
        data={rows.map((r) => ({ ...r }))}
        xKey="department"
        bars={[
          { key: "women", label: "Women", colour: CHART.teal },
          { key: "men", label: "Men", colour: CHART.purple },
        ]}
      />
    </ChartCard>
  );
}

async function FlowChart({ companyId }: { companyId: string | null }) {
  const data = await fetchHiresVsExits(companyId);
  const rows = data ?? [];
  const hasAny = rows.some((r) => r.hires > 0 || r.exits > 0);

  // Teal and rose, not green and rose. Green against rose measured ΔE 2.7
  // under deuteranopia — the two lines would be one line for a reader with it.
  // Exits are dashed as well, so the distinction survives greyscale printing.
  const series = [
    { label: "Hires", colour: hueOf("hires"), shape: "line" as const },
    { label: "Exits", colour: hueOf("exits"), shape: "dashed" as const },
  ];

  return (
    <ChartCard
      title="Hires and exits"
      description="People joining and leaving each month over the last year. Exits are dashed so the two stay distinct without relying on colour."
      series={series}
      isEmpty={!hasAny}
      emptyMessage={
        data === null
          ? "This chart could not be loaded."
          : "No joiners or leavers recorded in the last twelve months."
      }
      footer={
        <ChartDataTable
          caption="Hires and exits by month"
          columns={["Month", "Hires", "Exits"]}
          rows={rows.map((r) => [r.month, r.hires, r.exits])}
        />
      }
    >
      <TrendLines
        data={rows.map((r) => ({ ...r }))}
        xKey="month"
        lines={[
          { key: "hires", label: "Hires", colour: hueOf("hires") },
          { key: "exits", label: "Exits", colour: hueOf("exits"), dashed: true },
        ]}
      />
    </ChartCard>
  );
}
