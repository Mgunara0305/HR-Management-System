import Link from "next/link";
import { Suspense } from "react";

import { getServerSupabase } from "@/lib/database/server";
import { Card } from "@/components/ui/card";
import { CHART } from "@/lib/charts/palette";
import { cn } from "@/lib/utils";

/**
 * This month, for the signed-in person.
 *
 * Self-scoped like the profile rail: it resolves `current_employee_id` and
 * reads only that employee's attendance. A month grid of somebody else's
 * whereabouts is exactly the kind of panel that needs the visibility rules to
 * be right, and scoping it to self means there is nothing to get wrong.
 *
 * Day states come from `attendance_records.status`, which has fifteen values.
 * They are folded into four bands here, because a legend with fifteen entries
 * is not a legend. The bands are chosen so the distinctions somebody scans for
 * survive: was I here, was I off, was I away-but-working, did something go
 * wrong.
 *
 * **Colour is not the only channel.** Every marked day carries a letter as
 * well as a tint, the legend spells the bands out, and each cell has a title
 * naming the exact status. A grid of coloured squares with nothing else is
 * unreadable to a third of colour-blind readers and to anyone printing it.
 */

export type Band = "present" | "leave" | "elsewhere" | "exception";

const BAND_OF: Record<string, Band> = {
  present: "present",
  partial: "present",
  on_leave: "leave",
  sick: "leave",
  authorised_absence: "leave",
  public_holiday: "leave",
  rest_day: "leave",
  remote: "elsewhere",
  travel: "elsewhere",
  training: "elsewhere",
  late: "exception",
  absent: "exception",
  unauthorised_absence: "exception",
  suspended: "exception",
};

export const BAND = {
  present: { label: "Present", letter: "P", colour: CHART.teal },
  leave: { label: "Leave or holiday", letter: "L", colour: CHART.purple },
  elsewhere: { label: "Remote, travel or training", letter: "R", colour: CHART.blue },
  exception: { label: "Late or absent", letter: "!", colour: CHART.rose },
} as const;

/**
 * Which band a raw status falls into. Exported so it can be tested directly:
 * the development database has no attendance in the current month — the most
 * recent record is from July — so the marked-day path cannot be exercised by
 * loading the page, and the mapping is the part worth being sure of.
 */
export function bandOf(status: string): Band | undefined {
  return BAND_OF[status];
}

export function MonthCalendar() {
  return (
    <Suspense fallback={<CalendarSkeleton />}>
      <CalendarBody />
    </Suspense>
  );
}

async function CalendarBody() {
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) return null;

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const first = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(year, month + 1, 0));
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  const { data: records } = await supabase
    .from("attendance_records")
    .select("work_date, status")
    .eq("employee_id", employeeId)
    .gte("work_date", iso(first))
    .lte("work_date", iso(last));

  const byDay = new Map<number, string>();
  for (const r of records ?? []) {
    byDay.set(Number(r.work_date.slice(8, 10)), r.status);
  }

  // Monday-first, which is how a working week is read here. getUTCDay() is
  // Sunday-first, so Sunday's 0 becomes 6 rather than leading the row.
  const leading = (first.getUTCDay() + 6) % 7;
  const days = last.getUTCDate();
  const today = iso(now) === iso(new Date()) ? now.getUTCDate() : -1;

  const bandsPresent = new Set(
    [...byDay.values()].map((s) => BAND_OF[s]).filter(Boolean),
  );

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {first.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
        </h3>
        <Link
          href="/attendance"
          className="text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          My attendance
        </Link>
      </div>

      <table className="w-full table-fixed border-separate border-spacing-1">
        <caption className="sr-only">
          Your attendance for{" "}
          {first.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
        </caption>
        <thead>
          <tr>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <th
                key={d}
                scope="col"
                className="pb-1 text-[0.65rem] font-medium text-muted-foreground"
              >
                <abbr title={d} className="no-underline">
                  {d[0]}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.ceil((leading + days) / 7) }, (_, week) => (
            <tr key={week}>
              {Array.from({ length: 7 }, (_, dow) => {
                const day = week * 7 + dow - leading + 1;
                if (day < 1 || day > days) {
                  return <td key={dow} aria-hidden />;
                }
                const status = byDay.get(day);
                const band = status ? BAND_OF[status] : undefined;
                const spec = band ? BAND[band] : undefined;
                return (
                  <td key={dow} className="p-0">
                    <span
                      title={
                        status
                          ? `${day} — ${status.replaceAll("_", " ")}`
                          : String(day)
                      }
                      className={cn(
                        "flex aspect-square items-center justify-center rounded-md text-xs tabular-nums",
                        day === today && "ring-2 ring-primary ring-offset-1",
                        !spec && "text-muted-foreground",
                      )}
                      style={
                        spec
                          ? { background: `${spec.colour}1f`, color: spec.colour }
                          : undefined
                      }
                    >
                      {day}
                      {spec && (
                        // The second channel. Small, but it is what makes the
                        // grid readable without colour.
                        <span className="ml-0.5 text-[0.6rem] font-bold">
                          {spec.letter}
                        </span>
                      )}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {bandsPresent.size > 0 ? (
        <ul className="mt-3 grid gap-1.5 border-t pt-3">
          {(Object.keys(BAND) as Band[])
            .filter((b) => bandsPresent.has(b))
            .map((b) => (
              <li
                key={b}
                className="flex items-center gap-2 text-xs text-muted-foreground"
              >
                <span
                  aria-hidden
                  className="flex size-4 shrink-0 items-center justify-center rounded text-[0.6rem] font-bold"
                  style={{
                    background: `${BAND[b].colour}1f`,
                    color: BAND[b].colour,
                  }}
                >
                  {BAND[b].letter}
                </span>
                {BAND[b].label}
              </li>
            ))}
        </ul>
      ) : (
        <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
          No attendance recorded for you this month yet.
        </p>
      )}
    </Card>
  );
}

function CalendarSkeleton() {
  return (
    <Card className="p-4" aria-hidden>
      <div className="h-4 w-32 rounded bg-muted" />
      <div className="mt-3 grid grid-cols-7 gap-1">
        {Array.from({ length: 35 }, (_, i) => (
          <div key={i} className="aspect-square rounded-md bg-muted/40" />
        ))}
      </div>
    </Card>
  );
}
