import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  ArchiveShiftTemplateButton,
  CreateRosterDialog,
  CreateShiftTemplateDialog,
  EditShiftTemplateDialog,
  SwapDecisionDialog,
} from "./roster-forms";

export const metadata: Metadata = { title: "Rosters & shifts" };

const ROSTER_STATUS_BADGES: Record<string, "default" | "secondary" | "outline"> = {
  draft: "secondary",
  published: "default",
  archived: "outline",
};

const SHIFT_KIND_LABELS: Record<string, string> = {
  fixed: "Fixed",
  rotating: "Rotating",
  night: "Night",
  split: "Split",
  weekend: "Weekend",
  on_call: "On call",
  standby: "Standby",
};

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function shortTime(value: string): string {
  return value.slice(0, 5);
}

export default async function RostersPage() {
  const ctx = await requirePermission(PERMISSIONS.ROSTERS_MANAGE);
  const canManageShifts = ctx.permissions.has(PERMISSIONS.SHIFTS_MANAGE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Rosters & shifts"
          description="Shift templates, roster building, and swap approvals."
        />
        <EmptyState
          title="No active company"
          description="No company is visible to your account. Contact your administrator."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const [
    { data: templates },
    { data: rosters },
    { data: departments },
    { data: swaps },
  ] = await Promise.all([
    supabase
      .from("shift_templates")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("is_archived")
      .order("code"),
    supabase
      .from("rosters")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("period_start", { ascending: false })
      .limit(50),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("shift_swap_requests")
      .select("*")
      .eq("company_id", activeCompany.id)
      .eq("status", "accepted")
      .order("created_at"),
  ]);

  const templateList = templates ?? [];
  const rosterList = rosters ?? [];
  const departmentList = departments ?? [];
  const swapList = swaps ?? [];
  const departmentNames = new Map(departmentList.map((d) => [d.id, d.name]));

  // Live assignment counts for the listed rosters in one read.
  const assignmentCounts = new Map<string, number>();
  if (rosterList.length > 0) {
    const { data: assignmentRows } = await supabase
      .from("roster_assignments")
      .select("roster_id")
      .in("roster_id", rosterList.map((r) => r.id))
      .eq("status", "assigned");
    for (const row of assignmentRows ?? []) {
      assignmentCounts.set(row.roster_id, (assignmentCounts.get(row.roster_id) ?? 0) + 1);
    }
  }

  // Swap context: work date from the assignment, names for both employees.
  const swapAssignments = new Map<string, { work_date: string }>();
  const swapNames = new Map<string, string>();
  if (swapList.length > 0) {
    const employeeIds = [
      ...new Set(
        swapList.flatMap((s) => [s.requested_by_employee, s.target_employee]),
      ),
    ];
    const [{ data: assignments }, { data: swapEmployees }] = await Promise.all([
      supabase
        .from("roster_assignments")
        .select("id, work_date")
        .in("id", swapList.map((s) => s.assignment_id)),
      supabase
        .from("employees")
        .select("id, first_name, surname, preferred_name")
        .in("id", employeeIds),
    ]);
    for (const a of assignments ?? []) swapAssignments.set(a.id, { work_date: a.work_date });
    for (const e of swapEmployees ?? []) swapNames.set(e.id, employeeDisplayName(e));
  }

  return (
    <div>
      <PageHeader
        title="Rosters & shifts"
        description={`Shift templates, roster building, and swap approvals for ${activeCompany.name}.`}
      >
        <CreateRosterDialog
          companyId={activeCompany.id}
          departments={departmentList}
        />
      </PageHeader>

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Shift templates</CardTitle>
            <CardDescription>
              Reusable shift definitions assigned to roster days.
            </CardDescription>
            {canManageShifts ? (
              <CardAction>
                <CreateShiftTemplateDialog companyId={activeCompany.id} />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {templateList.length === 0 ? (
              <EmptyState
                title="No shift templates yet"
                description={
                  canManageShifts
                    ? "Create the first shift template — rosters assign shifts from these definitions."
                    : "No shift templates have been set up for this company."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead>Times</TableHead>
                      <TableHead>Break</TableHead>
                      <TableHead>Grace in/out</TableHead>
                      <TableHead>OT after</TableHead>
                      <TableHead>Status</TableHead>
                      {canManageShifts ? (
                        <TableHead className="w-24 text-right">Actions</TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {templateList.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="font-mono text-xs">{t.code}</TableCell>
                        <TableCell className="font-medium">{t.name}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {SHIFT_KIND_LABELS[t.kind] ?? t.kind}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {shortTime(t.start_time)}–{shortTime(t.end_time)}
                          {t.crosses_midnight ? (
                            <span className="ml-1 text-xs text-muted-foreground">+1d</span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {t.break_minutes}m{t.paid_break ? " paid" : ""}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {t.grace_in_minutes}m / {t.grace_out_minutes}m
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {t.overtime_after_minutes === null
                            ? "—"
                            : `${t.overtime_after_minutes}m`}
                        </TableCell>
                        <TableCell>
                          {t.is_archived ? (
                            <Badge variant="secondary">Archived</Badge>
                          ) : (
                            <Badge>Active</Badge>
                          )}
                        </TableCell>
                        {canManageShifts ? (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <EditShiftTemplateDialog template={t} />
                              <ArchiveShiftTemplateButton template={t} />
                            </div>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Rosters</CardTitle>
            <CardDescription>
              Draft rosters are only visible to planners; publishing notifies
              affected employees.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {rosterList.length === 0 ? (
              <EmptyState
                title="No rosters yet"
                description="Create the first roster to start assigning shifts."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Version</TableHead>
                      <TableHead>Assignments</TableHead>
                      <TableHead className="w-20 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rosterList.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-medium">
                          <Link
                            href={`/attendance/rosters/${r.id}`}
                            className="hover:underline"
                          >
                            {r.name}
                          </Link>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {r.department_id
                            ? departmentNames.get(r.department_id) ?? "—"
                            : "All departments"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(r.period_start)} – {formatDate(r.period_end)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={ROSTER_STATUS_BADGES[r.status] ?? "secondary"}>
                            {r.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">v{r.version}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {assignmentCounts.get(r.id) ?? 0}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild variant="outline" size="xs">
                            <Link href={`/attendance/rosters/${r.id}`}>Open</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Shift swaps awaiting approval</CardTitle>
            <CardDescription>
              Swaps the partner has accepted; approval performs the exchange
              atomically after a final leave-conflict check.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {swapList.length === 0 ? (
              <EmptyState
                title="No swaps awaiting approval"
                description="Accepted shift swap requests will appear here for a final decision."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Requested by</TableHead>
                      <TableHead>Swap with</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Requested</TableHead>
                      <TableHead className="w-20 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {swapList.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium">
                          {swapNames.get(s.requested_by_employee) ?? "Unknown"}
                        </TableCell>
                        <TableCell>
                          {swapNames.get(s.target_employee) ?? "Unknown"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {swapAssignments.has(s.assignment_id)
                            ? formatDate(swapAssignments.get(s.assignment_id)!.work_date)
                            : "—"}
                        </TableCell>
                        <TableCell className="max-w-52 truncate text-muted-foreground">
                          {s.reason ?? "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {new Date(s.created_at).toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </TableCell>
                        <TableCell className="text-right">
                          <SwapDecisionDialog
                            swapId={s.id}
                            summary={`${swapNames.get(s.requested_by_employee) ?? "Unknown"} ↔ ${swapNames.get(s.target_employee) ?? "Unknown"}${
                              swapAssignments.has(s.assignment_id)
                                ? ` on ${formatDate(swapAssignments.get(s.assignment_id)!.work_date)}`
                                : ""
                            }`}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
