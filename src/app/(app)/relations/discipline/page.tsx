import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getDisciplineSupabase } from "@/domains/discipline/schema";
import { employeeDisplayName } from "@/domains/employees/queries";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  capitalise,
  caseStageLabel,
  caseStatusStyle,
  formatDate,
  humanise,
  severityStyle,
} from "@/domains/discipline/format";
import { NewCaseDialog, type EmployeeOption } from "./new-case";

export const metadata: Metadata = { title: "Disciplinary" };

const DESCRIPTION =
  "Disciplinary cases you have access to, with the stage each has reached.";

export default async function DisciplinaryCasesPage() {
  const ctx = await requirePermission(PERMISSIONS.DISCIPLINE_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Disciplinary" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.DISCIPLINE_MANAGE);
  const supabase = await getDisciplineSupabase();

  // Row-level security decides which cases come back at all; the company
  // filter only narrows them to the company being worked in.
  const { data: cases } = await supabase
    .from("disciplinary_cases")
    .select("*")
    .eq("company_id", activeCompany.id)
    .order("reported_on", { ascending: false })
    .limit(200);

  const caseRows = cases ?? [];
  const caseIds = caseRows.map((record) => record.id);

  const [
    { data: allegations },
    { data: investigations },
    { data: hearings },
    { data: sanctions },
    { data: appeals },
    { data: employees },
  ] = await Promise.all([
    caseIds.length
      ? supabase
          .from("disciplinary_allegations")
          .select("id, case_id, notified_at")
          .in("case_id", caseIds)
      : Promise.resolve({ data: [] }),
    caseIds.length
      ? supabase
          .from("disciplinary_investigations")
          .select("id, case_id, completed_on")
          .in("case_id", caseIds)
      : Promise.resolve({ data: [] }),
    caseIds.length
      ? supabase
          .from("disciplinary_hearings")
          .select("id, case_id, status, scheduled_for")
          .in("case_id", caseIds)
      : Promise.resolve({ data: [] }),
    caseIds.length
      ? supabase
          .from("disciplinary_sanctions")
          .select("id, case_id, status")
          .in("case_id", caseIds)
      : Promise.resolve({ data: [] }),
    caseIds.length
      ? supabase
          .from("disciplinary_appeals")
          .select("id, case_id, status")
          .in("case_id", caseIds)
      : Promise.resolve({ data: [] }),
    canManage
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name, employee_number")
          .eq("company_id", activeCompany.id)
          .eq("record_status", "active")
          .order("surname")
          .limit(500)
      : Promise.resolve({ data: [] }),
  ]);

  const allegationRows = allegations ?? [];
  const investigationRows = investigations ?? [];
  const hearingRows = hearings ?? [];
  const sanctionRows = sanctions ?? [];
  const appealRows = appeals ?? [];

  // Names for the people on the case. Employee rows are a separate permission,
  // so anything not visible is said to be not visible rather than guessed at.
  const subjectIds = [
    ...new Set(
      caseRows.flatMap((record) =>
        [
          record.employee_id,
          record.investigator_employee_id,
          record.chair_employee_id,
        ].filter((value): value is string => value !== null),
      ),
    ),
  ];
  const { data: people } = subjectIds.length
    ? await supabase
        .from("employees")
        .select("id, first_name, surname, preferred_name, employee_number")
        .in("id", subjectIds)
    : { data: [] };

  const personById = new Map((people ?? []).map((person) => [person.id, person]));
  const nameOf = (id: string | null): string => {
    if (!id) return "—";
    const person = personById.get(id);
    return person ? employeeDisplayName(person) : "Not visible to you";
  };

  const employeeOptions: EmployeeOption[] = (employees ?? []).map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
  }));

  // The stage label needed counts from five separate arrays, and the old row
  // body filtered every one of them per case — five full scans a row, so
  // quadratic in the number of cases. Grouped once here instead.
  function groupBy<T extends { case_id: string }>(rows: T[]): Map<string, T[]> {
    const map = new Map<string, T[]>();
    for (const row of rows) {
      const list = map.get(row.case_id);
      if (list) list.push(row);
      else map.set(row.case_id, [row]);
    }
    return map;
  }
  const allegationsByCase = groupBy(allegationRows);
  const investigationsByCase = groupBy(investigationRows);
  const hearingsByCase = groupBy(hearingRows);
  const sanctionsByCase = groupBy(sanctionRows);
  const appealsByCase = groupBy(appealRows);

  const disciplineRows = caseRows.map((record) => {
    const caseAllegations = allegationsByCase.get(record.id) ?? [];
    const caseInvestigations = investigationsByCase.get(record.id) ?? [];
    const caseHearings = hearingsByCase.get(record.id) ?? [];
    return {
      record,
      status: caseStatusStyle(record.status),
      severity: severityStyle(record.severity),
      name: nameOf(record.employee_id),
      stage: caseStageLabel({
        allegations: caseAllegations.length,
        allegationsNotified: caseAllegations.filter(
          (row) => row.notified_at !== null,
        ).length,
        investigationsOpen: caseInvestigations.filter(
          (row) => row.completed_on === null,
        ).length,
        investigationsComplete: caseInvestigations.filter(
          (row) => row.completed_on !== null,
        ).length,
        hearingsScheduled: caseHearings.filter(
          (row) => row.status === "scheduled",
        ).length,
        hearingsHeld: caseHearings.filter((row) => row.status === "held").length,
        sanctions: (sanctionsByCase.get(record.id) ?? []).length,
        appealsOpen: (appealsByCase.get(record.id) ?? []).filter((row) =>
          openAppealStatuses.includes(row.status),
        ).length,
      }),
    };
  });

  const openAppealStatuses = ["lodged", "scheduled", "heard"];

  return (
    <div>
      <PageHeader title="Disciplinary" description={DESCRIPTION}>
        {canManage ? (
          <NewCaseDialog
            companyId={activeCompany.id}
            employees={employeeOptions}
          />
        ) : null}
      </PageHeader>
      <p className="mb-4 text-sm text-muted-foreground">
        A case is visible to the employee it concerns, the investigator, the
        chair, the HR adviser and holders of discipline permissions. A line
        manager gets no access through the reporting line, because they may be
        a party to the case.
      </p>

      <DataTable
        columns={[
          {
            key: "reference",
            header: "Reference",
            hideLabelInCard: true,
            cell: (r) => (
              <Link
                href={`/relations/discipline/${r.record.id}`}
                className="font-medium whitespace-nowrap underline underline-offset-4"
              >
                {r.record.reference ?? "Open case"}
              </Link>
            ),
          },
          {
            key: "employee",
            header: "Employee",
            cell: (r) => r.name,
          },
          {
            key: "category",
            header: "Category",
            cell: (r) => capitalise(humanise(r.record.category)),
          },
          {
            key: "severity",
            header: "Severity",
            cell: (r) => <StatusBadge {...r.severity} />,
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => <StatusBadge {...r.status} />,
          },
          {
            key: "stage",
            header: "Stage",
            cell: (r) => (
              <span className="text-sm text-muted-foreground">{r.stage}</span>
            ),
          },
          {
            key: "reported",
            header: "Reported",
            hideOnMobile: true,
            cell: (r) => (
              <span className="whitespace-nowrap">
                {formatDate(r.record.reported_on)}
              </span>
            ),
          },
        ]}
        rows={disciplineRows}
        rowKey={(r) => r.record.id}
        params={{
          page: 1,
          pageSize: Math.max(disciplineRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/relations/discipline"
        total={disciplineRows.length}
        caption="Disciplinary cases"
        emptyTitle="No cases"
        emptyDescription="There are no disciplinary cases you can see in this company."
      />
    </div>
  );
}
