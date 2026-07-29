import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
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
  caseStatusStyle,
  formatDate,
  isOpenItem,
  plural,
  reasonLabel,
  settlementStatusStyle,
} from "@/domains/offboarding/format";
import { InitiateCaseDialog, type EmployeeOption } from "./initiate-case";

export const metadata: Metadata = { title: "Offboarding" };

const DESCRIPTION =
  "People leaving, what each of them still has to settle, and what is still owed to them.";

/** A small inline bar — clearance progress reads faster than a fraction alone. */
function ClearanceProgress({
  cleared,
  total,
  mandatoryOpen,
}: {
  cleared: number;
  total: number;
  mandatoryOpen: number;
}) {
  if (total === 0) {
    return (
      <span className="text-sm text-muted-foreground">
        No clearance list generated
      </span>
    );
  }
  const percent = Math.round((cleared / total) * 100);
  return (
    <div className="min-w-40">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="tabular-nums">
          {cleared} of {total} settled
        </span>
        <span className="tabular-nums text-muted-foreground">{percent}%</span>
      </div>
      <div
        className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${cleared} of ${total} clearance items settled`}
      >
        <div
          className={`h-full rounded-full ${
            mandatoryOpen > 0 ? "bg-amber-500" : "bg-emerald-600"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      {mandatoryOpen > 0 ? (
        <p className="mt-1 text-xs font-medium text-destructive">
          {plural(mandatoryOpen, "mandatory item")} open
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          Nothing mandatory outstanding
        </p>
      )}
    </div>
  );
}

export default async function OffboardingPage() {
  const ctx = await requirePermission(PERMISSIONS.OFFBOARDING_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Offboarding" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.OFFBOARDING_MANAGE);
  const supabase = await getServerSupabase();

  // Row-level security decides which cases come back at all; the company filter
  // only narrows them to the company being worked in.
  const { data: cases } = await supabase
    .from("offboarding_cases")
    .select("*")
    .eq("company_id", activeCompany.id)
    .order("last_working_day", { ascending: false })
    .limit(200);

  const caseRows = cases ?? [];
  const caseIds = caseRows.map((record) => record.id);

  const [{ data: items }, { data: settlements }, { data: employees }] =
    await Promise.all([
      caseIds.length
        ? supabase
            .from("clearance_items")
            .select("id, offboarding_id, status, is_mandatory")
            .in("offboarding_id", caseIds)
        : Promise.resolve({ data: [] }),
      caseIds.length
        ? supabase
            .from("final_settlements")
            .select("id, offboarding_id, status, net_payable, currency_code")
            .in("offboarding_id", caseIds)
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

  const itemRows = items ?? [];
  const settlementRows = settlements ?? [];

  // Names for the leavers. Employee rows are a separate permission, so anything
  // not visible is said to be not visible rather than guessed at.
  const personIds = [
    ...new Set(
      caseRows.flatMap((record) =>
        [record.employee_id, record.handover_to_employee_id].filter(
          (value): value is string => value !== null,
        ),
      ),
    ),
  ];
  const { data: people } = personIds.length
    ? await supabase
        .from("employees")
        .select("id, first_name, surname, preferred_name, employee_number")
        .in("id", personIds)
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

  const liveCases = caseRows.filter(
    (record) => record.status !== "completed" && record.status !== "cancelled",
  );
  const totalMandatoryOpen = itemRows.filter(
    (item) => item.is_mandatory && isOpenItem(item.status),
  ).length;

  return (
    <div>
      <PageHeader title="Offboarding" description={DESCRIPTION}>
        {canManage ? (
          <InitiateCaseDialog
            companyId={activeCompany.id}
            employees={employeeOptions}
          />
        ) : null}
      </PageHeader>

      <Card>
        <CardHeader>
          <CardTitle>Cases</CardTitle>
          <CardDescription>
            {caseRows.length === 0
              ? "A case is visible to the employee it concerns and to holders of offboarding permissions."
              : `${plural(liveCases.length, "case")} still open. ${
                  totalMandatoryOpen === 0
                    ? "Nothing mandatory is outstanding across them."
                    : `${plural(totalMandatoryOpen, "mandatory clearance item")} outstanding across them — final pay cannot be approved on a case while any of its own remain open.`
                }`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {caseRows.length === 0 ? (
            <EmptyState
              title="No offboarding cases"
              description={
                canManage
                  ? "Nobody is being offboarded in this company. Initiate a case when someone gives notice."
                  : "There are no offboarding cases you can see in this company."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead className="whitespace-nowrap">
                      Last working day
                    </TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Clearance</TableHead>
                    <TableHead>Final pay</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {caseRows.map((record) => {
                    const status = caseStatusStyle(record.status);
                    const caseItems = itemRows.filter(
                      (item) => item.offboarding_id === record.id,
                    );
                    const settled = caseItems.filter(
                      (item) => !isOpenItem(item.status),
                    ).length;
                    const mandatoryOpen = caseItems.filter(
                      (item) => item.is_mandatory && isOpenItem(item.status),
                    ).length;
                    const settlement = settlementRows.find(
                      (row) => row.offboarding_id === record.id,
                    );
                    const settlementStatus = settlement
                      ? settlementStatusStyle(settlement.status)
                      : null;

                    return (
                      <TableRow key={record.id}>
                        <TableCell className="font-medium">
                          <Link
                            href={`/offboarding/${record.id}`}
                            className="underline underline-offset-4"
                          >
                            {nameOf(record.employee_id)}
                          </Link>
                          {record.reference ? (
                            <span className="block text-xs font-normal text-muted-foreground">
                              {record.reference}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>{reasonLabel(record.reason)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(record.last_working_day)}
                          <span className="block text-xs text-muted-foreground">
                            terminates {formatDate(record.termination_date)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={status.variant}
                            className={status.className}
                          >
                            {status.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <ClearanceProgress
                            cleared={settled}
                            total={caseItems.length}
                            mandatoryOpen={mandatoryOpen}
                          />
                        </TableCell>
                        <TableCell>
                          {settlementStatus ? (
                            <Badge
                              variant={settlementStatus.variant}
                              className={settlementStatus.className}
                            >
                              {settlementStatus.label}
                            </Badge>
                          ) : (
                            <span className="text-sm text-muted-foreground">
                              Not calculated
                            </span>
                          )}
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
