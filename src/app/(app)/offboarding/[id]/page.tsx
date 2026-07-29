import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import type { Tables } from "@/lib/database/database.types";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/shell/page-header";
import {
  CLEARANCE_AREAS,
  PAYMENT_COMPONENTS,
  RECOVERY_COMPONENTS,
  areaLabel,
  caseStatusStyle,
  exitReasonLabel,
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantity,
  isOpenItem,
  itemStatusStyle,
  plural,
  reasonLabel,
  settlementStatusStyle,
  sourceStyle,
  yesNoUnknown,
} from "@/domains/offboarding/format";
import {
  AddClearanceItemDialog,
  ApproveSettlementDialog,
  ClearanceItemDialog,
  CompleteOffboardingDialog,
  ExitInterviewDialog,
  GenerateClearanceButton,
  type EmployeeOption,
} from "./case-actions";

export const metadata: Metadata = { title: "Offboarding case" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

type ClearanceItem = Tables<"clearance_items">;

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  );
}

function Stat({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div className="rounded-md border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={`mt-0.5 tabular-nums ${
          emphasis ? "text-lg font-semibold" : "text-base"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

/** One clearance item, with where it came from stated on its face. */
function ClearanceRow({
  item,
  canManage,
  clearedByName,
}: {
  item: ClearanceItem;
  canManage: boolean;
  clearedByName: string | null;
}) {
  const status = itemStatusStyle(item.status);
  const source = sourceStyle(item.source);
  const open = isOpenItem(item.status);

  return (
    <li
      className={`grid gap-2 px-3 py-3 ${
        open && item.is_mandatory ? "bg-destructive/5" : ""
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">{item.item}</p>
          {item.detail ? (
            <p className="mt-0.5 text-sm text-muted-foreground">{item.detail}</p>
          ) : null}
          <p className="mt-1 text-xs text-muted-foreground">
            <span
              className={source.evidence ? "font-medium text-foreground" : ""}
            >
              {source.label}
            </span>
            {source.note ? ` — ${source.note}` : ""}
          </p>
          {item.amount_outstanding !== null ? (
            <p className="mt-1 text-sm tabular-nums">
              {formatMoney(item.amount_outstanding, item.currency_code ?? "")}{" "}
              <span className="text-xs text-muted-foreground">outstanding</span>
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {item.is_mandatory ? (
            <Badge variant="outline">Mandatory</Badge>
          ) : (
            <Badge variant="secondary">Optional</Badge>
          )}
          <Badge variant={status.variant} className={status.className}>
            {status.label}
          </Badge>
          {canManage ? (
            open ? (
              <>
                <ClearanceItemDialog
                  itemId={item.id}
                  itemLabel={item.item}
                  mode="clear"
                />
                <ClearanceItemDialog
                  itemId={item.id}
                  itemLabel={item.item}
                  mode="waive"
                />
              </>
            ) : (
              <ClearanceItemDialog
                itemId={item.id}
                itemLabel={item.item}
                mode="reopen"
              />
            )
          ) : null}
        </div>
      </div>

      {item.cleared_at ? (
        <p className="text-xs text-muted-foreground">
          Cleared {formatDateTime(item.cleared_at)}
          {clearedByName ? ` by ${clearedByName}` : ""}
          {item.clearance_note ? ` — ${item.clearance_note}` : ""}
        </p>
      ) : null}
      {item.waiver_reason ? (
        <p className="text-xs text-muted-foreground">
          Waived because: {item.waiver_reason}
        </p>
      ) : null}
    </li>
  );
}

export default async function OffboardingCasePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // No permission gate beyond an active session: the case row is the boundary.
  // Row-level security admits the person leaving as well as the holders of the
  // offboarding permissions, and the leaver is entitled to see what is being
  // settled in their name.
  const ctx = await getAccessContext();
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: record } = await supabase
    .from("offboarding_cases")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!record) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.OFFBOARDING_MANAGE);
  const canApprove = ctx.permissions.has(PERMISSIONS.OFFBOARDING_APPROVE);

  const [{ data: items }, { data: settlement }, { data: interview }] =
    await Promise.all([
      supabase
        .from("clearance_items")
        .select("*")
        .eq("offboarding_id", record.id)
        .order("area")
        .order("item"),
      supabase
        .from("final_settlements")
        .select("*")
        .eq("offboarding_id", record.id)
        .maybeSingle(),
      supabase
        .from("exit_interviews")
        .select("*")
        .eq("offboarding_id", record.id)
        .maybeSingle(),
    ]);

  const itemRows = items ?? [];

  const personIds = [
    ...new Set(
      [
        record.employee_id,
        record.handover_to_employee_id,
        interview?.conducted_by_employee_id ?? null,
        ...itemRows.map((item) => item.owner_employee_id),
      ].filter((value): value is string => value !== null),
    ),
  ];
  const actorIds = [
    ...new Set(
      itemRows
        .map((item) => item.cleared_by)
        .filter((value): value is string => value !== null),
    ),
  ];

  const [{ data: people }, { data: actors }, { data: employees }] =
    await Promise.all([
      personIds.length
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name, employee_number")
            .in("id", personIds)
        : Promise.resolve({ data: [] }),
      actorIds.length
        ? supabase.from("profiles").select("id, full_name").in("id", actorIds)
        : Promise.resolve({ data: [] }),
      canManage
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name, employee_number")
            .eq("company_id", record.company_id)
            .eq("record_status", "active")
            .order("surname")
            .limit(500)
        : Promise.resolve({ data: [] }),
    ]);

  const personById = new Map((people ?? []).map((person) => [person.id, person]));
  const nameOf = (personId: string | null): string => {
    if (!personId) return "—";
    const person = personById.get(personId);
    return person ? employeeDisplayName(person) : "Not visible to you";
  };
  const actorNameById = new Map(
    (actors ?? []).map((actor) => [actor.id, actor.full_name]),
  );

  const employeeOptions: EmployeeOption[] = (employees ?? []).map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
  }));

  const employeeName = nameOf(record.employee_id);
  const status = caseStatusStyle(record.status);
  const openItems = itemRows.filter((item) => isOpenItem(item.status));
  const mandatoryOpen = openItems.filter((item) => item.is_mandatory);
  const settledCount = itemRows.length - openItems.length;
  const currency = settlement?.currency_code ?? "";
  const closed = record.status === "completed" || record.status === "cancelled";

  return (
    <div>
      <PageHeader
        title={record.reference ?? "Offboarding case"}
        description={`${employeeName} · ${reasonLabel(record.reason)} · last working day ${formatDate(
          record.last_working_day,
        )} · terminates ${formatDate(record.termination_date)}`}
      >
        <Button asChild variant="ghost">
          <Link href="/offboarding">← All cases</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant="outline">{reasonLabel(record.reason)}</Badge>
        {settlement ? (
          <Badge
            variant={settlementStatusStyle(settlement.status).variant}
            className={settlementStatusStyle(settlement.status).className}
          >
            Final pay: {settlementStatusStyle(settlement.status).label}
          </Badge>
        ) : (
          <Badge variant="outline">Final pay not calculated</Badge>
        )}
        <span className="text-sm text-muted-foreground">
          Opened {formatDateTime(record.initiated_at)}
        </span>
      </div>

      {!closed && (canManage || canApprove) ? (
        <div className="mb-6 flex flex-wrap gap-2">
          {canManage ? (
            <>
              <GenerateClearanceButton
                caseId={record.id}
                regenerate={itemRows.length > 0}
              />
              <AddClearanceItemDialog
                caseId={record.id}
                employees={employeeOptions}
              />
              <Button asChild variant="outline">
                <Link href={`/offboarding/${record.id}/settlement`}>
                  Settlement worksheet
                </Link>
              </Button>
              <ExitInterviewDialog
                caseId={record.id}
                employees={employeeOptions}
                existing={
                  interview
                    ? {
                        conducted_on: interview.conducted_on,
                        conducted_by_employee_id:
                          interview.conducted_by_employee_id,
                        declined: interview.declined,
                        primary_reason: interview.primary_reason,
                        would_recommend: interview.would_recommend,
                        would_return: interview.would_return,
                        what_worked: interview.what_worked,
                        what_did_not: interview.what_did_not,
                        management_feedback: interview.management_feedback,
                        suggestions: interview.suggestions,
                        names_individuals: interview.names_individuals,
                        share_with_manager: interview.share_with_manager,
                      }
                    : null
                }
              />
            </>
          ) : null}
          {canApprove ? (
            <CompleteOffboardingDialog
              caseId={record.id}
              employeeName={employeeName}
              reason={record.reason}
              mandatoryOpen={mandatoryOpen.length}
              settlementStatus={settlement?.status ?? null}
            />
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* What is still outstanding, before anything else */}
        <Card
          className={
            mandatoryOpen.length > 0 ? "border-destructive/40" : undefined
          }
        >
          <CardHeader>
            <CardTitle>Still outstanding</CardTitle>
            <CardDescription>
              {itemRows.length === 0
                ? "No clearance list has been generated for this case yet."
                : `${settledCount} of ${itemRows.length} items settled.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {itemRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Generating the list builds it from what the asset, loan, advance
                and leave records actually show is outstanding, so it is
                evidence rather than a typed checklist.
              </p>
            ) : mandatoryOpen.length === 0 ? (
              <p className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                Nothing mandatory is outstanding. Final pay can be approved and
                the case can be closed.
                {openItems.length > 0
                  ? ` ${plural(openItems.length, "optional item")} still open.`
                  : ""}
              </p>
            ) : (
              <div className="grid gap-3">
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    {plural(mandatoryOpen.length, "mandatory clearance item")}{" "}
                    still open. The database refuses to approve final pay, or to
                    close this case, until every one of them is cleared or
                    waived with a reason — and it names the count when it
                    refuses.
                  </span>
                </div>
                <ul className="divide-y rounded-lg border border-destructive/40">
                  {mandatoryOpen.map((item) => {
                    const source = sourceStyle(item.source);
                    return (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-start justify-between gap-3 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{item.item}</p>
                          <p className="text-xs text-muted-foreground">
                            {areaLabel(item.area)} · {source.label}
                            {item.owner_employee_id
                              ? ` · owner ${nameOf(item.owner_employee_id)}`
                              : ""}
                          </p>
                        </div>
                        {item.amount_outstanding !== null ? (
                          <span className="shrink-0 text-sm tabular-nums">
                            {formatMoney(
                              item.amount_outstanding,
                              item.currency_code ?? "",
                            )}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Clearance, grouped by the area that has to settle it */}
        <Card>
          <CardHeader>
            <CardTitle>Clearance</CardTitle>
            <CardDescription>
              Grouped by the area responsible. Each item says where it came
              from: an item drawn from the asset, loan or leave records is a
              statement about a real record, not a box somebody typed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {itemRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing to show until the clearance list is generated.
              </p>
            ) : (
              <div className="grid gap-4">
                {CLEARANCE_AREAS.map((area) => {
                  const areaItems = itemRows.filter(
                    (item) => item.area === area.value,
                  );
                  if (areaItems.length === 0) return null;
                  const areaOpen = areaItems.filter((item) =>
                    isOpenItem(item.status),
                  ).length;
                  return (
                    <section key={area.value} className="grid gap-2">
                      <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {area.label}
                        <span className="text-muted-foreground">
                          {areaOpen === 0
                            ? `all ${plural(areaItems.length, "item")} settled`
                            : `${areaOpen} of ${areaItems.length} still open`}
                        </span>
                      </h3>
                      <ul className="divide-y rounded-lg border">
                        {areaItems.map((item) => (
                          <ClearanceRow
                            key={item.id}
                            item={item}
                            canManage={canManage && !closed}
                            clearedByName={
                              item.cleared_by
                                ? (actorNameById.get(item.cleared_by) ??
                                  "another user")
                                : null
                            }
                          />
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Final settlement */}
        <Card>
          <CardHeader>
            <CardTitle>Final settlement</CardTitle>
            <CardDescription>
              Every component stated separately, because a single final-pay
              figure is impossible for the person receiving it to check. The
              gross, deductions and net are derived by the database from those
              components — they are never typed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!settlement ? (
              <div className="grid gap-3">
                <p className="text-sm text-muted-foreground">
                  No final settlement has been calculated for this case.
                </p>
                {canManage && !closed ? (
                  <div>
                    <Button asChild>
                      <Link href={`/offboarding/${record.id}/settlement`}>
                        Open the settlement worksheet
                      </Link>
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="grid gap-4">
                <dl className="grid gap-3 sm:grid-cols-3">
                  <Stat
                    label="Gross payable"
                    value={formatMoney(settlement.gross_payable, currency)}
                  />
                  <Stat
                    label="Total deductions"
                    value={formatMoney(settlement.total_deductions, currency)}
                  />
                  <Stat
                    label="Net payable"
                    value={formatMoney(settlement.net_payable, currency)}
                    emphasis
                  />
                </dl>

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="rounded-md border">
                    <p className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                      Payments
                    </p>
                    <ul className="divide-y">
                      {PAYMENT_COMPONENTS.map((component) => (
                        <li
                          key={component.field}
                          className="flex items-baseline justify-between gap-2 px-3 py-2 text-sm"
                        >
                          <span>
                            {component.label}
                            {component.field === "leave_payment" ? (
                              <span className="block text-xs text-muted-foreground">
                                {formatQuantity(settlement.leave_days_paid)} day(s)
                                paid
                              </span>
                            ) : null}
                            {"noteField" in component &&
                            settlement.other_payments_note ? (
                              <span className="block text-xs text-muted-foreground">
                                {settlement.other_payments_note}
                              </span>
                            ) : null}
                          </span>
                          <span className="tabular-nums">
                            {formatMoney(settlement[component.field], currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-md border">
                    <p className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                      Recoveries
                    </p>
                    <ul className="divide-y">
                      {RECOVERY_COMPONENTS.map((component) => (
                        <li
                          key={component.field}
                          className="flex items-baseline justify-between gap-2 px-3 py-2 text-sm"
                        >
                          <span>
                            {component.label}
                            {"noteField" in component &&
                            settlement.other_deductions_note ? (
                              <span className="block text-xs text-muted-foreground">
                                {settlement.other_deductions_note}
                              </span>
                            ) : null}
                          </span>
                          <span className="tabular-nums">
                            {formatMoney(settlement[component.field], currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {settlement.calculation_note ? (
                  <div className="rounded-md border p-3">
                    <p className="text-xs text-muted-foreground">
                      Calculation note
                    </p>
                    <p className="mt-1 text-sm whitespace-pre-line">
                      {settlement.calculation_note}
                    </p>
                  </div>
                ) : null}

                <p className="text-xs text-muted-foreground">
                  {settlement.calculated_at
                    ? `Calculated ${formatDateTime(settlement.calculated_at)}.`
                    : "Not yet calculated."}
                  {settlement.approved_at
                    ? ` Approved ${formatDateTime(settlement.approved_at)} — every component is now frozen.`
                    : ""}
                </p>

                <div className="flex flex-wrap gap-2">
                  {canManage &&
                  !closed &&
                  settlement.status !== "approved" &&
                  settlement.status !== "paid" ? (
                    <Button asChild variant="outline">
                      <Link href={`/offboarding/${record.id}/settlement`}>
                        Edit the worksheet
                      </Link>
                    </Button>
                  ) : (
                    <Button asChild variant="ghost">
                      <Link href={`/offboarding/${record.id}/settlement`}>
                        View the worksheet
                      </Link>
                    </Button>
                  )}
                  {canApprove && settlement.status === "calculated" ? (
                    <ApproveSettlementDialog
                      settlementId={settlement.id}
                      netLabel={formatMoney(settlement.net_payable, currency)}
                      mandatoryOpen={mandatoryOpen.length}
                    />
                  ) : null}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* The case itself */}
        <Card>
          <CardHeader>
            <CardTitle>The case</CardTitle>
            <CardDescription>
              What was agreed about notice, and who is picking the work up.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              {record.reason_detail ? (
                <p className="text-sm whitespace-pre-line">
                  {record.reason_detail}
                </p>
              ) : null}
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Fact label="Employee" value={employeeName} />
                <Fact label="Reason" value={reasonLabel(record.reason)} />
                <Fact
                  label="Notice given"
                  value={
                    record.notice_given_on
                      ? formatDate(record.notice_given_on)
                      : "Not recorded"
                  }
                />
                <Fact
                  label="Notice period"
                  value={
                    record.notice_period_days === null
                      ? "Not recorded"
                      : plural(record.notice_period_days, "day")
                  }
                />
                <Fact
                  label="Notice worked"
                  value={yesNoUnknown(record.notice_worked)}
                />
                <Fact
                  label="Payment in lieu"
                  value={record.payment_in_lieu ? "Yes" : "No"}
                />
                <Fact
                  label="Last working day"
                  value={formatDate(record.last_working_day)}
                />
                <Fact
                  label="Termination date"
                  value={formatDate(record.termination_date)}
                />
                <Fact
                  label="Handing over to"
                  value={nameOf(record.handover_to_employee_id)}
                />
                <Fact
                  label="Eligible for rehire"
                  value={yesNoUnknown(record.eligible_for_rehire)}
                />
              </dl>
              {record.handover_notes ? (
                <div className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground">Handover notes</p>
                  <p className="mt-1 text-sm whitespace-pre-line">
                    {record.handover_notes}
                  </p>
                </div>
              ) : null}
              {record.rehire_note ? (
                <div className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground">
                    Note on re-engagement
                  </p>
                  <p className="mt-1 text-sm whitespace-pre-line">
                    {record.rehire_note}
                  </p>
                </div>
              ) : null}
              {record.completed_at ? (
                <p className="text-sm text-muted-foreground">
                  Completed {formatDateTime(record.completed_at)}. The employee
                  record was archived, not deleted.
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Exit interview */}
        <Card>
          <CardHeader>
            <CardTitle>Exit interview</CardTitle>
            <CardDescription>
              Restricted. Readable by the person leaving, by offboarding
              managers, and by the line manager only where the record says it
              may be shared with them.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!interview ? (
              <p className="text-sm text-muted-foreground">
                No exit interview has been recorded on this case. It may not
                have been held, or it may be restricted from you.
              </p>
            ) : interview.declined ? (
              <div className="grid gap-2">
                <p className="text-sm">
                  An exit interview was offered and declined.
                </p>
                <p className="text-xs text-muted-foreground">
                  Recorded{" "}
                  {interview.conducted_on
                    ? formatDate(interview.conducted_on)
                    : formatDateTime(interview.created_at)}
                  {interview.conducted_by_employee_id
                    ? ` by ${nameOf(interview.conducted_by_employee_id)}`
                    : ""}
                  .
                </p>
              </div>
            ) : (
              <div className="grid gap-4">
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Fact
                    label="Conducted on"
                    value={
                      interview.conducted_on
                        ? formatDate(interview.conducted_on)
                        : "Not recorded"
                    }
                  />
                  <Fact
                    label="Conducted by"
                    value={nameOf(interview.conducted_by_employee_id)}
                  />
                  <Fact
                    label="Main reason for leaving"
                    value={exitReasonLabel(interview.primary_reason)}
                  />
                  <Fact
                    label="Would recommend us"
                    value={yesNoUnknown(interview.would_recommend)}
                  />
                </dl>

                {[
                  { label: "What worked well", value: interview.what_worked },
                  { label: "What did not", value: interview.what_did_not },
                  {
                    label: "Feedback on management",
                    value: interview.management_feedback,
                  },
                  { label: "Suggestions", value: interview.suggestions },
                ]
                  .filter((entry) => entry.value)
                  .map((entry) => (
                    <div key={entry.label} className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">
                        {entry.label}
                      </p>
                      <p className="mt-1 text-sm whitespace-pre-line">
                        {entry.value}
                      </p>
                    </div>
                  ))}

                <p className="text-xs text-muted-foreground">
                  {interview.share_with_manager
                    ? "Shared with the line manager: they can read every answer above, including the feedback on management."
                    : "Not shared with the line manager: they cannot read this record at all."}
                  {interview.names_individuals
                    ? " Marked as naming individuals, so reporting leaves it out of anything a named person could read."
                    : ""}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
