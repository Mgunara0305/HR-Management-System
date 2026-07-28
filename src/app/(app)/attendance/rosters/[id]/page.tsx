import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  PublishRosterButton,
  RosterGrid,
  type GridCell,
  type GridEmployee,
  type ShiftOption,
} from "./roster-editor";

export const metadata: Metadata = { title: "Roster editor" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const DAYS_PER_PAGE = 14;

const ROSTER_STATUS_BADGES: Record<string, "default" | "secondary" | "outline"> = {
  draft: "secondary",
  published: "default",
  archived: "outline",
};

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const stop = new Date(`${end}T00:00:00Z`);
  while (cursor <= stop && out.length < 366) {
    out.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

export default async function RosterEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  await requirePermission(PERMISSIONS.ROSTERS_MANAGE);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: roster } = await supabase
    .from("rosters")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!roster) notFound();

  const allDates = datesBetween(roster.period_start, roster.period_end);
  const totalWeeks = Math.max(1, Math.ceil(allDates.length / DAYS_PER_PAGE));
  const week = Math.min(totalWeeks, Math.max(1, Number(sp.week) || 1));
  const visibleDates = allDates.slice(
    (week - 1) * DAYS_PER_PAGE,
    week * DAYS_PER_PAGE,
  );

  const [
    { data: activeEmployees },
    { data: assignments },
    { data: templates },
    department,
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name, employee_number")
      .eq("company_id", roster.company_id)
      .eq("record_status", "active")
      .order("surname")
      .order("first_name"),
    supabase
      .from("roster_assignments")
      .select("id, employee_id, work_date, shift_template_id, status")
      .eq("roster_id", roster.id),
    supabase
      .from("shift_templates")
      .select("id, code, name, start_time, end_time, is_archived")
      .eq("company_id", roster.company_id)
      .order("code"),
    roster.department_id
      ? supabase
          .from("departments")
          .select("id, name")
          .eq("id", roster.department_id)
          .maybeSingle()
          .then((r) => r.data)
      : Promise.resolve(null),
  ]);

  const actives = activeEmployees ?? [];
  const assignmentRows = assignments ?? [];
  const templateList = templates ?? [];

  // Row set: active employees of the company; when the roster is scoped to a
  // department, restrict via each employee's open primary assignment, and
  // always keep anyone who already has a row on this roster (e.g. swapped in).
  const assignedEmployeeIds = new Set(assignmentRows.map((a) => a.employee_id));
  let rowEmployees = actives;
  if (roster.department_id) {
    const { data: openAssignments } = await supabase
      .from("employee_assignments")
      .select("employee_id, department_id")
      .in("employee_id", actives.map((e) => e.id))
      .is("effective_to", null)
      .eq("assignment_type", "primary");
    const inDepartment = new Set(
      (openAssignments ?? [])
        .filter((a) => a.department_id === roster.department_id)
        .map((a) => a.employee_id),
    );
    rowEmployees = actives.filter(
      (e) => inDepartment.has(e.id) || assignedEmployeeIds.has(e.id),
    );
  }

  // Names for assigned employees who are not in the active row set (archived
  // or moved) so their rows still render.
  const knownIds = new Set(rowEmployees.map((e) => e.id));
  const missingIds = [...assignedEmployeeIds].filter((eid) => !knownIds.has(eid));
  let extraEmployees: GridEmployee[] = [];
  if (missingIds.length > 0) {
    const { data: extras } = await supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name, employee_number")
      .in("id", missingIds);
    extraEmployees = (extras ?? []).map((e) => ({
      id: e.id,
      name: employeeDisplayName(e),
      number: e.employee_number,
    }));
  }

  const gridEmployees: GridEmployee[] = [
    ...rowEmployees.map((e) => ({
      id: e.id,
      name: employeeDisplayName(e),
      number: e.employee_number,
    })),
    ...extraEmployees,
  ].sort((a, b) => a.name.localeCompare(b.name));

  const templateCodes = new Map(templateList.map((t) => [t.id, t.code]));
  const cells: Record<string, GridCell> = {};
  for (const a of assignmentRows) {
    if (a.status === "cancelled") continue;
    const key = `${a.employee_id}|${a.work_date}`;
    const code = a.shift_template_id
      ? templateCodes.get(a.shift_template_id) ?? "?"
      : null;
    const cell = (cells[key] ??= {});
    if (a.status === "assigned") {
      cell.assigned = { code };
    } else {
      (cell.swapped ??= []).push({ code });
    }
  }

  const shiftOptions: ShiftOption[] = templateList
    .filter((t) => !t.is_archived)
    .map((t) => ({
      id: t.id,
      label: `${t.code} — ${t.name} (${t.start_time.slice(0, 5)}–${t.end_time.slice(0, 5)})`,
    }));

  const liveCount = assignmentRows.filter((a) => a.status === "assigned").length;

  return (
    <div>
      <PageHeader
        title={roster.name}
        description={`${formatDate(roster.period_start)} – ${formatDate(roster.period_end)} · ${
          department?.name ?? "All departments"
        } · ${liveCount} assignment${liveCount === 1 ? "" : "s"}`}
      >
        <Button asChild variant="ghost">
          <Link href="/attendance/rosters">← All rosters</Link>
        </Button>
        {roster.status !== "archived" ? (
          <PublishRosterButton
            rosterId={roster.id}
            rosterName={roster.name}
            published={roster.status === "published"}
          />
        ) : null}
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={ROSTER_STATUS_BADGES[roster.status] ?? "secondary"}>
          {roster.status}
        </Badge>
        <Badge variant="outline">v{roster.version}</Badge>
        {roster.status === "published" ? (
          <p className="text-sm text-muted-foreground">
            Published v{roster.version} — further edits require re-publish to
            reach employees and attendance derivation.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Draft — assignments only affect attendance once the roster is
            published.
          </p>
        )}
      </div>

      {shiftOptions.length === 0 ? (
        <div className="mb-4 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          No active shift templates exist yet — create them under{" "}
          <Link href="/attendance/rosters" className="underline">
            Rosters &amp; shifts
          </Link>{" "}
          before assigning shifts (rest days can still be assigned).
        </div>
      ) : null}

      {totalWeeks > 1 ? (
        <div className="mb-3 flex items-center justify-between text-sm">
          <p className="text-muted-foreground">
            Days {(week - 1) * DAYS_PER_PAGE + 1}–
            {(week - 1) * DAYS_PER_PAGE + visibleDates.length} of {allDates.length}
          </p>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm" disabled={week <= 1}>
              <Link href={`/attendance/rosters/${roster.id}?week=${week - 1}`}>
                Previous
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" disabled={week >= totalWeeks}>
              <Link href={`/attendance/rosters/${roster.id}?week=${week + 1}`}>
                Next
              </Link>
            </Button>
          </div>
        </div>
      ) : null}

      {gridEmployees.length === 0 ? (
        <EmptyState
          title="No employees to roster"
          description={
            roster.department_id
              ? "No active employees hold an open primary assignment in this department."
              : "This company has no active employees to assign shifts to."
          }
        />
      ) : (
        <RosterGrid
          rosterId={roster.id}
          employees={gridEmployees}
          dates={visibleDates}
          cells={cells}
          shiftOptions={shiftOptions}
        />
      )}
    </div>
  );
}
