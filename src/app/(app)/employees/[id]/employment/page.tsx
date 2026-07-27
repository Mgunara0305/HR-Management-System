import Link from "next/link";
import { notFound } from "next/navigation";

import { getServerSupabase } from "@/lib/database/server";
import { getEmployeeProfile } from "@/domains/employees/profile-queries";
import { employeeDisplayName } from "@/domains/employees/queries";
import { formatDate, humanise } from "@/domains/employees/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Fact, FactGrid } from "../facts";

const CONTRACT_BADGES: Record<string, "default" | "secondary" | "destructive"> = {
  active: "default",
  draft: "secondary",
  expired: "secondary",
  terminated: "destructive",
  renewed: "secondary",
};

export default async function EmployeeEmploymentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const employee = await getEmployeeProfile(id);
  if (!employee) notFound();
  const supabase = await getServerSupabase();

  const [{ data: contracts }, { data: assignments }] = await Promise.all([
    supabase
      .from("employee_contracts")
      .select("*")
      .eq("employee_id", id)
      .order("start_date", { ascending: false }),
    supabase
      .from("employee_assignments")
      .select("*")
      .eq("employee_id", id)
      .order("effective_from", { ascending: false }),
  ]);

  const allAssignments = assignments ?? [];
  const openAssignment =
    allAssignments.find((a) => !a.effective_to && a.assignment_type === "primary") ??
    null;
  const pastAssignments = allAssignments.filter((a) => a.effective_to);
  const activeContract = (contracts ?? []).find((c) => c.status === "active") ?? null;
  const pastContracts = (contracts ?? []).filter((c) => c.status !== "active");

  // Resolve names for every organisation entity referenced on this page.
  const collect = (key: keyof (typeof allAssignments)[number]) => [
    ...new Set(allAssignments.map((a) => a[key]).filter((v): v is string => Boolean(v))),
  ];
  const managerIds = [
    ...new Set(
      allAssignments
        .flatMap((a) => [a.manager_employee_id, a.dotted_manager_employee_id])
        .filter((v): v is string => Boolean(v)),
    ),
  ];

  const fetchNames = async (
    table: "branches" | "divisions" | "departments" | "teams" | "cost_centres" | "locations" | "job_grades",
    ids: string[],
  ) => {
    if (ids.length === 0) return new Map<string, string>();
    const { data } = await supabase.from(table).select("id, name").in("id", ids);
    return new Map((data ?? []).map((r) => [r.id, r.name]));
  };

  const [branches, divisions, departments, teams, costCentres, locations, grades, positions, managers] =
    await Promise.all([
      fetchNames("branches", collect("branch_id")),
      fetchNames("divisions", collect("division_id")),
      fetchNames("departments", collect("department_id")),
      fetchNames("teams", collect("team_id")),
      fetchNames("cost_centres", collect("cost_centre_id")),
      fetchNames("locations", collect("location_id")),
      fetchNames("job_grades", collect("job_grade_id")),
      (async () => {
        const ids = collect("position_id");
        if (ids.length === 0) return new Map<string, string>();
        const { data } = await supabase.from("positions").select("id, title").in("id", ids);
        return new Map((data ?? []).map((r) => [r.id, r.title]));
      })(),
      (async () => {
        if (managerIds.length === 0) {
          return new Map<string, { id: string; name: string }>();
        }
        const { data } = await supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name")
          .in("id", managerIds);
        return new Map(
          (data ?? []).map((m) => [m.id, { id: m.id, name: employeeDisplayName(m) }]),
        );
      })(),
    ]);

  const managerLink = (managerId: string | null) => {
    if (!managerId) return "—";
    const manager = managers.get(managerId);
    if (!manager) return "—";
    return (
      <Link href={`/employees/${manager.id}`} className="hover:underline">
        {manager.name}
      </Link>
    );
  };

  return (
    <div className="grid gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Active contract</CardTitle>
          </CardHeader>
          <CardContent>
            {activeContract ? (
              <FactGrid>
                <Fact label="Type">{humanise(activeContract.contract_type)}</Fact>
                <Fact label="Status">
                  <Badge variant={CONTRACT_BADGES[activeContract.status] ?? "secondary"}>
                    {humanise(activeContract.status)}
                  </Badge>
                </Fact>
                <Fact label="Start date">{formatDate(activeContract.start_date)}</Fact>
                <Fact label="End date">{formatDate(activeContract.end_date)}</Fact>
                <Fact label="Probation ends">{formatDate(activeContract.probation_end)}</Fact>
                <Fact label="Confirmed on">{formatDate(activeContract.confirmation_date)}</Fact>
                <Fact label="Notice period">
                  {activeContract.notice_period_days != null
                    ? `${activeContract.notice_period_days} days`
                    : "—"}
                </Fact>
              </FactGrid>
            ) : (
              <p className="text-sm text-muted-foreground">No active contract.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Current assignment</CardTitle>
          </CardHeader>
          <CardContent>
            {openAssignment ? (
              <FactGrid>
                <Fact label="Job title">{openAssignment.job_title ?? "—"}</Fact>
                <Fact label="Position">
                  {openAssignment.position_id
                    ? (positions.get(openAssignment.position_id) ?? "—")
                    : "—"}
                </Fact>
                <Fact label="Job grade">
                  {openAssignment.job_grade_id
                    ? (grades.get(openAssignment.job_grade_id) ?? "—")
                    : "—"}
                </Fact>
                <Fact label="Branch">
                  {openAssignment.branch_id ? (branches.get(openAssignment.branch_id) ?? "—") : "—"}
                </Fact>
                <Fact label="Division">
                  {openAssignment.division_id
                    ? (divisions.get(openAssignment.division_id) ?? "—")
                    : "—"}
                </Fact>
                <Fact label="Department">
                  {openAssignment.department_id
                    ? (departments.get(openAssignment.department_id) ?? "—")
                    : "—"}
                </Fact>
                <Fact label="Team">
                  {openAssignment.team_id ? (teams.get(openAssignment.team_id) ?? "—") : "—"}
                </Fact>
                <Fact label="Cost centre">
                  {openAssignment.cost_centre_id
                    ? (costCentres.get(openAssignment.cost_centre_id) ?? "—")
                    : "—"}
                </Fact>
                <Fact label="Location">
                  {openAssignment.location_id
                    ? (locations.get(openAssignment.location_id) ?? "—")
                    : "—"}
                </Fact>
                <Fact label="Manager">{managerLink(openAssignment.manager_employee_id)}</Fact>
                <Fact label="Dotted-line manager">
                  {managerLink(openAssignment.dotted_manager_employee_id)}
                </Fact>
                <Fact label="Effective from">{formatDate(openAssignment.effective_from)}</Fact>
              </FactGrid>
            ) : (
              <p className="text-sm text-muted-foreground">No open primary assignment.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Past assignments</CardTitle>
        </CardHeader>
        <CardContent>
          {pastAssignments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No past assignments.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Period</TableHead>
                    <TableHead>Job title</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Branch</TableHead>
                    <TableHead>Manager</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pastAssignments.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(a.effective_from)} – {formatDate(a.effective_to)}
                      </TableCell>
                      <TableCell>{a.job_title ?? "—"}</TableCell>
                      <TableCell>
                        {a.department_id ? (departments.get(a.department_id) ?? "—") : "—"}
                      </TableCell>
                      <TableCell>
                        {a.branch_id ? (branches.get(a.branch_id) ?? "—") : "—"}
                      </TableCell>
                      <TableCell>{managerLink(a.manager_employee_id)}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {humanise(a.assignment_type)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {a.change_reason ?? "—"}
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
          <CardTitle>Past contracts</CardTitle>
        </CardHeader>
        <CardContent>
          {pastContracts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No past contracts.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>Start</TableHead>
                    <TableHead>End</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Note</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pastContracts.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>{humanise(c.contract_type)}</TableCell>
                      <TableCell>{formatDate(c.start_date)}</TableCell>
                      <TableCell>{formatDate(c.end_date)}</TableCell>
                      <TableCell>
                        <Badge variant={CONTRACT_BADGES[c.status] ?? "secondary"}>
                          {humanise(c.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{c.note ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
