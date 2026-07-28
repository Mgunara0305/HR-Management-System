import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EyeOff, Lock, ShieldAlert } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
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
  CONTROL_LEVELS,
  actionStatusStyle,
  controlLevelStyle,
  controlRank,
  daysUntil,
  formatDate,
  formatDateTime,
  incidentStatusStyle,
  incidentTypeLabel,
  injuryTypeLabel,
  isOutstanding,
  plural,
  priorityStyle,
  returnToWorkStatusStyle,
  severityStyle,
  titleise,
  treatmentLabel,
} from "../../format";
import {
  AddPersonDialog,
  CloseIncidentDialog,
  CompleteActionDialog,
  CorrectiveActionDialog,
  InvestigationDialog,
  RecordInjuryDialog,
  ReturnToWorkDialog,
  StartInvestigationButton,
  VerifyActionButton,
  type Option,
} from "../../safety-forms";

export const metadata: Metadata = { title: "Incident" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function SectionCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function RestrictedName({ name }: { name: string | null }) {
  if (name) return <>{name}</>;
  return (
    <span className="text-muted-foreground italic">Not visible to your account</span>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

function Analysis({ label, hint, value }: { label: string; hint: string; value: string | null }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs uppercase text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm">
        {value ?? <span className="text-muted-foreground italic">Not recorded</span>}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export default async function IncidentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  await requirePermission(PERMISSIONS.SAFETY_READ);
  const supabase = await getServerSupabase();

  const { data: incident } = await supabase
    .from("hse_incidents")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!incident) notFound();

  // Company-scoped rather than global: the medical gate is the one boundary on
  // this page that has to match the database exactly.
  const [{ data: canInvestigateRaw }, { data: canReadMedicalRaw }] = await Promise.all([
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.SAFETY_INVESTIGATE,
      target_company: incident.company_id,
    }),
    supabase.rpc("user_has_permission_in_company", {
      perm: PERMISSIONS.EMPLOYEES_READ_MEDICAL,
      target_company: incident.company_id,
    }),
  ]);
  const canInvestigate = canInvestigateRaw === true;
  const canReadMedical = canReadMedicalRaw === true;

  const [
    { data: people },
    { data: investigation },
    { data: actions },
    { data: injuries },
    { data: employees },
    { data: ownEmployeeId },
  ] = await Promise.all([
    supabase
      .from("hse_incident_people")
      .select("*")
      .eq("incident_id", id)
      .order("created_at"),
    supabase.from("hse_investigations").select("*").eq("incident_id", id).maybeSingle(),
    supabase.from("hse_actions").select("*").eq("incident_id", id).order("created_at"),
    canReadMedical
      ? supabase.from("hse_injuries").select("*").eq("incident_id", id).order("created_at")
      : Promise.resolve({ data: null }),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name, record_status")
      .eq("company_id", incident.company_id)
      .limit(2000),
    supabase.rpc("current_employee_id"),
  ]);

  const peopleRows = people ?? [];
  const actionRows = actions ?? [];
  const injuryRows = injuries ?? [];
  const employeeRows = employees ?? [];

  const injuryIds = injuryRows.map((injury) => injury.id);
  const { data: returnPlans } = injuryIds.length
    ? await supabase.from("return_to_work").select("*").in("injury_id", injuryIds)
    : { data: [] };
  const returnPlanRows = returnPlans ?? [];

  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const employeeOptions: Option[] = employeeRows
    .filter((employee) => employee.record_status === "active")
    .map((employee) => ({
      id: employee.id,
      label: `${employeeDisplayName(employee)} (${employee.employee_number ?? "no number"})`,
    }));

  const outstanding = actionRows.filter((action) => isOutstanding(action.status));
  const status = incidentStatusStyle(incident.status);
  const severity = severityStyle(incident.severity);
  const reference = incident.reference ?? "Incident";
  const isClosed = incident.status === "closed";

  const sortedActions = [...actionRows].sort((a, b) => {
    const byControl = controlRank(a.control_level) - controlRank(b.control_level);
    if (byControl !== 0) return byControl;
    return (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31");
  });

  return (
    <div>
      <PageHeader
        title={`${reference} — ${incidentTypeLabel(incident.incident_type)}`}
        description={`${incident.location_detail} · ${formatDateTime(incident.occurred_at)}`}
      >
        <Button asChild variant="outline" size="sm">
          <Link href="/safety">Back to safety</Link>
        </Button>
        {canInvestigate && !isClosed && !investigation ? (
          <StartInvestigationButton incidentId={incident.id} />
        ) : null}
        {canInvestigate && !isClosed && outstanding.length === 0 ? (
          <CloseIncidentDialog incidentId={incident.id} reference={reference} />
        ) : null}
      </PageHeader>

      <div className="grid gap-6">
        {/* (a) The record itself */}
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              What happened
              <Badge variant={status.variant} className={status.className}>
                {status.label}
              </Badge>
              <Badge variant={severity.variant} className={severity.className}>
                {severity.label}
              </Badge>
            </CardTitle>
            <CardDescription>
              A factual account of an event and its circumstances. It is not a record
              of fault, and nothing here feeds a disciplinary process.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <p className="text-sm">{incident.description}</p>
            {incident.immediate_action ? (
              <div className="rounded-lg border bg-muted/40 p-3">
                <p className="text-xs uppercase text-muted-foreground">
                  Done at the time
                </p>
                <p className="mt-0.5 text-sm">{incident.immediate_action}</p>
              </div>
            ) : null}
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Occurred">{formatDateTime(incident.occurred_at)}</Field>
              <Field label="Reported">{formatDateTime(incident.reported_at)}</Field>
              <Field label="Reported by">
                {incident.is_anonymous_report ? (
                  <span className="inline-flex items-center gap-1 italic text-muted-foreground">
                    <EyeOff className="size-3.5" aria-hidden />
                    Anonymous
                  </span>
                ) : incident.reported_by_employee_id ? (
                  <RestrictedName
                    name={employeeNameById.get(incident.reported_by_employee_id) ?? null}
                  />
                ) : (
                  "—"
                )}
              </Field>
              <Field label="People involved">
                {incident.people_involved_count}
              </Field>
              <Field label="Work stopped">{incident.work_stopped ? "Yes" : "No"}</Field>
              <Field label="Equipment">{incident.equipment_involved ?? "—"}</Field>
              <Field label="Reportable">
                {incident.is_reportable
                  ? (incident.reportable_basis ?? "Yes")
                  : "Not judged reportable"}
              </Field>
              <Field label="Closed">
                {incident.closed_at ? formatDateTime(incident.closed_at) : "—"}
              </Field>
            </dl>
            {incident.is_anonymous_report ? (
              <p className="flex items-start gap-2 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
                <EyeOff className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  This was reported anonymously, so nothing identifies the reporter —
                  by design, and enforced by the database. There is nobody to go back
                  to for more detail.
                </span>
              </p>
            ) : null}
          </CardContent>
        </Card>

        {/* (b) People involved */}
        <SectionCard
          title="People involved"
          description="The fact of involvement and nothing more. What happened to anyone medically is recorded separately, behind a permission most of the safety team does not hold."
          action={
            canInvestigate && !isClosed ? (
              <AddPersonDialog incidentId={incident.id} employees={employeeOptions} />
            ) : undefined
          }
        >
          {peopleRows.length === 0 ? (
            <EmptyState
              title="Nobody recorded"
              description="No individual has been recorded against this incident."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Person</TableHead>
                    <TableHead>Involvement</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead>Contractor</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {peopleRows.map((person) => (
                    <TableRow key={person.id}>
                      <TableCell className="font-medium">
                        {person.employee_id ? (
                          <RestrictedName
                            name={employeeNameById.get(person.employee_id) ?? null}
                          />
                        ) : (
                          (person.person_name ?? "—")
                        )}
                      </TableCell>
                      <TableCell>{titleise(person.involvement)}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {person.is_employee ? "Yes" : "No"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {person.contractor_company ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (c) Investigation */}
        <SectionCard
          title="Investigation"
          description="Why this was possible. An answer that stops at what a person did has stopped one step early — the system failures field is where the answer usually is."
          action={
            canInvestigate && investigation ? (
              <InvestigationDialog
                investigation={{
                  id: investigation.id,
                  method: investigation.method,
                  immediate_cause: investigation.immediate_cause,
                  root_cause: investigation.root_cause,
                  contributing_factors: investigation.contributing_factors,
                  system_failures: investigation.system_failures,
                  findings: investigation.findings,
                  completed_on: investigation.completed_on,
                }}
              />
            ) : canInvestigate && !isClosed ? (
              <StartInvestigationButton incidentId={incident.id} />
            ) : undefined
          }
        >
          {!investigation ? (
            <EmptyState
              title="No investigation yet"
              description={
                canInvestigate
                  ? "Open an investigation to record the immediate cause, the root cause and the system failures behind it."
                  : "Nobody has opened an investigation into this incident yet."
              }
            />
          ) : (
            <div className="grid gap-4">
              <dl className="grid gap-4 sm:grid-cols-3">
                <Field label="Investigator">
                  {investigation.investigator_employee_id ? (
                    <RestrictedName
                      name={
                        employeeNameById.get(investigation.investigator_employee_id) ??
                        null
                      }
                    />
                  ) : (
                    "—"
                  )}
                </Field>
                <Field label="Started">{formatDate(investigation.started_on)}</Field>
                <Field label="Completed">
                  {investigation.completed_on ? (
                    formatDate(investigation.completed_on)
                  ) : (
                    <span className="text-muted-foreground">Still open</span>
                  )}
                </Field>
              </dl>
              <div className="grid gap-3 lg:grid-cols-3">
                <Analysis
                  label="Immediate cause"
                  hint="What happened in the moment."
                  value={investigation.immediate_cause}
                />
                <Analysis
                  label="Root cause"
                  hint="Why that was possible at all."
                  value={investigation.root_cause}
                />
                <Analysis
                  label="System failures"
                  hint="What in the way work is organised, resourced or supervised allowed it."
                  value={investigation.system_failures}
                />
              </div>
              {investigation.contributing_factors ? (
                <div>
                  <p className="text-xs uppercase text-muted-foreground">
                    Contributing factors
                  </p>
                  <p className="mt-0.5 text-sm">{investigation.contributing_factors}</p>
                </div>
              ) : null}
              {investigation.findings ? (
                <div>
                  <p className="text-xs uppercase text-muted-foreground">Findings</p>
                  <p className="mt-0.5 text-sm">{investigation.findings}</p>
                </div>
              ) : null}
              {investigation.method ? (
                <p className="text-xs text-muted-foreground">
                  Method: {investigation.method}
                </p>
              ) : null}
            </div>
          )}
        </SectionCard>

        {/* (d) Corrective actions */}
        <SectionCard
          title="Corrective actions"
          description="Listed strongest control first. Eliminating or engineering out a hazard fixes it for everybody; a procedure or a pair of gloves only works while somebody keeps doing the right thing."
          action={
            canInvestigate && !isClosed ? (
              <CorrectiveActionDialog
                companyId={incident.company_id}
                incidentId={incident.id}
                employees={employeeOptions}
                ownEmployeeId={(ownEmployeeId as string | null) ?? null}
              />
            ) : undefined
          }
        >
          {actionRows.length === 0 ? (
            <EmptyState
              title="No corrective actions"
              description={
                canInvestigate
                  ? "Nothing has been raised yet. An incident with no corrective action has been recorded, not addressed."
                  : "Nothing has been raised against this incident yet."
              }
            />
          ) : (
            <div className="grid gap-3">
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Action</TableHead>
                      <TableHead>Control level</TableHead>
                      <TableHead>Owner</TableHead>
                      <TableHead>Due</TableHead>
                      <TableHead>Priority</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Do</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedActions.map((action) => {
                      const actionStatus = actionStatusStyle(action.status);
                      const priority = priorityStyle(action.priority);
                      const control = controlLevelStyle(action.control_level);
                      const days = daysUntil(action.due_date);
                      const late =
                        isOutstanding(action.status) && days !== null && days < 0;
                      const ownedByViewer =
                        ownEmployeeId !== null &&
                        action.owner_employee_id === ownEmployeeId;
                      return (
                        <TableRow
                          key={action.id}
                          className={late ? "bg-destructive/10" : undefined}
                        >
                          <TableCell className="max-w-sm">
                            <span className="font-medium">{action.action}</span>
                            <span className="block text-xs text-muted-foreground">
                              {titleise(action.action_type)}
                              {action.completion_note
                                ? ` · done: ${action.completion_note}`
                                : ""}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Badge variant={control.variant} className={control.className}>
                              {control.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {action.owner_employee_id ? (
                              <RestrictedName
                                name={
                                  employeeNameById.get(action.owner_employee_id) ?? null
                                }
                              />
                            ) : (
                              <span className="text-muted-foreground">Unassigned</span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {formatDate(action.due_date)}
                            {late ? (
                              <span className="block text-xs font-medium text-destructive">
                                {plural(Math.abs(days ?? 0), "day")} late
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <Badge variant={priority.variant} className={priority.className}>
                              {priority.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={actionStatus.variant}
                              className={actionStatus.className}
                            >
                              {actionStatus.label}
                            </Badge>
                            {action.verified_on ? (
                              <span className="block text-xs text-muted-foreground">
                                Verified {formatDate(action.verified_on)}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-2">
                              {isOutstanding(action.status) &&
                              (canInvestigate || ownedByViewer) ? (
                                <CompleteActionDialog
                                  actionId={action.id}
                                  actionText={action.action}
                                />
                              ) : null}
                              {action.status === "completed" &&
                              !action.verified_on &&
                              canInvestigate &&
                              !ownedByViewer ? (
                                <VerifyActionButton actionId={action.id} />
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <div className="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <span className="font-medium">Hierarchy of control: </span>
                {CONTROL_LEVELS.map((level) => `${level.rank}. ${level.label}`).join(" → ")}
                . The first three remove or contain the hazard; the last two rely on
                people doing the right thing every time.
              </div>
            </div>
          )}
        </SectionCard>

        {/* (e) Injuries — medical data, restricted */}
        <SectionCard
          title="Injuries"
          description="Medical information about a named person, kept apart from the incident and readable only by the person concerned and holders of employees.read_medical."
          action={
            canReadMedical && !isClosed ? (
              <RecordInjuryDialog incidentId={incident.id} employees={employeeOptions} />
            ) : undefined
          }
        >
          {!canReadMedical ? (
            <div
              role="note"
              className="flex items-start gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm"
            >
              <ShieldAlert
                className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                aria-hidden
              />
              <div>
                <p className="font-medium">Injury detail is restricted.</p>
                <p className="mt-0.5 text-muted-foreground">
                  Whether anyone was hurt, and what has been done about it, is on this
                  page. What was actually wrong with them is not: that sits behind{" "}
                  <span className="font-mono text-xs">employees.read_medical</span>,
                  which your account does not hold for this company. This is not an
                  empty section — it is a section you are not shown.
                </p>
              </div>
            </div>
          ) : injuryRows.length === 0 ? (
            <EmptyState
              title="No injuries recorded"
              description="Nobody has been recorded as injured in this incident."
            />
          ) : (
            <div className="grid gap-4">
              {injuryRows.map((injury) => {
                const plans = returnPlanRows.filter((plan) => plan.injury_id === injury.id);
                const label = injury.employee_id
                  ? (employeeNameById.get(injury.employee_id) ?? "This employee")
                  : (injury.person_name ?? "Person");
                return (
                  <div key={injury.id} className="rounded-lg border">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
                      <div>
                        <h3 className="text-sm font-semibold">{label}</h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {injuryTypeLabel(injury.injury_type)}
                          {injury.body_part ? ` · ${injury.body_part}` : ""} ·{" "}
                          {treatmentLabel(injury.treatment)}
                        </p>
                      </div>
                      {injury.employee_id && canReadMedical ? (
                        <ReturnToWorkDialog
                          companyId={incident.company_id}
                          employeeId={injury.employee_id}
                          employeeLabel={label}
                          injuryId={injury.id}
                          incidentId={incident.id}
                          employees={employeeOptions}
                          defaultAbsenceStart={incident.occurred_at.slice(0, 10)}
                        />
                      ) : null}
                    </div>
                    <div className="grid gap-4 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
                      <Field label="Days lost">{injury.days_lost}</Field>
                      <Field label="Restricted duties">
                        {injury.restricted_duties ? "Yes" : "No"}
                      </Field>
                      <Field label="Expected return">
                        {formatDate(injury.expected_return_date)}
                      </Field>
                      <Field label="Actual return">
                        {formatDate(injury.actual_return_date)}
                      </Field>
                      {injury.treated_by ? (
                        <Field label="Treated by">{injury.treated_by}</Field>
                      ) : null}
                      {injury.hospital_name ? (
                        <Field label="Hospital">{injury.hospital_name}</Field>
                      ) : null}
                    </div>
                    {injury.description ? (
                      <p className="border-t px-4 py-3 text-sm">{injury.description}</p>
                    ) : null}
                    {plans.length > 0 ? (
                      <div className="border-t px-4 py-3">
                        <p className="text-xs uppercase text-muted-foreground">
                          Return to work
                        </p>
                        <ul className="mt-1 grid gap-2">
                          {plans.map((plan) => {
                            const planStatus = returnToWorkStatusStyle(plan.status);
                            return (
                              <li key={plan.id} className="text-sm">
                                <Badge
                                  variant={planStatus.variant}
                                  className={planStatus.className}
                                >
                                  {planStatus.label}
                                </Badge>{" "}
                                Absent from {formatDate(plan.absence_start)}
                                {plan.absence_end
                                  ? ` to ${formatDate(plan.absence_end)}`
                                  : " — ongoing"}
                                {plan.restrictions ? (
                                  <span className="block text-xs text-muted-foreground">
                                    Restrictions: {plan.restrictions}
                                  </span>
                                ) : null}
                                {plan.adjustments_agreed ? (
                                  <span className="block text-xs text-muted-foreground">
                                    Adjustments: {plan.adjustments_agreed}
                                  </span>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        {/* (f) Closing */}
        {!isClosed ? (
          <Card>
            <CardHeader>
              <CardTitle>Closing this incident</CardTitle>
              <CardDescription>
                An incident is closed when there is nothing left to do about it.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {outstanding.length > 0 ? (
                <div className="flex items-start gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
                  <Lock className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <p>
                    {plural(outstanding.length, "corrective action")} still outstanding,
                    so closing is not offered. The database refuses it too — closing now
                    would lose the work that has not been done.
                  </p>
                </div>
              ) : canInvestigate ? (
                <div className="flex flex-wrap items-center gap-3">
                  <CloseIncidentDialog incidentId={incident.id} reference={reference} />
                  <p className="text-sm text-muted-foreground">
                    Nothing is outstanding.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nothing is outstanding. Closing an incident needs{" "}
                  <span className="font-mono text-xs">safety.investigate</span>.
                </p>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
