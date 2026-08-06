import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { StatusBadge } from "@/components/ui/status-badge";
import { Callout } from "@/components/ui/callout";
import { DataTable } from "@/components/data/data-table";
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
            mandatoryOpen > 0
              ? "bg-[var(--status-warn)]"
              : "bg-[var(--status-good)]"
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

  // The clearance counts, the settlement and both badge styles resolved once
  // per case. The old markup did this inside the row body, which a column list
  // has no equivalent of — done per cell they would run six times a row, and
  // two of them filter the whole item set.
  const itemsByCase = new Map<string, typeof itemRows>();
  for (const item of itemRows) {
    const list = itemsByCase.get(item.offboarding_id);
    if (list) list.push(item);
    else itemsByCase.set(item.offboarding_id, [item]);
  }
  const settlementByCase = new Map(
    settlementRows.map((row) => [row.offboarding_id, row]),
  );

  const offboardingRows = caseRows.map((record) => {
    const caseItems = itemsByCase.get(record.id) ?? [];
    const settlement = settlementByCase.get(record.id);
    return {
      record,
      status: caseStatusStyle(record.status),
      name: nameOf(record.employee_id),
      cleared: caseItems.filter((item) => !isOpenItem(item.status)).length,
      total: caseItems.length,
      mandatoryOpen: caseItems.filter(
        (item) => item.is_mandatory && isOpenItem(item.status),
      ).length,
      settlementStatus: settlement
        ? settlementStatusStyle(settlement.status)
        : null,
    };
  });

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


      {/* The Card this replaced had a description that recomputed the same
          summary. The outstanding-clearance half of it is a thing somebody has
          to act on, so it reads as one rather than as prose in a header. */}
      {totalMandatoryOpen > 0 ? (
        <Callout className="mb-4">
          {plural(liveCases.length, "case")} still open, with{" "}
          {plural(totalMandatoryOpen, "mandatory clearance item")} outstanding
          across them. Final pay cannot be approved on a case while any of its
          own remain open.
        </Callout>
      ) : caseRows.length > 0 ? (
        <p className="mb-4 text-sm text-muted-foreground">
          {plural(liveCases.length, "case")} still open. Nothing mandatory is
          outstanding across them.
        </p>
      ) : null}

      <DataTable
        columns={[
          {
            key: "employee",
            header: "Employee",
            hideLabelInCard: true,
            cell: (r) => (
              <>
                <Link
                  href={`/offboarding/${r.record.id}`}
                  className="font-medium underline underline-offset-4"
                >
                  {r.name}
                </Link>
                {r.record.reference ? (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {r.record.reference}
                  </span>
                ) : null}
              </>
            ),
          },
          {
            key: "reason",
            header: "Reason",
            cell: (r) => reasonLabel(r.record.reason),
          },
          {
            key: "last_day",
            header: "Last working day",
            cell: (r) => (
              <span className="whitespace-nowrap">
                {formatDate(r.record.last_working_day)}
                <span className="block text-xs text-muted-foreground">
                  terminates {formatDate(r.record.termination_date)}
                </span>
              </span>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => <StatusBadge {...r.status} />,
          },
          {
            key: "clearance",
            header: "Clearance",
            cell: (r) => (
              <ClearanceProgress
                cleared={r.cleared}
                total={r.total}
                mandatoryOpen={r.mandatoryOpen}
              />
            ),
          },
          {
            key: "final_pay",
            header: "Final pay",
            cell: (r) =>
              r.settlementStatus ? (
                <StatusBadge {...r.settlementStatus} />
              ) : (
                <span className="text-sm text-muted-foreground">
                  Not calculated
                </span>
              ),
          },
        ]}
        rows={offboardingRows}
        rowKey={(r) => r.record.id}
        // One company's leavers, already ordered by the query and few enough
        // that this has never needed paging.
        params={{
          page: 1,
          pageSize: Math.max(offboardingRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/offboarding"
        total={offboardingRows.length}
        caption="Offboarding cases"
        emptyTitle="No offboarding cases"
        emptyDescription={
          canManage
            ? "Nobody is being offboarded in this company. Initiate a case when someone gives notice."
            : "There are no offboarding cases you can see in this company."
        }
      />
    </div>
  );
}
