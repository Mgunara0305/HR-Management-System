import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getDisciplineSupabase } from "@/domains/discipline/schema";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import {
  appealStatusStyle,
  capitalise,
  caseStatusStyle,
  findingStyle,
  formatDate,
  formatDateTime,
  hearingStatusStyle,
  humanise,
  plural,
  remainingLabel,
  sanctionStatusStyle,
  severityStyle,
} from "@/domains/discipline/format";
import {
  AddAllegationDialog,
  AddEvidenceDialog,
  AssignRolesDialog,
  CompleteInvestigationDialog,
  DecideAppealDialog,
  ImposeSanctionDialog,
  LodgeAppealDialog,
  RecordFindingDialog,
  RecordHearingOutcomeDialog,
  RecordNotifiedDialog,
  RecordNoticeDialog,
  RecordResponseDialog,
  ScheduleHearingDialog,
  SetCaseStageDialog,
  StartInvestigationDialog,
  type HearingOption,
  type PersonOption,
  type PolicyVersionOption,
  type SanctionOption,
  type SanctionTypeOption,
} from "./case-actions";

export const metadata: Metadata = { title: "Disciplinary case" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Appeal statuses that have not yet been decided. */
const OPEN_APPEAL_STATUSES = ["lodged", "scheduled", "heard"];

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  );
}

export default async function DisciplinaryCasePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // No permission gate beyond an active session: the case row itself is the
  // boundary. Row-level security admits the employee concerned, the
  // investigator, the chair, the HR adviser and discipline permission holders.
  // A line manager is deliberately not among them — they may be a party.
  const ctx = await getAccessContext();
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getDisciplineSupabase();
  const { data: record } = await supabase
    .from("disciplinary_cases")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!record) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.DISCIPLINE_MANAGE);
  const canInvestigate = ctx.permissions.has(PERMISSIONS.DISCIPLINE_INVESTIGATE);
  const canDecide = ctx.permissions.has(PERMISSIONS.DISCIPLINE_DECIDE);
  // Hearing an appeal is a permission of its own so it can sit above the
  // office that imposed the sanction — company HR runs the case, group HR
  // decides the appeal against it.
  const canHearAppeal = ctx.permissions.has(PERMISSIONS.DISCIPLINE_APPEAL);
  const canWriteRecords = canManage || canInvestigate || canDecide;
  const canWriteCase = canManage || canInvestigate;
  const canImposeSanction = canManage || canDecide;

  const [
    { data: myEmployeeId },
    { data: allegations },
    { data: investigations },
    { data: hearings },
    { data: sanctions },
    { data: appeals },
    { data: liveSanctions, error: liveSanctionsError },
  ] = await Promise.all([
    supabase.rpc("current_employee_id"),
    supabase
      .from("disciplinary_allegations")
      .select("*")
      .eq("case_id", record.id)
      .order("sort_order"),
    supabase
      .from("disciplinary_investigations")
      .select("*")
      .eq("case_id", record.id)
      .order("started_on"),
    supabase
      .from("disciplinary_hearings")
      .select("*")
      .eq("case_id", record.id)
      .order("hearing_number"),
    supabase
      .from("disciplinary_sanctions")
      .select("*")
      .eq("case_id", record.id)
      .order("issued_on", { ascending: false }),
    supabase
      .from("disciplinary_appeals")
      .select("*")
      .eq("case_id", record.id)
      .order("lodged_on", { ascending: false }),
    supabase.rpc("live_sanctions", { p_employee: record.employee_id }),
  ]);

  const allegationRows = allegations ?? [];
  const investigationRows = investigations ?? [];
  const hearingRows = hearings ?? [];
  const sanctionRows = sanctions ?? [];
  const appealRows = appeals ?? [];
  const liveSanctionRows = liveSanctions ?? [];

  const investigationIds = investigationRows.map((row) => row.id);
  const sanctionTypeIds = [
    ...new Set(sanctionRows.map((row) => row.sanction_type_id)),
  ];
  const citedVersionIds = [
    ...new Set(
      allegationRows
        .map((row) => row.policy_version_id)
        .filter((value): value is string => value !== null),
    ),
  ];

  const [
    { data: evidence },
    { data: usedSanctionTypes },
    { data: availableSanctionTypes },
    { data: citedVersions },
    { data: publishedVersions },
    { data: employees },
  ] = await Promise.all([
    investigationIds.length
      ? supabase
          .from("investigation_evidence")
          .select("*")
          .in("investigation_id", investigationIds)
          .order("collected_on")
      : Promise.resolve({ data: [] }),
    sanctionTypeIds.length
      ? supabase
          .from("sanction_types")
          .select("*")
          .in("id", sanctionTypeIds)
      : Promise.resolve({ data: [] }),
    canImposeSanction
      ? supabase
          .from("sanction_types")
          .select("*")
          .or(`company_id.eq.${record.company_id},company_id.is.null`)
          .eq("is_archived", false)
          .order("severity_rank")
      : Promise.resolve({ data: [] }),
    citedVersionIds.length
      ? supabase
          .from("policy_versions")
          .select("id, policy_id, version_number")
          .in("id", citedVersionIds)
      : Promise.resolve({ data: [] }),
    canWriteRecords
      ? supabase
          .from("policy_versions")
          .select("id, policy_id, version_number, status")
          .eq("status", "published")
          .order("version_number", { ascending: false })
      : Promise.resolve({ data: [] }),
    canWriteRecords
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name, employee_number")
          .eq("company_id", record.company_id)
          .eq("record_status", "active")
          .order("surname")
          .limit(500)
      : Promise.resolve({ data: [] }),
  ]);

  const evidenceRows = evidence ?? [];
  const versionRows = [...(citedVersions ?? []), ...(publishedVersions ?? [])];
  const versionPolicyIds = [
    ...new Set(versionRows.map((version) => version.policy_id)),
  ];

  // Names of everyone shown on the page, and the policies cited by allegations.
  const personIds = [
    ...new Set(
      [
        record.employee_id,
        record.investigator_employee_id,
        record.chair_employee_id,
        record.hr_adviser_employee_id,
        ...investigationRows.map((row) => row.investigator_employee_id),
        ...hearingRows.flatMap((row) => [
          row.chair_employee_id,
          row.hr_present_employee_id,
        ]),
        ...sanctionRows.map((row) => row.decided_by_employee_id),
        ...appealRows.map((row) => row.chair_employee_id),
        ...evidenceRows.map((row) => row.witness_employee_id),
      ].filter((value): value is string => value !== null && value !== undefined),
    ),
  ];

  const [{ data: people }, { data: policies }] = await Promise.all([
    personIds.length
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name, employee_number")
          .in("id", personIds)
      : Promise.resolve({ data: [] }),
    versionPolicyIds.length
      ? supabase
          .from("policies")
          .select("id, code, title")
          .in("id", versionPolicyIds)
      : Promise.resolve({ data: [] }),
  ]);

  const personById = new Map((people ?? []).map((person) => [person.id, person]));
  const nameOf = (personId: string | null | undefined): string => {
    if (!personId) return "—";
    const person = personById.get(personId);
    return person ? employeeDisplayName(person) : "Not visible to you";
  };

  const policyById = new Map(
    (policies ?? []).map((policy) => [policy.id, policy]),
  );
  const versionById = new Map(
    versionRows.map((version) => [version.id, version]),
  );
  const versionLabel = (versionId: string | null): string | null => {
    if (!versionId) return null;
    const version = versionById.get(versionId);
    if (!version) return "A policy version";
    const policy = policyById.get(version.policy_id);
    return `${policy ? `${policy.code} — ${policy.title}` : "Policy"} (version ${version.version_number})`;
  };

  const sanctionTypeById = new Map(
    (usedSanctionTypes ?? []).map((type) => [type.id, type]),
  );

  const isSubject = myEmployeeId === record.employee_id;
  const employeeName = nameOf(record.employee_id);
  const status = caseStatusStyle(record.status);
  const severity = severityStyle(record.severity);
  const unnotified = allegationRows.filter((row) => row.notified_at === null);
  const heldHearings = hearingRows.filter((row) => row.status === "held");
  const openInvestigation =
    investigationRows.find((row) => row.completed_on === null) ?? null;
  const activeSanctions = sanctionRows.filter((row) => row.status === "active");

  const personOptions: PersonOption[] = (employees ?? []).map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
  }));
  const policyVersionOptions: PolicyVersionOption[] = (publishedVersions ?? [])
    .map((version) => {
      const policy = policyById.get(version.policy_id);
      return {
        id: version.id,
        label: `${policy ? `${policy.code} — ${policy.title}` : "Policy"} (version ${version.version_number})`,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  const sanctionTypeOptions: SanctionTypeOption[] = (
    availableSanctionTypes ?? []
  ).map((type) => ({
    id: type.id,
    name: type.name,
    requiresHearing: type.requires_hearing,
    endsEmployment: type.ends_employment,
    defaultValidityMonths: type.default_validity_months,
  }));
  const heldHearingOptions: HearingOption[] = heldHearings.map((hearing) => ({
    id: hearing.id,
    label: `Hearing ${hearing.hearing_number} — ${formatDateTime(hearing.scheduled_for)}`,
  }));
  const sanctionOptions: SanctionOption[] = sanctionRows.map((sanction) => ({
    id: sanction.id,
    label: `${sanctionTypeById.get(sanction.sanction_type_id)?.name ?? "Sanction"} issued ${formatDate(sanction.issued_on)}`,
  }));

  return (
    <div>
      <PageHeader
        title={record.reference ?? "Disciplinary case"}
        description={`${employeeName} · ${capitalise(humanise(record.category))} · reported ${formatDate(
          record.reported_on,
        )}${record.incident_date ? ` · incident ${formatDate(record.incident_date)}` : ""}`}
      >
        <Button asChild variant="ghost">
          <Link href="/relations/discipline">← All cases</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant={severity.variant} className={severity.className}>
          {severity.label}
        </Badge>
        <Badge variant="outline">{capitalise(humanise(record.category))}</Badge>
      </div>

      {canWriteRecords ? (
        <div className="mb-6 flex flex-wrap gap-2">
          {canWriteCase ? (
            <AssignRolesDialog
              caseId={record.id}
              people={personOptions}
              investigatorId={record.investigator_employee_id}
              chairId={record.chair_employee_id}
              hrAdviserId={record.hr_adviser_employee_id}
            />
          ) : null}
          <AddAllegationDialog
            caseId={record.id}
            policyVersions={policyVersionOptions}
          />
          {openInvestigation === null ? (
            <StartInvestigationDialog
              caseId={record.id}
              people={personOptions}
              defaultInvestigatorId={record.investigator_employee_id}
            />
          ) : null}
          <ScheduleHearingDialog
            caseId={record.id}
            people={personOptions}
            defaultChairId={record.chair_employee_id}
            unnotifiedAllegations={unnotified.length}
          />
          {canImposeSanction ? (
            <ImposeSanctionDialog
              caseId={record.id}
              sanctionTypes={sanctionTypeOptions}
              hearings={heldHearingOptions}
              people={personOptions}
              defaultDecidedById={record.chair_employee_id}
              heldHearings={heldHearings.length}
            />
          ) : null}
          {sanctionRows.length > 0 ? (
            <LodgeAppealDialog
              caseId={record.id}
              sanctions={sanctionOptions}
              people={personOptions}
            />
          ) : null}
          {canManage ? (
            <SetCaseStageDialog caseId={record.id} status={record.status} />
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* The case itself */}
        <Card>
          <CardHeader>
            <CardTitle>The case</CardTitle>
            <CardDescription>
              What was reported, and who is running it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              <p className="text-sm whitespace-pre-line">{record.summary}</p>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Fact label="Employee" value={employeeName} />
                <Fact
                  label="Investigator"
                  value={nameOf(record.investigator_employee_id)}
                />
                <Fact label="Chair" value={nameOf(record.chair_employee_id)} />
                <Fact
                  label="HR adviser"
                  value={nameOf(record.hr_adviser_employee_id)}
                />
              </dl>
              {record.suspension_start ? (
                <p className="rounded-md border px-3 py-2 text-sm">
                  Suspended from {formatDate(record.suspension_start)}
                  {record.suspension_end
                    ? ` to ${formatDate(record.suspension_end)}`
                    : ""}
                  {record.suspension_is_paid === null
                    ? ""
                    : record.suspension_is_paid
                      ? " on full pay"
                      : " without pay"}
                  .
                </p>
              ) : null}
              {record.outcome_summary ? (
                <div className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground">Outcome</p>
                  <p className="mt-1 text-sm whitespace-pre-line">
                    {record.outcome_summary}
                  </p>
                </div>
              ) : null}
              {record.withdrawn_reason ? (
                <div className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground">Withdrawn</p>
                  <p className="mt-1 text-sm whitespace-pre-line">
                    {record.withdrawn_reason}
                  </p>
                </div>
              ) : null}
              {record.closed_at ? (
                <p className="text-xs text-muted-foreground">
                  Closed {formatDateTime(record.closed_at)}.
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Allegations */}
        <Card>
          <CardHeader>
            <CardTitle>Allegations</CardTitle>
            <CardDescription>
              What is alleged, whether it has been put to{" "}
              {isSubject ? "you" : "the employee"}, and what{" "}
              {isSubject ? "you" : "they"} said in answer.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {allegationRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No allegation has been recorded on this case yet.
              </p>
            ) : (
              <div className="grid gap-3">
                {unnotified.length > 0 && canWriteRecords ? (
                  <p
                    role="alert"
                    className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
                  >
                    {plural(unnotified.length, "allegation")} have not been put
                    to the employee. No hearing on this case can be marked held
                    until they have been — the database refuses it.
                  </p>
                ) : null}

                <ul className="divide-y rounded-lg border">
                  {allegationRows.map((allegation) => {
                    const finding = findingStyle(allegation.finding);
                    const policyLabel = versionLabel(allegation.policy_version_id);
                    return (
                      <li key={allegation.id} className="grid gap-2 px-3 py-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium whitespace-pre-line">
                              {allegation.allegation}
                            </p>
                            {allegation.detail ? (
                              <p className="mt-1 text-sm text-muted-foreground whitespace-pre-line">
                                {allegation.detail}
                              </p>
                            ) : null}
                            {policyLabel ? (
                              <p className="mt-1 text-xs text-muted-foreground">
                                Brought under {policyLabel}
                                {allegation.policy_clause
                                  ? `, clause ${allegation.policy_clause}`
                                  : ""}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {allegation.finding ? (
                              <Badge
                                variant={finding.variant}
                                className={finding.className}
                              >
                                {finding.label}
                              </Badge>
                            ) : (
                              <Badge variant="outline">No finding yet</Badge>
                            )}
                            {canWriteRecords ? (
                              <>
                                <RecordNotifiedDialog
                                  allegationId={allegation.id}
                                  alreadyNotified={allegation.notified_at !== null}
                                />
                                <RecordResponseDialog
                                  allegationId={allegation.id}
                                  existingResponse={allegation.employee_response}
                                />
                                {allegation.finding === null ? (
                                  <RecordFindingDialog
                                    allegationId={allegation.id}
                                    notified={allegation.notified_at !== null}
                                  />
                                ) : null}
                              </>
                            ) : null}
                          </div>
                        </div>

                        <p className="text-sm">
                          {allegation.notified_at ? (
                            <span className="text-muted-foreground">
                              Put to {isSubject ? "you" : "the employee"} on{" "}
                              {formatDateTime(allegation.notified_at)}
                              {allegation.notified_method
                                ? ` by ${humanise(allegation.notified_method)}`
                                : ""}
                              .
                            </span>
                          ) : (
                            <span className="font-medium text-destructive">
                              Not yet put to {isSubject ? "you" : "the employee"}.
                            </span>
                          )}
                        </p>

                        {allegation.employee_response ? (
                          <div className="rounded-md border p-3">
                            <p className="text-xs text-muted-foreground">
                              {isSubject ? "What you said" : "The employee's answer"}
                              {allegation.responded_at
                                ? ` · ${formatDateTime(allegation.responded_at)}`
                                : ""}
                            </p>
                            <p className="mt-1 text-sm whitespace-pre-line">
                              {allegation.employee_response}
                            </p>
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            No answer has been recorded.
                          </p>
                        )}

                        {allegation.finding_reason ? (
                          <div className="rounded-md border p-3">
                            <p className="text-xs text-muted-foreground">
                              Reasoning for the finding
                            </p>
                            <p className="mt-1 text-sm whitespace-pre-line">
                              {allegation.finding_reason}
                            </p>
                          </div>
                        ) : null}

                        {allegation.finding ? (
                          <p className="text-xs text-muted-foreground">
                            This allegation has been determined. Its wording and
                            the answer given to it are fixed and cannot be
                            changed.
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Investigation */}
        <Card>
          <CardHeader>
            <CardTitle>Investigation</CardTitle>
            <CardDescription>
              {isSubject
                ? "What was looked into, and the evidence gathered."
                : "What was looked into, the evidence gathered, and which items are withheld from the employee."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {investigationRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No investigation has been opened on this case.
              </p>
            ) : (
              <div className="grid gap-6">
                {investigationRows.map((investigation) => {
                  const items = evidenceRows.filter(
                    (row) => row.investigation_id === investigation.id,
                  );
                  return (
                    <section key={investigation.id} className="grid gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={investigation.completed_on ? "secondary" : "outline"}
                          >
                            {investigation.completed_on ? "Complete" : "Under way"}
                          </Badge>
                          <span className="text-sm text-muted-foreground">
                            Started {formatDate(investigation.started_on)}
                            {investigation.completed_on
                              ? ` · completed ${formatDate(investigation.completed_on)}`
                              : ""}{" "}
                            · investigator{" "}
                            {nameOf(investigation.investigator_employee_id)}
                          </span>
                        </div>
                        {canWriteRecords ? (
                          <div className="flex flex-wrap gap-2">
                            {investigation.completed_on === null ? (
                              <CompleteInvestigationDialog
                                investigationId={investigation.id}
                              />
                            ) : null}
                            {canManage || canInvestigate ? (
                              <AddEvidenceDialog
                                investigationId={investigation.id}
                                people={personOptions}
                              />
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {investigation.terms_of_reference ? (
                        <div className="rounded-md border p-3">
                          <p className="text-xs text-muted-foreground">
                            Terms of reference
                          </p>
                          <p className="mt-1 text-sm whitespace-pre-line">
                            {investigation.terms_of_reference}
                          </p>
                        </div>
                      ) : null}

                      {investigation.findings ? (
                        <div className="rounded-md border p-3">
                          <p className="text-xs text-muted-foreground">
                            Findings
                            {investigation.recommendation
                              ? ` · recommendation: ${humanise(investigation.recommendation)}`
                              : ""}
                          </p>
                          <p className="mt-1 text-sm whitespace-pre-line">
                            {investigation.findings}
                          </p>
                        </div>
                      ) : null}

                      <div>
                        <h3 className="mb-2 text-sm font-medium">Evidence</h3>
                        {items.length === 0 ? (
                          <p className="text-sm text-muted-foreground">
                            No evidence has been recorded against this
                            investigation.
                          </p>
                        ) : (
                          <ul className="divide-y rounded-lg border">
                            {items.map((item) => (
                              <li key={item.id} className="px-3 py-2">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <p className="text-sm font-medium">
                                    {item.title}
                                  </p>
                                  <div className="flex shrink-0 flex-wrap gap-2">
                                    <Badge variant="outline">
                                      {capitalise(humanise(item.evidence_type))}
                                    </Badge>
                                    {/* The employee never sees a withheld item
                                        at all, so the marker is shown only to
                                        the people running the case. */}
                                    {!isSubject && item.is_confidential ? (
                                      <Badge variant="secondary">
                                        Withheld from the employee
                                      </Badge>
                                    ) : null}
                                  </div>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  Collected {formatDate(item.collected_on)}
                                  {item.witness_employee_id
                                    ? ` · witness ${nameOf(item.witness_employee_id)}`
                                    : item.witness_name
                                      ? ` · witness ${item.witness_name}`
                                      : ""}
                                </p>
                                {item.detail ? (
                                  <p className="mt-1 text-sm whitespace-pre-line">
                                    {item.detail}
                                  </p>
                                ) : null}
                                {!isSubject &&
                                item.is_confidential &&
                                item.confidentiality_reason ? (
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Withheld because: {item.confidentiality_reason}
                                  </p>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Hearings */}
        <Card>
          <CardHeader>
            <CardTitle>Hearings</CardTitle>
            <CardDescription>
              A hearing cannot be recorded as held until every allegation has
              been put to the employee and notice of the hearing has been
              recorded. Once held, its minutes cannot be rewritten.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {hearingRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No hearing has been scheduled.
              </p>
            ) : (
              <ul className="grid gap-4">
                {hearingRows.map((hearing) => {
                  const hearingStatus = hearingStatusStyle(hearing.status);
                  return (
                    <li key={hearing.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            Hearing {hearing.hearing_number} ·{" "}
                            {formatDateTime(hearing.scheduled_for)}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {hearing.location ?? "No location recorded"} · chair{" "}
                            {nameOf(hearing.chair_employee_id)}
                            {hearing.hr_present_employee_id
                              ? ` · HR ${nameOf(hearing.hr_present_employee_id)}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Badge
                            variant={hearingStatus.variant}
                            className={hearingStatus.className}
                          >
                            {hearingStatus.label}
                          </Badge>
                          {canWriteRecords && hearing.status !== "held" ? (
                            <>
                              <RecordNoticeDialog
                                hearingId={hearing.id}
                                alreadyNotified={
                                  hearing.employee_notified_at !== null
                                }
                                companionOffered={hearing.companion_offered}
                                companionName={hearing.companion_name}
                              />
                              <RecordHearingOutcomeDialog
                                hearingId={hearing.id}
                                hearingNumber={hearing.hearing_number}
                                hasNotice={hearing.employee_notified_at !== null}
                                unnotifiedAllegations={unnotified.length}
                              />
                            </>
                          ) : null}
                        </div>
                      </div>

                      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                        <div>
                          <dt className="text-muted-foreground">Notice given</dt>
                          <dd>
                            {hearing.employee_notified_at
                              ? formatDateTime(hearing.employee_notified_at)
                              : "Not recorded"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            Right to be accompanied
                          </dt>
                          <dd>
                            {hearing.companion_offered ? "Offered" : "Not offered"}
                            {hearing.companion_name
                              ? ` · ${hearing.companion_name}`
                              : ""}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Attendance</dt>
                          <dd>
                            {hearing.employee_attended === null
                              ? "Not recorded"
                              : hearing.employee_attended
                                ? "Attended"
                                : "Did not attend"}
                          </dd>
                        </div>
                      </dl>

                      {hearing.non_attendance_reason ? (
                        <p className="mt-2 text-sm text-muted-foreground">
                          Reason given for not attending:{" "}
                          {hearing.non_attendance_reason}
                        </p>
                      ) : null}

                      {hearing.proceeded_in_absence ? (
                        <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                          <p className="font-medium">
                            This hearing went ahead in the employee&rsquo;s
                            absence.
                          </p>
                          {hearing.absence_justification ? (
                            <p className="mt-1 whitespace-pre-line">
                              {hearing.absence_justification}
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      {hearing.adjourned_reason ? (
                        <p className="mt-2 text-sm">
                          <span className="text-muted-foreground">
                            Adjourned:{" "}
                          </span>
                          {hearing.adjourned_reason}
                        </p>
                      ) : null}

                      {hearing.minutes ? (
                        <details className="mt-2 rounded-md border">
                          <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
                            Minutes
                          </summary>
                          <p className="border-t px-3 py-3 text-sm whitespace-pre-line">
                            {hearing.minutes}
                          </p>
                        </details>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Sanctions on this case */}
        <Card>
          <CardHeader>
            <CardTitle>Sanctions</CardTitle>
            <CardDescription>
              What was decided on this case. A sanction whose type requires a
              hearing cannot be imposed without one, and the person who
              investigated cannot be recorded as having decided it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sanctionRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No sanction has been imposed on this case.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {sanctionRows.map((sanction) => {
                  const sanctionStatus = sanctionStatusStyle(sanction.status);
                  const type = sanctionTypeById.get(sanction.sanction_type_id);
                  return (
                    <li key={sanction.id} className="px-3 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            {type?.name ?? "Sanction"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Issued {formatDate(sanction.issued_on)} · in effect
                            from {formatDate(sanction.effective_from)} ·{" "}
                            {sanction.expires_on
                              ? `expires ${formatDate(sanction.expires_on)}`
                              : "no expiry date"}{" "}
                            · decided by{" "}
                            {nameOf(sanction.decided_by_employee_id)}
                          </p>
                        </div>
                        <Badge
                          variant={sanctionStatus.variant}
                          className={sanctionStatus.className}
                        >
                          {sanctionStatus.label}
                        </Badge>
                      </div>
                      <p className="mt-2 text-sm whitespace-pre-line">
                        {sanction.reason}
                      </p>
                      {sanction.revoked_reason ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {sanction.revoked_reason}
                          {sanction.revoked_at
                            ? ` · ${formatDateTime(sanction.revoked_at)}`
                            : ""}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Appeals */}
        <Card>
          <CardHeader>
            <CardTitle>Appeals</CardTitle>
            <CardDescription>
              An appeal cannot be heard by the person whose decision is being
              appealed, and deciding one takes a permission held above the
              office that imposed the sanction. Upholding an appeal sets the
              sanction aside; the record of it stays, marked as superseded.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {appealRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No appeal has been lodged on this case.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {appealRows.map((appeal) => {
                  const appealStatus = appealStatusStyle(appeal.status);
                  const sanction = appeal.sanction_id
                    ? sanctionRows.find((row) => row.id === appeal.sanction_id)
                    : undefined;
                  const sanctionLabel = sanction
                    ? (sanctionTypeById.get(sanction.sanction_type_id)?.name ??
                      "the sanction")
                    : null;
                  return (
                    <li key={appeal.id} className="px-3 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            Lodged {formatDate(appeal.lodged_on)}
                            {sanctionLabel ? ` against ${sanctionLabel}` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Chair {nameOf(appeal.chair_employee_id)}
                            {appeal.hearing_date
                              ? ` · heard ${formatDateTime(appeal.hearing_date)}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Badge
                            variant={appealStatus.variant}
                            className={appealStatus.className}
                          >
                            {appealStatus.label}
                          </Badge>
                          {canHearAppeal &&
                          OPEN_APPEAL_STATUSES.includes(appeal.status) ? (
                            <DecideAppealDialog
                              appealId={appeal.id}
                              sanctionLabel={sanctionLabel}
                            />
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-2 text-sm whitespace-pre-line">
                        {appeal.grounds}
                      </p>
                      {appeal.outcome_reason ? (
                        <div className="mt-2 rounded-md border p-3">
                          <p className="text-xs text-muted-foreground">
                            Decision
                            {appeal.decided_at
                              ? ` · ${formatDateTime(appeal.decided_at)}`
                              : ""}
                          </p>
                          <p className="mt-1 text-sm whitespace-pre-line">
                            {appeal.outcome_reason}
                          </p>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Live sanction history */}
        <Card>
          <CardHeader>
            <CardTitle>
              {isSubject ? "My live sanctions" : "Live sanctions for this employee"}
            </CardTitle>
            <CardDescription>
              Sanctions still in force today, across every case. Expired
              warnings are excluded from this list and do not count towards
              escalation — a warning that has run its course is spent.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {liveSanctionsError ? (
              <p className="text-sm text-destructive">
                The live sanction history could not be loaded:{" "}
                {liveSanctionsError.message}
              </p>
            ) : liveSanctionRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No sanction is in force
                {isSubject ? " against you" : " against this employee"} today.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Sanction</TableHead>
                      <TableHead className="w-24 text-right">Severity</TableHead>
                      <TableHead>Issued</TableHead>
                      <TableHead>Expires</TableHead>
                      <TableHead>Remaining</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {liveSanctionRows.map((row) => (
                      <TableRow key={row.sanction_id}>
                        <TableCell className="font-medium">
                          {row.sanction_name}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.severity_rank}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(row.issued_on)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {row.expires_on ? formatDate(row.expires_on) : "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {remainingLabel(row.days_remaining)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {activeSanctions.length > 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">
                {plural(activeSanctions.length, "sanction")} from this case
                {activeSanctions.length === 1 ? " is" : " are"} recorded as in
                force; whether {activeSanctions.length === 1 ? "it" : "they"}{" "}
                still count today is decided by the expiry date, not by this
                page.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
