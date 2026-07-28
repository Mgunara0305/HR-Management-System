import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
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
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  ConfirmEnrolmentButton,
  RecordAttendanceDialog,
  RecordEffectivenessDialog,
  RecordResultDialog,
  WithdrawEnrolmentDialog,
  type EnrolmentSummary,
} from "../../enrolment-actions";
import {
  enrolmentStatusStyle,
  formatDate,
  formatDateTime,
  formatLevel,
  formatMoney,
  plural,
  resultStyle,
  sessionStatusStyle,
  takesPlace,
  titleise,
} from "../../format";
import type { Option } from "../../training-forms";
import { NominateDialog, SessionStatusActions } from "./session-actions";

export const metadata: Metadata = { title: "Training session" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  );
}

export default async function TrainingSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requirePermission(PERMISSIONS.TRAINING_READ);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: session } = await supabase
    .from("training_sessions")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides sessions outside the caller's company scope; treat them as missing.
  if (!session) notFound();

  const canManage = ctx.permissions.has(PERMISSIONS.TRAINING_MANAGE);

  const [
    { data: course },
    { data: provider },
    { data: enrolments },
    { data: employees },
    { data: budget },
  ] = await Promise.all([
    supabase
      .from("training_courses")
      .select("*")
      .eq("id", session.course_id)
      .maybeSingle(),
    session.provider_id
      ? supabase
          .from("training_providers")
          .select("id, name, is_accredited, accreditation_body")
          .eq("id", session.provider_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("training_enrolments")
      .select("*")
      .eq("session_id", session.id)
      .order("nominated_at"),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("company_id", session.company_id)
      .eq("record_status", "active")
      .order("surname")
      .order("first_name")
      .limit(1000),
    session.budget_id
      ? supabase
          .from("training_budgets")
          .select("id, financial_year, currency_code, budget_amount")
          .eq("id", session.budget_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const enrolmentRows = enrolments ?? [];
  const employeeRows = employees ?? [];

  const courseSkillsResult = await supabase
    .from("training_course_skills")
    .select("id, skill_id, target_level")
    .eq("course_id", session.course_id);
  const courseSkillRows = courseSkillsResult.data ?? [];
  const skillIds = courseSkillRows.map((link) => link.skill_id);
  const { data: skills } =
    skillIds.length > 0
      ? await supabase.from("skills").select("id, name, code").in("id", skillIds)
      : { data: [] as { id: string; name: string; code: string | null }[] };
  const skillById = new Map((skills ?? []).map((skill) => [skill.id, skill]));

  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );

  const taken = enrolmentRows.filter((enrolment) => takesPlace(enrolment.status)).length;
  const remaining =
    session.max_participants === null
      ? null
      : Math.max(session.max_participants - taken, 0);

  const enrolledIds = new Set(enrolmentRows.map((enrolment) => enrolment.employee_id));
  const nominatableEmployees: Option[] = employeeRows
    .filter((employee) => !enrolledIds.has(employee.id))
    .map((employee) => ({
      id: employee.id,
      label: `${employeeDisplayName(employee)} (${employee.employee_number ?? "no number"})`,
    }));

  const status = sessionStatusStyle(session.status);
  const sessionIsOpen = session.status !== "cancelled";

  return (
    <div>
      <div className="mb-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/training">
            <ChevronLeft className="size-4" aria-hidden />
            Training & skills
          </Link>
        </Button>
      </div>

      <PageHeader
        title={course ? course.title : "Training session"}
        description={`${session.reference ?? course?.code ?? "Session"} · ${formatDateTime(
          session.starts_at,
        )}${session.ends_at ? ` to ${formatDateTime(session.ends_at)}` : ""}`}
      >
        {canManage && sessionIsOpen ? (
          <NominateDialog sessionId={session.id} employees={nominatableEmployees} />
        ) : null}
      </PageHeader>

      {session.status === "cancelled" ? (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm"
        >
          <p className="font-medium">This session was cancelled.</p>
          <p className="mt-0.5">
            {session.cancellation_reason ?? "No reason was recorded."} Enrolments
            are kept so the history stays intact.
          </p>
        </div>
      ) : null}

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Session</CardTitle>
            <CardDescription>
              {course?.description ??
                "The delivery details for this session, and the places it holds."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Fact
                label="Status"
                value={
                  <Badge variant={status.variant} className={status.className}>
                    {status.label}
                  </Badge>
                }
              />
              <Fact
                label="Places"
                value={
                  session.max_participants === null ? (
                    <span className="text-muted-foreground">No limit set</span>
                  ) : (
                    <span className="tabular-nums">
                      <span
                        className={remaining === 0 ? "font-medium text-destructive" : "font-medium"}
                      >
                        {remaining}
                      </span>{" "}
                      of {session.max_participants} free · {plural(taken, "place")} taken
                    </span>
                  )
                }
              />
              <Fact label="Location" value={session.location ?? "—"} />
              <Fact label="Trainer" value={session.trainer_name ?? "—"} />
              <Fact
                label="Provider"
                value={
                  provider ? (
                    <>
                      {provider.name}
                      {provider.is_accredited ? (
                        <Badge variant="secondary" className="ml-2">
                          {provider.accreditation_body ?? "Accredited"}
                        </Badge>
                      ) : null}
                    </>
                  ) : (
                    "Delivered in-house"
                  )
                }
              />
              <Fact
                label="Cost"
                value={formatMoney(session.cost_total, session.currency_code)}
              />
              <Fact
                label="Budget"
                value={
                  budget ? (
                    `${budget.financial_year} · ${formatMoney(
                      budget.budget_amount,
                      budget.currency_code,
                    )}`
                  ) : (
                    <span className="text-muted-foreground">Not charged to a budget</span>
                  )
                }
              />
              <Fact
                label="Certificate"
                value={
                  course?.is_certifiable
                    ? course.certificate_valid_months
                      ? `Valid ${course.certificate_valid_months} months`
                      : "No expiry"
                    : "No certificate"
                }
              />
            </dl>

            {courseSkillRows.length > 0 ? (
              <div className="mt-4 rounded-md border bg-muted/30 px-4 py-3 text-sm">
                <p className="font-medium">Skills this course evidences</p>
                <ul className="mt-1 grid gap-1 text-muted-foreground">
                  {courseSkillRows.map((link) => {
                    const skill = skillById.get(link.skill_id);
                    return (
                      <li key={link.id}>
                        {skill ? skill.name : "Skill"} — a pass records level{" "}
                        {formatLevel(link.target_level)}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 text-xs">
                  Recording a pass, merit, or distinction below raises the
                  employee&apos;s recorded level automatically. Nobody re-keys it
                  into the skills matrix.
                </p>
              </div>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">
                This course is not linked to any skill, so a pass records the
                result only. Link a skill to the course to have results feed the
                skills matrix.
              </p>
            )}

            {canManage ? (
              <div className="mt-4">
                <SessionStatusActions sessionId={session.id} status={session.status} />
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Participants</CardTitle>
            <CardDescription>
              Everyone nominated, confirmed, waitlisted, or already recorded
              against this session — including places that were given up, so the
              record stays complete.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {enrolmentRows.length === 0 ? (
              <EmptyState
                title="Nobody enrolled yet"
                description={
                  canManage
                    ? "Nominate the people who should attend. A nomination holds a place until it is confirmed."
                    : "No one has been nominated for this session."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Result</TableHead>
                      <TableHead className="text-right">Score</TableHead>
                      <TableHead>Certificate</TableHead>
                      <TableHead>Effectiveness</TableHead>
                      {canManage ? <TableHead className="text-right">Record</TableHead> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {enrolmentRows.map((enrolment) => {
                      const enrolmentStatus = enrolmentStatusStyle(enrolment.status);
                      const name = employeeNameById.get(enrolment.employee_id) ?? null;
                      const summary: EnrolmentSummary = {
                        id: enrolment.id,
                        employeeName: name ?? "this employee",
                        status: enrolment.status,
                        result: enrolment.result,
                        score: enrolment.score,
                        completedOn: enrolment.completed_on,
                        certificateNumber: enrolment.certificate_number,
                        certificateExpiresOn: enrolment.certificate_expires_on,
                        effectivenessRating: enrolment.effectiveness_rating,
                        effectivenessNote: enrolment.effectiveness_note,
                        effectivenessAssessedOn: enrolment.effectiveness_assessed_on,
                        certificateValidMonths: course?.certificate_valid_months ?? null,
                      };
                      const decidable =
                        enrolment.status === "nominated" || enrolment.status === "waitlisted";
                      const recordable =
                        enrolment.status !== "cancelled" && enrolment.status !== "withdrawn";
                      return (
                        <TableRow key={enrolment.id}>
                          <TableCell className="font-medium">
                            {name ?? (
                              <span className="text-muted-foreground italic">
                                Not visible to your account
                              </span>
                            )}
                            {enrolment.attendance_note ? (
                              <span className="block text-xs text-muted-foreground">
                                {enrolment.attendance_note}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={enrolmentStatus.variant}
                              className={enrolmentStatus.className}
                            >
                              {enrolmentStatus.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {enrolment.result ? (
                              (() => {
                                const style = resultStyle(enrolment.result);
                                return (
                                  <Badge variant={style.variant} className={style.className}>
                                    {style.label}
                                  </Badge>
                                );
                              })()
                            ) : (
                              <span className="text-muted-foreground">Not recorded</span>
                            )}
                            {enrolment.completed_on ? (
                              <span className="block text-xs text-muted-foreground">
                                {formatDate(enrolment.completed_on)}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatLevel(enrolment.score)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {enrolment.certificate_number ? (
                              <span className="font-mono text-xs">
                                {enrolment.certificate_number}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                            {enrolment.certificate_expires_on ? (
                              <span className="block text-xs text-muted-foreground">
                                expires {formatDate(enrolment.certificate_expires_on)}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            {enrolment.effectiveness_assessed_on ? (
                              <>
                                <span className="tabular-nums">
                                  {formatLevel(enrolment.effectiveness_rating)}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {formatDate(enrolment.effectiveness_assessed_on)}
                                </span>
                              </>
                            ) : (
                              <span className="text-muted-foreground">Not assessed</span>
                            )}
                          </TableCell>
                          {canManage ? (
                            <TableCell>
                              <div className="flex flex-wrap justify-end gap-2">
                                {decidable ? (
                                  <ConfirmEnrolmentButton
                                    enrolmentId={enrolment.id}
                                    employeeName={name ?? "This employee"}
                                  />
                                ) : null}
                                {recordable ? (
                                  <>
                                    <RecordAttendanceDialog enrolment={summary} />
                                    <RecordResultDialog enrolment={summary} />
                                    <RecordEffectivenessDialog enrolment={summary} />
                                  </>
                                ) : null}
                                {enrolment.status !== "withdrawn" &&
                                enrolment.status !== "cancelled" ? (
                                  <WithdrawEnrolmentDialog
                                    enrolmentId={enrolment.id}
                                    employeeName={name ?? "this employee"}
                                  />
                                ) : null}
                              </div>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {enrolmentRows.some((enrolment) => enrolment.effectiveness_note) ? (
              <div className="mt-4 grid gap-3">
                <p className="text-sm font-medium">Effectiveness notes</p>
                {enrolmentRows
                  .filter((enrolment) => enrolment.effectiveness_note)
                  .map((enrolment) => (
                    <div key={enrolment.id} className="rounded-md border px-3 py-2 text-sm">
                      <p className="text-xs text-muted-foreground">
                        {employeeNameById.get(enrolment.employee_id) ?? "Employee"} ·{" "}
                        {formatDate(enrolment.effectiveness_assessed_on)} ·{" "}
                        {titleise(enrolment.status)}
                      </p>
                      <p className="mt-1">{enrolment.effectiveness_note}</p>
                    </div>
                  ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
