import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getDisciplineSupabase } from "@/domains/discipline/schema";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import {
  Card,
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

      <Card>
        <CardHeader>
          <CardTitle>Cases</CardTitle>
          <CardDescription>
            A case is visible to the employee it concerns, the investigator, the
            chair, the HR adviser and holders of discipline permissions. A line
            manager gets no access through the reporting line, because they may
            be a party to the case.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {caseRows.length === 0 ? (
            <EmptyState
              title="No cases"
              description="There are no disciplinary cases you can see in this company."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Stage</TableHead>
                    <TableHead className="whitespace-nowrap">Reported</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {caseRows.map((record) => {
                    const status = caseStatusStyle(record.status);
                    const severity = severityStyle(record.severity);
                    const caseAllegations = allegationRows.filter(
                      (row) => row.case_id === record.id,
                    );
                    const caseInvestigations = investigationRows.filter(
                      (row) => row.case_id === record.id,
                    );
                    const caseHearings = hearingRows.filter(
                      (row) => row.case_id === record.id,
                    );
                    const stage = caseStageLabel({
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
                      hearingsHeld: caseHearings.filter(
                        (row) => row.status === "held",
                      ).length,
                      sanctions: sanctionRows.filter(
                        (row) => row.case_id === record.id,
                      ).length,
                      appealsOpen: appealRows.filter(
                        (row) =>
                          row.case_id === record.id &&
                          openAppealStatuses.includes(row.status),
                      ).length,
                    });

                    return (
                      <TableRow key={record.id}>
                        <TableCell className="font-medium whitespace-nowrap">
                          <Link
                            href={`/relations/discipline/${record.id}`}
                            className="underline underline-offset-4"
                          >
                            {record.reference ?? "Open case"}
                          </Link>
                        </TableCell>
                        <TableCell>{nameOf(record.employee_id)}</TableCell>
                        <TableCell>
                          {capitalise(humanise(record.category))}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={severity.variant}
                            className={severity.className}
                          >
                            {severity.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={status.variant}
                            className={status.className}
                          >
                            {status.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {stage}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(record.reported_on)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
