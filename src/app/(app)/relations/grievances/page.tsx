import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getGrievancesSupabase } from "@/domains/grievances/database";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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

      {rows.length === 0 ? (
        <EmptyState
          title="No grievances"
          description="Nothing has been raised at this company. Employees raise a grievance from their own Raise a concern page."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reference</TableHead>
                <TableHead>Raised by</TableHead>
                <TableHead>About</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Raised</TableHead>
                <TableHead>Target date</TableHead>
                <TableHead>Handler</TableHead>
                <TableHead className="text-right">Open actions</TableHead>
                <TableHead className="w-20 text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const stage = stageStyle(row.stage);
                const status = statusStyle(row.status);
                const isOverdue =
                  isLiveStatus(row.status) &&
                  row.target_resolution_date !== null &&
                  row.target_resolution_date < today;
                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs">
                      <Link
                        href={`/relations/grievances/${row.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {row.reference ?? "No reference"}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">
                        {nameById.get(row.raised_by_employee_id) ?? "Not visible to you"}
                      </span>
                      <span className="block font-mono text-xs text-muted-foreground">
                        {numberById.get(row.raised_by_employee_id) ?? "—"}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-[18rem]">
                      <span className="block truncate">{row.summary}</span>
                      <span className="block text-xs text-muted-foreground">
                        {categoryLabel(row.category)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={stage.variant} className={stage.className}>
                        {stage.label}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={status.variant} className={status.className}>
                        {status.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(row.raised_on)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(row.target_resolution_date)}
                      {isOverdue ? (
                        <span className="block text-xs font-medium text-destructive">
                          Passed
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.handler_employee_id
                        ? (nameById.get(row.handler_employee_id) ?? "Not visible to you")
                        : "Not assigned"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {openActionsById.get(row.id) ?? 0}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="outline" size="xs">
                        <Link href={`/relations/grievances/${row.id}`}>Open</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
