import type { Metadata } from "next";
import Link from "next/link";
import { EyeOff } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getWhistleblowingSupabase } from "@/domains/whistleblowing/database";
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
  channelLabel,
  formatDate,
  plural,
  reportStatusStyle,
  todayIso,
} from "@/domains/whistleblowing/format";

export const metadata: Metadata = { title: "Whistleblowing" };

/** Everything except `access_code_hash`, which nothing in this app reads. */
const REPORT_COLUMNS =
  "id, company_id, reference, is_anonymous, reporter_employee_id, reporter_contact, category, summary, received_on, channel, status, assigned_to_employee_id, outcome, closed_at, retaliation_check_due, retaliation_reported, created_at";

export default async function WhistleblowingPage() {
  const ctx = await requirePermission(PERMISSIONS.WHISTLEBLOWING_HANDLE);

  const supabase = await getWhistleblowingSupabase();
  // No company filter: a group-level report carries no company at all, and row
  // level security has already decided which of these the caller may see.
  const { data: reports } = await supabase
    .from("whistleblowing_reports")
    .select(REPORT_COLUMNS)
    .order("received_on", { ascending: false });

  const rows = reports ?? [];
  const employeeIds = [
    ...new Set(
      [
        ...rows.map((row) => row.reporter_employee_id),
        ...rows.map((row) => row.assigned_to_employee_id),
      ].filter((value): value is string => value !== null),
    ),
  ];
  const { data: employees } =
    employeeIds.length > 0
      ? await supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name")
          .in("id", employeeIds)
      : { data: [] };

  const nameById = new Map(
    (employees ?? []).map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const companyById = new Map(ctx.companies.map((company) => [company.id, company.name]));

  const today = todayIso();
  const anonymous = rows.filter((row) => row.is_anonymous);
  const open = rows.filter(
    (row) => !["closed", "substantiated", "unsubstantiated"].includes(row.status),
  );
  const checksDue = rows.filter(
    (row) => row.retaliation_check_due !== null && row.retaliation_check_due <= today,
  );

  return (
    <div>
      <PageHeader
        title="Whistleblowing"
        description="Serious concerns raised about wrongdoing. Most are anonymous by design: the database holds no link between an anonymous report and the person who made it, and none can be added later."
      />

      {rows.length > 0 ? (
        <dl className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">Reports</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{rows.length}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">Anonymous</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {anonymous.length}
            </dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">Still open</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{open.length}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">Retaliation checks due</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {checksDue.length}
            </dd>
          </div>
        </dl>
      ) : null}

      {checksDue.length > 0 ? (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          {plural(checksDue.length, "retaliation check")} due. Retaliation against
          someone who spoke up is the main risk this scheme carries.
        </p>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title="No reports"
          description="No whistleblowing report has been received. Employees raise one from their own Raise a concern page, anonymously or in their own name."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reference</TableHead>
                <TableHead>Reporter</TableHead>
                <TableHead>Concern</TableHead>
                <TableHead>Received</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Assigned to</TableHead>
                <TableHead>Retaliation check</TableHead>
                <TableHead className="w-20 text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const status = reportStatusStyle(row.status);
                const checkDue =
                  row.retaliation_check_due !== null &&
                  row.retaliation_check_due <= today;
                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs">
                      <Link
                        href={`/relations/whistleblowing/${row.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {row.reference}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {row.company_id
                          ? (companyById.get(row.company_id) ?? "Another company")
                          : "Group level"}
                      </span>
                    </TableCell>
                    <TableCell>
                      {row.is_anonymous ? (
                        <>
                          <Badge variant="secondary" className="gap-1">
                            <EyeOff className="size-3" aria-hidden />
                            Anonymous
                          </Badge>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Not identifiable
                          </span>
                        </>
                      ) : (
                        <>
                          <Badge variant="outline">Named</Badge>
                          <span className="mt-1 block text-xs">
                            {row.reporter_employee_id
                              ? (nameById.get(row.reporter_employee_id) ??
                                "Not visible to you")
                              : (row.reporter_contact ?? "Contact not recorded")}
                          </span>
                        </>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[20rem]">
                      <span className="block truncate">{row.summary}</span>
                      <span className="block text-xs text-muted-foreground">
                        {categoryLabel(row.category)}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(row.received_on)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {channelLabel(row.channel)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={status.variant} className={status.className}>
                        {status.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.assigned_to_employee_id
                        ? (nameById.get(row.assigned_to_employee_id) ??
                          "Not visible to you")
                        : "Not assigned"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {row.retaliation_reported ? (
                        <Badge variant="destructive">Retaliation found</Badge>
                      ) : row.retaliation_check_due ? (
                        <>
                          {formatDate(row.retaliation_check_due)}
                          {checkDue ? (
                            <span className="block text-xs font-medium text-destructive">
                              Due
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not scheduled</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="outline" size="xs">
                        <Link href={`/relations/whistleblowing/${row.id}`}>Open</Link>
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
