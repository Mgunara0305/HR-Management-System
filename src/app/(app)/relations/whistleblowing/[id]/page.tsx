import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EyeOff, Lock } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getWhistleblowingSupabase } from "@/domains/whistleblowing/database";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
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
  categoryLabel,
  channelLabel,
  formatDate,
  formatDateTime,
  plural,
  reportStatusStyle,
  todayIso,
} from "@/domains/whistleblowing/format";
import {
  AddMessageDialog,
  AssignInvestigatorDialog,
  RecordOutcomeDialog,
  RetaliationCheckDialog,
  TriageReportDialog,
  type InvestigatorOption,
} from "./report-actions";

export const metadata: Metadata = { title: "Whistleblowing report" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Everything except `access_code_hash`, which nothing in this app reads. */
const REPORT_COLUMNS =
  "id, company_id, reference, is_anonymous, reporter_employee_id, reporter_contact, category, summary, detail, concerns_employee_id, concerns_department_id, received_on, channel, status, triage_note, assigned_to_employee_id, outcome, outcome_summary, closed_at, closed_by, retaliation_check_due, retaliation_reported, retaliation_note, created_at, updated_at";

export default async function WhistleblowingReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requirePermission(PERMISSIONS.WHISTLEBLOWING_HANDLE);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getWhistleblowingSupabase();
  const { data: report } = await supabase
    .from("whistleblowing_reports")
    .select(REPORT_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (!report) notFound();

  const [{ data: messages }, { data: investigations }, { data: department }] =
    await Promise.all([
      supabase
        .from("whistleblowing_messages")
        .select("*")
        .eq("report_id", report.id)
        .order("created_at"),
      supabase
        .from("whistleblowing_investigations")
        .select("*")
        .eq("report_id", report.id)
        .order("created_at"),
      report.concerns_department_id
        ? supabase
            .from("departments")
            .select("id, name")
            .eq("id", report.concerns_department_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const messageRows = messages ?? [];
  const investigation = (investigations ?? [])[0] ?? null;

  const employeeIds = [
    ...new Set(
      [
        report.reporter_employee_id,
        report.assigned_to_employee_id,
        report.concerns_employee_id,
        investigation?.investigator_employee_id ?? null,
      ].filter((value): value is string => value !== null && value !== undefined),
    ),
  ];
  const authorIds = [
    ...new Set(
      messageRows
        .map((message) => message.author_user_id)
        .filter((value): value is string => value !== null),
    ),
  ];

  const [{ data: employees }, { data: authors }, { data: candidates }] =
    await Promise.all([
      employeeIds.length > 0
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name, employee_number")
            .in("id", employeeIds)
        : Promise.resolve({ data: [] }),
      authorIds.length > 0
        ? supabase.from("profiles").select("id, full_name").in("id", authorIds)
        : Promise.resolve({ data: [] }),
      report.company_id
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name, employee_number")
            .eq("company_id", report.company_id)
            .eq("record_status", "active")
            .order("surname")
            .limit(500)
        : Promise.resolve({ data: [] }),
    ]);

  const nameById = new Map(
    (employees ?? []).map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const authorNameById = new Map(
    (authors ?? []).map((author) => [author.id, author.full_name]),
  );
  const investigatorOptions: InvestigatorOption[] = (candidates ?? []).map(
    (employee) => ({
      id: employee.id,
      name: employeeDisplayName(employee),
      employeeNumber: employee.employee_number,
    }),
  );

  const status = reportStatusStyle(report.status);
  const reporterMessages = messageRows.filter(
    (message) => message.direction !== "internal",
  );
  const internalNotes = messageRows.filter(
    (message) => message.direction === "internal",
  );
  const checkDue =
    report.retaliation_check_due !== null &&
    report.retaliation_check_due <= todayIso();

  return (
    <div>
      <PageHeader
        title={report.reference}
        description={`${categoryLabel(report.category)} · received ${formatDate(
          report.received_on,
        )} · ${channelLabel(report.channel)}`}
      >
        <Button asChild variant="ghost">
          <Link href="/relations/whistleblowing">← All reports</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatusBadge
          status={report.status}
          label={status.label}
          tone={status.tone}
        />
        {report.is_anonymous ? (
          <Badge variant="secondary" className="gap-1">
            <EyeOff className="size-3" aria-hidden />
            Anonymous
          </Badge>
        ) : (
          <Badge variant="outline">Named</Badge>
        )}
        {report.retaliation_reported ? (
          <Badge variant="destructive">Retaliation reported</Badge>
        ) : null}
        <span className="text-sm text-muted-foreground">
          {plural(reporterMessages.length, "message")} with the reporter ·{" "}
          {plural(internalNotes.length, "internal note")}
        </span>
      </div>

      {report.is_anonymous ? (
        <div
          role="note"
          className="mb-6 flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-3 text-sm"
        >
          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="text-muted-foreground">
            <p className="font-medium text-foreground">
              There is no way to identify this reporter.
            </p>
            <p className="mt-1">
              The report carries no employee, no contact details and no author —
              not hidden, absent. Only a hash of the access code they were given
              is stored, and the database refuses to let an anonymous report be
              de-anonymised. A reply written here reaches them only if they come
              back with their reference and code; nothing can notify them, and
              nothing can be chased up with them.
            </p>
          </div>
        </div>
      ) : null}

      <div className="mb-6 flex flex-wrap gap-2">
        <TriageReportDialog
          reportId={report.id}
          currentStatus={report.status}
          currentTriageNote={report.triage_note}
          currentRetaliationDue={report.retaliation_check_due}
        />
        <AssignInvestigatorDialog
          reportId={report.id}
          employees={investigatorOptions}
          hasInvestigation={investigation !== null}
          currentInvestigatorId={investigation?.investigator_employee_id ?? null}
          currentIsExternal={investigation?.is_external ?? false}
          currentFirm={investigation?.external_firm ?? null}
          currentTerms={investigation?.terms_of_reference ?? null}
          currentStartedOn={investigation?.started_on ?? null}
        />
        <RecordOutcomeDialog
          reportId={report.id}
          hasInvestigation={investigation !== null}
          currentStatus={report.status}
          currentOutcome={report.outcome}
          currentOutcomeSummary={report.outcome_summary}
          currentFindings={investigation?.findings ?? null}
          currentRecommendation={investigation?.recommendation ?? null}
          currentCompletedOn={investigation?.completed_on ?? null}
        />
      </div>

      <div className="grid gap-6">
        {/* The report */}
        <Card>
          <CardHeader>
            <CardTitle>The concern</CardTitle>
            <CardDescription>As it was written by the reporter.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              <div>
                <p className="text-xs uppercase text-muted-foreground">Summary</p>
                <p className="mt-0.5 text-sm">{report.summary}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-muted-foreground">Detail</p>
                <p className="mt-0.5 text-sm whitespace-pre-line">
                  {report.detail ?? "Nothing further was written."}
                </p>
              </div>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Reporter</dt>
                  <dd className="mt-0.5 text-sm">
                    {report.is_anonymous
                      ? "Anonymous — not recorded"
                      : (report.reporter_employee_id
                          ? nameById.get(report.reporter_employee_id)
                          : null) ??
                        report.reporter_contact ??
                        "Named, but not visible to you"}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Concerns</dt>
                  <dd className="mt-0.5 text-sm">
                    {report.concerns_employee_id
                      ? (nameById.get(report.concerns_employee_id) ??
                        "A person not visible to you")
                      : (department?.name ?? "Not attributed to a person or team")}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Assigned to</dt>
                  <dd className="mt-0.5 text-sm">
                    {report.assigned_to_employee_id
                      ? (nameById.get(report.assigned_to_employee_id) ??
                        "Not visible to you")
                      : "Not assigned"}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Closed</dt>
                  <dd className="mt-0.5 text-sm">{formatDateTime(report.closed_at)}</dd>
                </div>
              </dl>
              {report.triage_note ? (
                <div className="rounded-md border p-3">
                  <p className="text-xs uppercase text-muted-foreground">
                    Triage decision
                  </p>
                  <p className="mt-0.5 text-sm whitespace-pre-line">
                    {report.triage_note}
                  </p>
                </div>
              ) : null}
              {report.outcome ? (
                <div className="rounded-md border p-3">
                  <p className="text-xs uppercase text-muted-foreground">Outcome</p>
                  <p className="mt-0.5 text-sm">{report.outcome}</p>
                  <p className="mt-2 text-xs uppercase text-muted-foreground">
                    Summary the reporter can be given
                  </p>
                  <p className="mt-0.5 text-sm whitespace-pre-line">
                    {report.outcome_summary ?? "Not written yet."}
                  </p>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Correspondence with the reporter */}
        <Card>
          <CardHeader>
            <CardTitle>Correspondence with the reporter</CardTitle>
            <CardDescription>
              {report.is_anonymous
                ? "The reporter reads these when they return with their reference and access code. Nothing here can be sent or notified."
                : "These messages are written for the reporter."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              <div className="flex flex-wrap gap-2">
                <AddMessageDialog
                  reportId={report.id}
                  direction="to_reporter"
                  isAnonymous={report.is_anonymous}
                />
              </div>
              {reporterMessages.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nothing has been written to the reporter yet.
                </p>
              ) : (
                <ol className="grid gap-3">
                  {reporterMessages.map((message) => {
                    const fromReporter = message.direction === "from_reporter";
                    return (
                      <li
                        key={message.id}
                        className={`rounded-lg border p-3 ${
                          fromReporter
                            ? "border-[var(--status-info)]/30 bg-[var(--status-info-surface)]"
                            : "bg-background"
                        }`}
                      >
                        <p className="text-xs font-medium">
                          {fromReporter ? "From the reporter" : "To the reporter"}
                          <span className="ml-2 font-normal text-muted-foreground">
                            {formatDateTime(message.created_at)}
                            {message.author_user_id
                              ? ` · ${
                                  authorNameById.get(message.author_user_id) ??
                                  "A handler"
                                }`
                              : ""}
                          </span>
                        </p>
                        <p className="mt-1 text-sm whitespace-pre-line">
                          {message.body}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Internal notes */}
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>Internal notes</CardTitle>
            <CardDescription>
              Kept apart from the correspondence above because the reporter can
              read that and never sees these. The database excludes internal
              notes from what an anonymous reporter is shown.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              <div className="flex flex-wrap gap-2">
                <AddMessageDialog
                  reportId={report.id}
                  direction="internal"
                  isAnonymous={report.is_anonymous}
                />
              </div>
              {internalNotes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No internal note has been added.
                </p>
              ) : (
                <ol className="grid gap-3">
                  {internalNotes.map((message) => (
                    <li
                      key={message.id}
                      className="rounded-lg border border-dashed bg-muted/40 p-3"
                    >
                      <p className="text-xs font-medium text-muted-foreground">
                        Internal — not visible to the reporter
                        <span className="ml-2 font-normal">
                          {formatDateTime(message.created_at)}
                          {message.author_user_id
                            ? ` · ${
                                authorNameById.get(message.author_user_id) ??
                                "A handler"
                              }`
                            : ""}
                        </span>
                      </p>
                      <p className="mt-1 text-sm whitespace-pre-line">
                        {message.body}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Investigation */}
        <Card>
          <CardHeader>
            <CardTitle>Investigation</CardTitle>
            <CardDescription>
              Who is looking into it, on what terms, and what they found.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {investigation === null ? (
              <p className="text-sm text-muted-foreground">
                No investigation has been opened.
              </p>
            ) : (
              <div className="grid gap-4">
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">Investigator</dt>
                    <dd className="mt-0.5 text-sm">
                      {investigation.is_external
                        ? (investigation.external_firm ?? "External firm")
                        : investigation.investigator_employee_id
                          ? (nameById.get(investigation.investigator_employee_id) ??
                            "Not visible to you")
                          : "Not recorded"}
                    </dd>
                  </div>
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">Type</dt>
                    <dd className="mt-0.5 text-sm">
                      {investigation.is_external ? "External" : "Internal"}
                    </dd>
                  </div>
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">Started</dt>
                    <dd className="mt-0.5 text-sm">
                      {formatDate(investigation.started_on)}
                    </dd>
                  </div>
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">Completed</dt>
                    <dd className="mt-0.5 text-sm">
                      {formatDate(investigation.completed_on)}
                    </dd>
                  </div>
                </dl>
                <div>
                  <p className="text-xs uppercase text-muted-foreground">
                    Terms of reference
                  </p>
                  <p className="mt-0.5 text-sm whitespace-pre-line">
                    {investigation.terms_of_reference ?? "Not recorded."}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase text-muted-foreground">Findings</p>
                  <p className="mt-0.5 text-sm whitespace-pre-line">
                    {investigation.findings ?? "Not recorded yet."}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase text-muted-foreground">
                    Recommendation
                  </p>
                  <p className="mt-0.5 text-sm whitespace-pre-line">
                    {investigation.recommendation ?? "Not recorded yet."}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Retaliation */}
        <Card>
          <CardHeader>
            <CardTitle>Retaliation check</CardTitle>
            <CardDescription>
              Whether anything has happened to the person who spoke up. This is
              the risk a speak-up scheme lives or dies by.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <RetaliationCheckDialog
                  reportId={report.id}
                  currentDue={report.retaliation_check_due}
                  currentReported={report.retaliation_reported}
                  currentNote={report.retaliation_note}
                />
                {report.retaliation_reported ? (
                  <Badge variant="destructive">Retaliation found</Badge>
                ) : (
                  <Badge variant="outline">No retaliation recorded</Badge>
                )}
                {checkDue ? <Badge variant="destructive">Check due</Badge> : null}
              </div>
              <p className="text-sm text-muted-foreground">
                Next check:{" "}
                {report.retaliation_check_due
                  ? formatDate(report.retaliation_check_due)
                  : "not scheduled"}
              </p>
              <p className="text-sm whitespace-pre-line">
                {report.retaliation_note ?? "No check has been recorded."}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
