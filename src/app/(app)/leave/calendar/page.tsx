import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { AwayPopover } from "./away-popover";
import { formatDate } from "../leave-format";

export const metadata: Metadata = { title: "Leave calendar" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LIVE_STATUSES = ["pending", "pending_hr", "approved"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Parse ?month=YYYY-MM, falling back to the current month. */
function parseMonth(value: string | undefined): { year: number; month: number } {
  const match = value?.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (match) return { year: Number(match[1]), month: Number(match[2]) };
  const now = new Date();
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
}

export default async function LeaveCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  let companyId: string | null = null;
  if (employeeId) {
    const { data: employee } = await supabase
      .from("employees")
      .select("company_id")
      .eq("id", employeeId)
      .maybeSingle();
    companyId = employee?.company_id ?? null;
  }
  if (!companyId) {
    const active = await getActiveCompany(ctx);
    companyId = active?.id ?? null;
  }

  if (!employeeId && !companyId) {
    return (
      <div>
        <PageHeader
          title="Leave calendar"
          description="Who is away, public holidays, and shutdown periods."
        />
        <EmptyState
          title="Nothing to show"
          description="No employee record is linked to your account and no company is visible to you. Contact HR."
        />
      </div>
    );
  }

  const { year, month } = parseMonth(params.month);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStart = `${year}-${pad(month)}-01`;
  const monthEnd = `${year}-${pad(month)}-${pad(daysInMonth)}`;
  const monthLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(
    "en-GB",
    { month: "long", year: "numeric", timeZone: "UTC" },
  );
  const prevMonth =
    month === 1 ? `${year - 1}-12` : `${year}-${pad(month - 1)}`;
  const nextMonth =
    month === 12 ? `${year + 1}-01` : `${year}-${pad(month + 1)}`;
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: leaveDays }, { data: holidays }, { data: shutdowns }] =
    await Promise.all([
      // Own + team leave in one query — RLS decides whose days are visible.
      supabase
        .from("leave_request_days")
        .select(
          "day, portion, leave_requests!inner(employee_id, status, employees!inner(first_name, surname, preferred_name))",
        )
        .gte("day", monthStart)
        .lte("day", monthEnd)
        .eq("chargeable", true)
        .in("leave_requests.status", LIVE_STATUSES),
      companyId
        ? supabase
            .from("public_holidays")
            .select("holiday_date, name")
            .gte("holiday_date", monthStart)
            .lte("holiday_date", monthEnd)
            .or(`company_id.eq.${companyId},company_id.is.null`)
        : Promise.resolve({ data: [] }),
      companyId
        ? supabase
            .from("shutdown_periods")
            .select("name, start_date, end_date")
            .eq("company_id", companyId)
            .lte("start_date", monthEnd)
            .gte("end_date", monthStart)
        : Promise.resolve({ data: [] }),
    ]);

  const holidayByDay = new Map<string, string>();
  for (const h of holidays ?? []) holidayByDay.set(h.holiday_date, h.name);

  const shutdownByDay = new Map<string, string>();
  for (const s of shutdowns ?? []) {
    for (let d = 1; d <= daysInMonth; d += 1) {
      const day = `${year}-${pad(month)}-${pad(d)}`;
      if (day >= s.start_date && day <= s.end_date) {
        shutdownByDay.set(day, s.name);
      }
    }
  }

  const ownByDay = new Map<string, number>();
  const teamByDay = new Map<string, string[]>();
  for (const row of leaveDays ?? []) {
    if (employeeId && row.leave_requests.employee_id === employeeId) {
      ownByDay.set(row.day, Number(row.portion));
    } else {
      const names = teamByDay.get(row.day) ?? [];
      names.push(employeeDisplayName(row.leave_requests.employees));
      teamByDay.set(row.day, names);
    }
  }
  for (const names of teamByDay.values()) names.sort();

  // Monday-first grid with leading/trailing blanks.
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const leading = (firstDow + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: leading }, () => null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(`${year}-${pad(month)}-${pad(d)}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const eventDays = cells.filter(
    (day): day is string =>
      day !== null &&
      (holidayByDay.has(day) ||
        shutdownByDay.has(day) ||
        ownByDay.has(day) ||
        teamByDay.has(day)),
  );

  return (
    <div>
      <PageHeader title="Leave calendar" description={monthLabel}>
        <Button asChild variant="outline" size="sm">
          <Link
            href={`/leave/calendar?month=${prevMonth}`}
            aria-label="Previous month"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/leave/calendar">This month</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link
            href={`/leave/calendar?month=${nextMonth}`}
            aria-label="Next month"
          >
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link href="/leave">My leave</Link>
        </Button>
      </PageHeader>

      {/* Legend */}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-amber-400" aria-hidden />
          Public holiday
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-muted-foreground/40" aria-hidden />
          Shutdown
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-primary" aria-hidden />
          Your leave
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-secondary" aria-hidden />
          Teammates away
        </span>
      </div>

      {/* Desktop month grid */}
      <div className="hidden md:block">
        <div className="grid grid-cols-7">
          {WEEKDAYS.map((w) => (
            <p
              key={w}
              className="py-1.5 text-center text-xs font-medium text-muted-foreground"
            >
              {w}
            </p>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border">
          {cells.map((day, index) =>
            day === null ? (
              <div key={`blank-${index}`} className="min-h-28 bg-muted/40" />
            ) : (
              <div
                key={day}
                className={`min-h-28 space-y-1 bg-background p-1.5 text-xs ${
                  day === today ? "ring-2 ring-inset ring-primary/40" : ""
                }`}
              >
                <p
                  className={`font-medium ${
                    day === today ? "text-primary" : ""
                  }`}
                >
                  {Number(day.slice(-2))}
                </p>
                {holidayByDay.has(day) ? (
                  <p
                    className="truncate rounded bg-amber-100 px-1.5 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                    title={holidayByDay.get(day)}
                  >
                    {holidayByDay.get(day)}
                  </p>
                ) : null}
                {shutdownByDay.has(day) ? (
                  <p
                    className="truncate rounded bg-muted px-1.5 py-0.5 text-muted-foreground"
                    title={shutdownByDay.get(day)}
                  >
                    {shutdownByDay.get(day)}
                  </p>
                ) : null}
                {ownByDay.has(day) ? (
                  <Badge className="max-w-full">
                    {(ownByDay.get(day) ?? 1) < 1 ? "Half day" : "On leave"}
                  </Badge>
                ) : null}
                {teamByDay.has(day) ? (
                  <AwayPopover names={teamByDay.get(day) ?? []} />
                ) : null}
              </div>
            ),
          )}
        </div>
      </div>

      {/* Mobile: stacked event list */}
      <div className="md:hidden">
        {eventDays.length === 0 ? (
          <EmptyState
            title="A quiet month"
            description="No leave, public holidays, or shutdown periods this month."
          />
        ) : (
          <ul className="grid gap-2">
            {eventDays.map((day) => (
              <li key={day} className="rounded-lg border p-3">
                <p className="text-sm font-medium">
                  {formatDate(day)}
                  {day === today ? (
                    <span className="ml-2 text-xs text-primary">Today</span>
                  ) : null}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  {holidayByDay.has(day) ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                      {holidayByDay.get(day)}
                    </span>
                  ) : null}
                  {shutdownByDay.has(day) ? (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
                      {shutdownByDay.get(day)}
                    </span>
                  ) : null}
                  {ownByDay.has(day) ? (
                    <Badge>
                      {(ownByDay.get(day) ?? 1) < 1
                        ? "You — half day"
                        : "You — on leave"}
                    </Badge>
                  ) : null}
                  {teamByDay.has(day) ? (
                    <AwayPopover names={teamByDay.get(day) ?? []} />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
