import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getGrievancesSupabase } from "@/domains/grievances/database";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  categoryLabel,
  formatDate,
  isLiveStatus,
  plural,
  stageStyle,
  statusStyle,
  todayIso,
} from "@/domains/grievances/format";

export const metadata: Metadata = { title: "Grievances" };

export default async function GrievancesPage() {
  const ctx = await requirePermission(PERMISSIONS.GRIEVANCES_HANDLE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Your account has no company visibility yet. Contact your administrator."
      />
    );
  }

  const supabase = await getGrievancesSupabase();
  const { data: grievances } = await supabase
    .from("grievances")
    .select("*")
    .eq("company_id", activeCompany.id)
    .order("raised_on", { ascending: false });

  const rows = grievances ?? [];
  const grievanceIds = rows.map((row) => row.id);
  const employeeIds = [
    ...new Set(
      [
        ...rows.map((row) => row.raised_by_employee_id),
        ...rows.map((row) => row.handler_employee_id),
      ].filter((value): value is string => value !== null),
    ),
  ];

  const [{ data: actions }, { data: employees }] = await Promise.all([
    grievanceIds.length > 0
      ? supabase
          .from("grievance_actions")
          .select("id, grievance_id, status, due_date")
          .in("grievance_id", grievanceIds)
      : Promise.resolve({ data: [] }),
    employeeIds.length > 0
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name, employee_number")
          .in("id", employeeIds)
      : Promise.resolve({ data: [] }),
  ]);

  const nameById = new Map(
    (employees ?? []).map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const numberById = new Map(
    (employees ?? []).map((employee) => [employee.id, employee.employee_number]),
  );

  const today = todayIso();
  const openActionsById = new Map<string, number>();
  for (const action of actions ?? []) {
    if (action.status === "completed" || action.status === "cancelled") continue;
    openActionsById.set(
      action.grievance_id,
      (openActionsById.get(action.grievance_id) ?? 0) + 1,
    );
  }

  const live = rows.filter((row) => isLiveStatus(row.status));
  const unacknowledged = rows.filter((row) => row.status === "open");
  const overdue = live.filter(
    (row) => row.target_resolution_date !== null && row.target_resolution_date < today,
  );
  const unassigned = live.filter((row) => row.handler_employee_id === null);

  // Two name lookups, a number lookup, the action count and both badge styles
  // resolved once per row. In a column list each of these would otherwise run
  // inside a cell, and so once per column per render.
  //
  // "Not visible to you" rather than a blank: a handler can see a grievance
  // whose participants are outside their employee visibility, and an empty
  // cell would read as missing data rather than as a boundary working.
  const grievanceRows = rows.map((row) => ({
    row,
    stage: stageStyle(row.stage),
    status: statusStyle(row.status),
    raisedBy: nameById.get(row.raised_by_employee_id) ?? "Not visible to you",
    raisedByNumber: numberById.get(row.raised_by_employee_id) ?? "—",
    handler: row.handler_employee_id
      ? (nameById.get(row.handler_employee_id) ?? "Not visible to you")
      : "Not assigned",
    openActions: openActionsById.get(row.id) ?? 0,
    isOverdue:
      isLiveStatus(row.status) &&
      row.target_resolution_date !== null &&
      row.target_resolution_date < today,
  }));

  return (
    <div>
      <PageHeader
        title="Grievances"
        description={`Concerns raised by employees at ${activeCompany.name} about their own treatment at work. A grievance is visible to the person who raised it, its handler and HR — never to the person it is about.`}
      />

      {rows.length > 0 ? (
        <dl className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">Live</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{live.length}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">Not yet acknowledged</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {unacknowledged.length}
            </dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">No handler</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {unassigned.length}
            </dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">Past target date</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {overdue.length}
            </dd>
          </div>
        </dl>
      ) : null}

      {unacknowledged.length > 0 ? (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          {plural(unacknowledged.length, "grievance")} still to be acknowledged.
          Acknowledging one tells the employee it has been received and sets the
          date they can expect an answer by.
        </p>
      ) : null}


      <DataTable
        columns={[
          {
            key: "reference",
            header: "Reference",
            hideLabelInCard: true,
            cell: (r) => (
              <Link
                href={`/relations/grievances/${r.row.id}`}
                className="font-mono text-xs underline-offset-4 hover:underline"
              >
                {r.row.reference ?? "No reference"}
              </Link>
            ),
          },
          {
            key: "raised_by",
            header: "Raised by",
            cell: (r) => (
              <>
                <span className="font-medium">{r.raisedBy}</span>
                <span className="block font-mono text-xs text-muted-foreground">
                  {r.raisedByNumber}
                </span>
              </>
            ),
          },
          {
            key: "about",
            header: "About",
            cell: (r) => (
              <div className="max-w-[18rem]">
                <span className="block truncate">{r.row.summary}</span>
                <span className="block text-xs text-muted-foreground">
                  {categoryLabel(r.row.category)}
                </span>
              </div>
            ),
          },
          {
            // Stage is not a status — informal, formal and appeal are places in
            // the procedure, not verdicts — but it is a small closed vocabulary
            // shown as a pill, so it uses the same component with the domain's
            // own tones rather than a second badge style beside it.
            key: "stage",
            header: "Stage",
            cell: (r) => (
              <StatusBadge
                status={r.row.stage}
                label={r.stage.label}
                tone={r.stage.tone}
              />
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => (
              <StatusBadge
                status={r.row.status}
                label={r.status.label}
                tone={r.status.tone}
              />
            ),
          },
          {
            key: "raised",
            header: "Raised",
            hideOnMobile: true,
            cell: (r) => (
              <span className="whitespace-nowrap">
                {formatDate(r.row.raised_on)}
              </span>
            ),
          },
          {
            key: "target",
            header: "Target date",
            cell: (r) => (
              <span className="whitespace-nowrap">
                {formatDate(r.row.target_resolution_date)}
                {r.isOverdue ? (
                  <span className="block text-xs font-medium text-destructive">
                    Passed
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            key: "handler",
            header: "Handler",
            hideOnMobile: true,
            cell: (r) => (
              <span className="text-muted-foreground">{r.handler}</span>
            ),
          },
          {
            key: "open_actions",
            header: "Open actions",
            align: "right",
            cell: (r) => <span className="tabular-nums">{r.openActions}</span>,
          },
          {
            key: "open",
            header: "",
            align: "right",
            hideLabelInCard: true,
            cell: (r) => (
              <Button asChild variant="outline" size="xs">
                <Link href={`/relations/grievances/${r.row.id}`}>Open</Link>
              </Button>
            ),
          },
        ]}
        rows={grievanceRows}
        rowKey={(r) => r.row.id}
        // Scoped to one company and to grievances a handler may see, which
        // keeps this list short; the query is already ordered and unpaged.
        params={{
          page: 1,
          pageSize: Math.max(grievanceRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/relations/grievances"
        total={grievanceRows.length}
        caption="Grievances raised at this company"
        emptyTitle="No grievances"
        emptyDescription="Nothing has been raised at this company. Employees raise a grievance from their own Raise a concern page."
      />
    </div>
  );
}
