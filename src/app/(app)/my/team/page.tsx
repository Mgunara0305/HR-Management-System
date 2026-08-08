import type { Metadata } from "next";
import Link from "next/link";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { formatDate } from "@/domains/employees/format";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { ExportTeamButton } from "./export-team-button";
import {
  TeamRequestChangeDialog,
  type TeamChangeTargets,
  type TeamMember,
} from "./team-change-request";

export const metadata: Metadata = { title: "My team" };

function isoDaysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function NoReports() {
  return (
    <div>
      <PageHeader
        title="My team"
        description="Your direct reports, team alerts, and change requests."
      />
      <EmptyState
        title="You have no direct reports."
        description="When employees are assigned to report to you, they appear here with contract, probation, and document alerts."
      />
    </div>
  );
}

export default async function MyTeamPage() {
  const ctx = await getAccessContext();
  const canExport = ctx.permissions.has(PERMISSIONS.REPORTS_EXPORT);
  const supabase = await getServerSupabase();

  const { data: myEmployeeId } = await supabase.rpc("current_employee_id");
  if (!myEmployeeId) return <NoReports />;

  const [{ data: me }, { data: directAssignments }] = await Promise.all([
    supabase
      .from("employees")
      .select("company_id")
      .eq("id", myEmployeeId)
      .maybeSingle(),
    supabase
      .from("employee_assignments")
      .select("employee_id, job_title, department_id, position_id")
      .eq("manager_employee_id", myEmployeeId)
      .is("effective_to", null)
      .eq("assignment_type", "primary"),
  ]);

  const directIds = [
    ...new Set((directAssignments ?? []).map((a) => a.employee_id)),
  ];
  if (directIds.length === 0) return <NoReports />;

  const companyId = me?.company_id ?? null;

  const [
    { data: directEmployees },
    { data: contracts },
    { data: departments },
    { data: positions },
    { data: managerCandidates },
    { data: rules },
    { data: categories },
    { data: documents },
    { data: indirectAssignments },
  ] = await Promise.all([
    supabase
      .from("employees")
      .select(
        "id, employee_number, first_name, surname, preferred_name, title, employment_status, employment_type, work_email, phone, alt_phone, personal_email",
      )
      .in("id", directIds)
      .eq("record_status", "active")
      .order("surname")
      .order("first_name"),
    supabase
      .from("employee_contracts")
      .select("employee_id, end_date, probation_end")
      .in("employee_id", directIds)
      .eq("status", "active"),
    supabase
      .from("departments")
      .select("id, name, company_id")
      .eq("is_archived", false)
      .order("name"),
    companyId
      ? supabase
          .from("positions")
          .select("id, title")
          .eq("company_id", companyId)
          .eq("is_archived", false)
          .order("title")
      : Promise.resolve({ data: [] }),
    companyId
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name")
          .eq("company_id", companyId)
          .eq("record_status", "active")
          .order("surname")
          .order("first_name")
          .limit(300)
      : Promise.resolve({ data: [] }),
    companyId
      ? supabase
          .from("required_document_rules")
          .select("category_id, employment_type")
          .eq("is_mandatory", true)
          .or(`company_id.is.null,company_id.eq.${companyId}`)
      : Promise.resolve({ data: [] }),
    supabase.from("document_categories").select("id, name, sensitivity"),
    supabase
      .from("documents")
      .select("employee_id, category_id")
      .in("employee_id", directIds)
      .eq("status", "active"),
    supabase
      .from("employee_assignments")
      .select("employee_id, job_title, manager_employee_id")
      .in("manager_employee_id", directIds)
      .is("effective_to", null)
      .eq("assignment_type", "primary"),
  ]);

  const directs = directEmployees ?? [];
  if (directs.length === 0) return <NoReports />;

  const directIdSet = new Set(directs.map((e) => e.id));
  const assignmentByEmployee = new Map(
    (directAssignments ?? []).map((a) => [a.employee_id, a]),
  );
  const contractByEmployee = new Map(
    (contracts ?? []).map((c) => [c.employee_id, c]),
  );
  const departmentNames = new Map(
    (departments ?? []).map((d) => [d.id, d.name]),
  );
  const positionTitles = new Map((positions ?? []).map((p) => [p.id, p.title]));

  // Mandatory document rules, limited to categories a manager can actually
  // verify (standard sensitivity — confidential/medical metadata is hidden
  // by RLS, so counting those would flag documents HR may well hold).
  const standardCategoryNames = new Map<string, string>();
  for (const c of categories ?? []) {
    if (c.sensitivity === "standard") standardCategoryNames.set(c.id, c.name);
  }
  const docsByEmployee = new Map<string, Set<string>>();
  for (const d of documents ?? []) {
    const set = docsByEmployee.get(d.employee_id) ?? new Set<string>();
    set.add(d.category_id);
    docsByEmployee.set(d.employee_id, set);
  }
  const missingDocsFor = (employeeId: string, employmentType: string) => {
    const missing = new Set<string>();
    for (const rule of rules ?? []) {
      if (rule.employment_type && rule.employment_type !== employmentType) {
        continue;
      }
      const name = standardCategoryNames.get(rule.category_id);
      if (!name) continue;
      if (!docsByEmployee.get(employeeId)?.has(rule.category_id)) {
        missing.add(name);
      }
    }
    return [...missing].sort();
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const contractHorizon = isoDaysFromNow(60);
  const probationHorizon = isoDaysFromNow(30);

  const teamRows = directs.map((e) => {
    const assignment = assignmentByEmployee.get(e.id);
    const jobTitle =
      assignment?.job_title ??
      (assignment?.position_id
        ? (positionTitles.get(assignment.position_id) ?? null)
        : null);
    return {
      employee: e,
      name: employeeDisplayName(e),
      jobTitle,
      departmentName: assignment?.department_id
        ? (departmentNames.get(assignment.department_id) ?? null)
        : null,
      contract: contractByEmployee.get(e.id) ?? null,
      missingDocs: missingDocsFor(e.id, e.employment_type),
    };
  });

  const expiringContracts = teamRows.filter(
    (r) => r.contract?.end_date && r.contract.end_date <= contractHorizon,
  );
  const endingProbations = teamRows.filter(
    (r) =>
      r.contract?.probation_end &&
      r.contract.probation_end >= todayIso &&
      r.contract.probation_end <= probationHorizon,
  );
  const missingDocuments = teamRows.filter((r) => r.missingDocs.length > 0);

  // One level below the direct reports: reports of reports.
  const directNameById = new Map(teamRows.map((r) => [r.employee.id, r.name]));
  const indirectIds = [
    ...new Set(
      (indirectAssignments ?? [])
        .map((a) => a.employee_id)
        .filter((id) => id !== myEmployeeId && !directIdSet.has(id)),
    ),
  ];
  const { data: indirectEmployees } =
    indirectIds.length > 0
      ? await supabase
          .from("employees")
          .select("id, employee_number, first_name, surname, preferred_name")
          .in("id", indirectIds)
          .eq("record_status", "active")
          .order("surname")
          .order("first_name")
      : { data: [] };
  const indirectAssignmentByEmployee = new Map(
    (indirectAssignments ?? []).map((a) => [a.employee_id, a]),
  );
  const indirects = indirectEmployees ?? [];

  const targets: TeamChangeTargets = {
    departments: (departments ?? [])
      .filter((d) => d.company_id === companyId)
      .map((d) => ({ id: d.id, name: d.name })),
    managers: (managerCandidates ?? []).map((m) => ({
      id: m.id,
      name: employeeDisplayName(m),
    })),
    positions: (positions ?? []).map((p) => ({ id: p.id, title: p.title })),
  };

  const toMember = (row: (typeof teamRows)[number]): TeamMember => ({
    id: row.employee.id,
    name: row.name,
    title: row.employee.title,
    firstName: row.employee.first_name,
    surname: row.employee.surname,
    preferredName: row.employee.preferred_name,
    phone: row.employee.phone,
    altPhone: row.employee.alt_phone,
    personalEmail: row.employee.personal_email,
    jobTitle: row.jobTitle,
  });

  const contractEndCell = (row: (typeof teamRows)[number]) => {
    if (!row.contract) return <span className="text-muted-foreground">—</span>;
    if (!row.contract.end_date) {
      return <span className="text-muted-foreground">Open-ended</span>;
    }
    if (row.contract.end_date <= contractHorizon) {
      return (
        <Badge variant="destructive">{formatDate(row.contract.end_date)}</Badge>
      );
    }
    return <span>{formatDate(row.contract.end_date)}</span>;
  };

  return (
    <div className="grid gap-6">
      <PageHeader
        title="My team"
        description={`${teamRows.length} direct report${teamRows.length === 1 ? "" : "s"}${
          indirects.length > 0
            ? ` · ${indirects.length} indirect report${indirects.length === 1 ? "" : "s"}`
            : ""
        }. Changes to a report's record travel through HR approval.`}
      >
        {canExport ? <ExportTeamButton /> : null}
      </PageHeader>

      {/* Alert cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Contracts expiring</CardTitle>
            <CardDescription>
              Active contracts ending within 60 days.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {expiringContracts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No contracts end in the next 60 days.
              </p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {expiringContracts.map((r) => (
                  <li
                    key={r.employee.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <Link
                      href={`/employees/${r.employee.id}`}
                      className="truncate hover:underline"
                    >
                      {r.name}
                    </Link>
                    <Badge variant="destructive">
                      {formatDate(r.contract?.end_date)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Probation ending</CardTitle>
            <CardDescription>
              Probation periods ending within 30 days.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {endingProbations.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No probation periods end in the next 30 days.
              </p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {endingProbations.map((r) => (
                  <li
                    key={r.employee.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <Link
                      href={`/employees/${r.employee.id}`}
                      className="truncate hover:underline"
                    >
                      {r.name}
                    </Link>
                    <Badge variant="secondary">
                      {formatDate(r.contract?.probation_end)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Missing documents</CardTitle>
            <CardDescription>
              Mandatory standard documents without an active copy on file.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {missingDocuments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No mandatory documents are missing.
              </p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {missingDocuments.map((r) => (
                  <li key={r.employee.id}>
                    <Link
                      href={`/employees/${r.employee.id}`}
                      className="hover:underline"
                    >
                      {r.name}
                    </Link>
                    <p className="text-muted-foreground">
                      {r.missingDocs.join(", ")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <DataTable
        columns={[
          {
            key: "name",
            header: "Name",
            hideLabelInCard: true,
            cell: (r) => (
              <Link
                href={`/employees/${r.employee.id}`}
                className="font-medium hover:underline"
              >
                {r.name}
              </Link>
            ),
          },
          {
            key: "number",
            header: "Number",
            cell: (r) => (
              <span className="font-mono text-xs">
                {r.employee.employee_number ?? "—"}
              </span>
            ),
          },
          { key: "job_title", header: "Job title", cell: (r) => r.jobTitle ?? "—" },
          {
            key: "department",
            header: "Department",
            cell: (r) => r.departmentName ?? "—",
          },
          {
            // Employment status is the vocabulary the shared tone map was
            // built from, so this needs no per-page override.
            key: "status",
            header: "Status",
            cell: (r) => <StatusBadge status={r.employee.employment_status} />,
          },
          {
            key: "contract_end",
            header: "Contract end",
            cell: (r) => (
              <span className="whitespace-nowrap">{contractEndCell(r)}</span>
            ),
          },
          {
            key: "contact",
            header: "Contact",
            hideOnMobile: true,
            cell: (r) => (
              <span className="text-muted-foreground">
                {r.employee.work_email ?? r.employee.phone ?? "—"}
              </span>
            ),
          },
          {
            key: "actions",
            header: "Actions",
            align: "right",
            hideLabelInCard: true,
            cell: (r) => (
              <TeamRequestChangeDialog member={toMember(r)} targets={targets} />
            ),
          },
        ]}
        rows={teamRows}
        rowKey={(r) => r.employee.id}
        params={{
          page: 1,
          pageSize: Math.max(teamRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/my/team"
        total={teamRows.length}
        caption="Your direct reports"
        emptyTitle="No direct reports"
        emptyDescription="Nobody currently reports to you."
      />

      {/* Indirect reports */}
      <Card>
        <CardHeader>
          <CardTitle>Indirect reports</CardTitle>
          <CardDescription>
            Employees who report to your direct reports.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {indirects.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Your direct reports have no reports of their own.
            </p>
          ) : (
            <details className="group">
              <summary className="cursor-pointer text-sm font-medium">
                {indirects.length} indirect report
                {indirects.length === 1 ? "" : "s"} — expand for details
              </summary>
              <ul className="mt-3 grid gap-2 text-sm">
                {indirects.map((e) => {
                  const assignment = indirectAssignmentByEmployee.get(e.id);
                  const via = assignment?.manager_employee_id
                    ? directNameById.get(assignment.manager_employee_id)
                    : undefined;
                  return (
                    <li
                      key={e.id}
                      className="flex flex-col gap-0.5 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <Link
                        href={`/employees/${e.id}`}
                        className="font-medium hover:underline"
                      >
                        {employeeDisplayName(e)}
                      </Link>
                      <span className="text-muted-foreground">
                        {assignment?.job_title ? `${assignment.job_title} · ` : ""}
                        {via ? `reports to ${via}` : "reporting line unknown"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
