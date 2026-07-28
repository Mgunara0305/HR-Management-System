import type { Metadata } from "next";

import { getAccessContext } from "@/lib/permissions";
import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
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
  CERTIFICATE_HORIZON_DAYS,
  daysUntil,
  enrolmentStatusStyle,
  formatDate,
  formatDateTime,
  formatLevel,
  plural,
  resultStyle,
  titleise,
} from "@/app/(app)/training/format";
import { MOBILITY_OPTIONS } from "@/app/(app)/succession/format";
import {
  CareerInterestDialog,
  DeleteCareerInterestButton,
  type PositionOption,
} from "./career-interest-forms";

export const metadata: Metadata = { title: "My training" };

const DESCRIPTION =
  "The training you have been booked on, your results and certificates, the skills recorded against you, and where you have said you want your career to go.";

function mobilityLabel(value: string | null): string {
  if (!value) return "Not stated";
  return MOBILITY_OPTIONS.find((option) => option.value === value)?.label ?? titleise(value);
}

export default async function MyTrainingPage() {
  await getAccessContext();
  const supabase = await getServerSupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) {
    return (
      <div>
        <PageHeader title="My training" description={DESCRIPTION} />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account, so there is no training history to show."
        />
      </div>
    );
  }

  const [
    { data: employee },
    { data: enrolments },
    { data: employeeSkills },
    { data: interests },
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id, company_id, employee_number")
      .eq("id", employeeId)
      .maybeSingle(),
    supabase
      .from("training_enrolments")
      .select("*")
      .eq("employee_id", employeeId)
      .order("nominated_at", { ascending: false })
      .limit(200),
    supabase
      .from("employee_skills")
      .select("*")
      .eq("employee_id", employeeId)
      .limit(200),
    supabase
      .from("employee_career_interests")
      .select("*")
      .eq("employee_id", employeeId)
      .order("expressed_on", { ascending: false })
      .limit(50),
  ]);

  if (!employee) {
    return (
      <div>
        <PageHeader title="My training" description={DESCRIPTION} />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account, so there is no training history to show."
        />
      </div>
    );
  }

  const enrolmentRows = enrolments ?? [];
  const skillRows = employeeSkills ?? [];
  const interestRows = interests ?? [];

  const sessionIds = [...new Set(enrolmentRows.map((enrolment) => enrolment.session_id))];
  const skillIds = [...new Set(skillRows.map((record) => record.skill_id))];

  const [{ data: sessions }, { data: skills }, { data: positions }, { data: paths }] =
    await Promise.all([
      sessionIds.length > 0
        ? supabase
            .from("training_sessions")
            .select("id, course_id, reference, starts_at, ends_at, location, status")
            .in("id", sessionIds)
        : Promise.resolve({ data: [] as never[] }),
      skillIds.length > 0
        ? supabase
            .from("skills")
            .select("id, code, name, category, rating_scale_id")
            .in("id", skillIds)
        : Promise.resolve({ data: [] as never[] }),
      supabase
        .from("positions")
        .select("id, code, title")
        .eq("company_id", employee.company_id)
        .eq("is_archived", false)
        .order("title")
        .limit(500),
      // Career paths are restricted to succession holders, so this is normally
      // empty for an employee. The dialog simply omits the field when it is.
      supabase
        .from("career_paths")
        .select("id, name")
        .eq("company_id", employee.company_id)
        .eq("is_archived", false)
        .order("name")
        .limit(200),
    ]);

  const sessionRows = sessions ?? [];
  const skillCatalogue = skills ?? [];
  const positionRows = positions ?? [];
  const pathRows = paths ?? [];

  const courseIds = [...new Set(sessionRows.map((session) => session.course_id))];
  const { data: courses } =
    courseIds.length > 0
      ? await supabase
          .from("training_courses")
          .select("id, code, title, delivery_mode, is_certifiable")
          .in("id", courseIds)
      : { data: [] as never[] };

  const sessionById = new Map(sessionRows.map((session) => [session.id, session]));
  const courseById = new Map((courses ?? []).map((course) => [course.id, course]));
  const skillById = new Map(skillCatalogue.map((skill) => [skill.id, skill]));
  const positionById = new Map(positionRows.map((position) => [position.id, position]));
  const pathById = new Map(pathRows.map((path) => [path.id, path]));

  const positionOptions: PositionOption[] = positionRows.map((position) => ({
    id: position.id,
    label: `${position.code} — ${position.title}`,
  }));
  const pathOptions: PositionOption[] = pathRows.map((path) => ({
    id: path.id,
    label: path.name,
  }));

  // Certificates come from both the enrolment that earned them and the skill
  // record the training trigger wrote; the same certificate is shown once.
  interface CertificateRow {
    key: string;
    subject: string;
    number: string | null;
    expiresOn: string | null;
    earnedOn: string | null;
    source: string;
  }
  const certificates = new Map<string, CertificateRow>();
  for (const enrolment of enrolmentRows) {
    if (!enrolment.certificate_number && !enrolment.certificate_expires_on) continue;
    const session = sessionById.get(enrolment.session_id);
    const course = session ? courseById.get(session.course_id) : undefined;
    const key = `${enrolment.certificate_number ?? ""}|${enrolment.certificate_expires_on ?? ""}`;
    certificates.set(key, {
      key,
      subject: course ? `${course.code} — ${course.title}` : "Course certificate",
      number: enrolment.certificate_number,
      expiresOn: enrolment.certificate_expires_on,
      earnedOn: enrolment.completed_on,
      source: "Course",
    });
  }
  for (const record of skillRows) {
    if (!record.certificate_number && !record.expires_on) continue;
    const key = `${record.certificate_number ?? ""}|${record.expires_on ?? ""}`;
    if (certificates.has(key)) continue;
    const skill = skillById.get(record.skill_id);
    certificates.set(key, {
      key,
      subject: skill ? skill.name : "Skill certificate",
      number: record.certificate_number,
      expiresOn: record.expires_on,
      earnedOn: record.certified_on,
      source: "Skill record",
    });
  }
  const certificateRows = [...certificates.values()].sort((a, b) =>
    (a.expiresOn ?? "9999-12-31").localeCompare(b.expiresOn ?? "9999-12-31"),
  );

  const expiringSoon = certificateRows.filter((certificate) => {
    const days = daysUntil(certificate.expiresOn);
    return days !== null && days <= CERTIFICATE_HORIZON_DAYS;
  }).length;

  const nowMs = new Date().getTime();
  const upcomingCount = enrolmentRows.filter((enrolment) => {
    const session = sessionById.get(enrolment.session_id);
    if (!session) return false;
    return (
      new Date(session.starts_at).getTime() >= nowMs &&
      (enrolment.status === "nominated" ||
        enrolment.status === "confirmed" ||
        enrolment.status === "waitlisted")
    );
  }).length;

  return (
    <div className="grid gap-6">
      <PageHeader title="My training" description={DESCRIPTION} />

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground uppercase">Booked</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{upcomingCount}</dd>
          <p className="mt-0.5 text-xs text-muted-foreground">Sessions still to come</p>
        </div>
        <div className="rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground uppercase">Completed</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums">
            {enrolmentRows.filter((enrolment) => enrolment.result).length}
          </dd>
          <p className="mt-0.5 text-xs text-muted-foreground">Courses with a result</p>
        </div>
        <div className="rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground uppercase">Certificates</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums">
            {certificateRows.length}
          </dd>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {expiringSoon > 0
              ? `${expiringSoon} expiring within ${CERTIFICATE_HORIZON_DAYS} days`
              : "None expiring soon"}
          </p>
        </div>
        <div className="rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground uppercase">Skills recorded</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{skillRows.length}</dd>
          <p className="mt-0.5 text-xs text-muted-foreground">Against your record</p>
        </div>
      </dl>

      {/* (a) Enrolments and results */}
      <Card>
        <CardHeader>
          <CardTitle>My training</CardTitle>
          <CardDescription>
            Every session you have been nominated for, with what was recorded
            afterwards. If a result looks wrong, raise it with your manager or
            HR — this page shows the record, it does not edit it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {enrolmentRows.length === 0 ? (
            <EmptyState
              title="No training recorded"
              description="You have not been nominated for any training session yet."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Course</TableHead>
                    <TableHead>When</TableHead>
                    <TableHead>Where</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Result</TableHead>
                    <TableHead className="text-right">Score</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {enrolmentRows.map((enrolment) => {
                    const session = sessionById.get(enrolment.session_id);
                    const course = session ? courseById.get(session.course_id) : undefined;
                    const status = enrolmentStatusStyle(enrolment.status);
                    return (
                      <TableRow key={enrolment.id}>
                        <TableCell className="font-medium">
                          {course ? course.title : "Course"}
                          <span className="block font-mono text-xs text-muted-foreground">
                            {session?.reference ?? course?.code ?? "—"}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {session ? formatDateTime(session.starts_at) : "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {session?.location ?? "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                          {enrolment.attendance_note ? (
                            <span className="block text-xs text-muted-foreground">
                              {enrolment.attendance_note}
                            </span>
                          ) : null}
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
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* (b) Certificates */}
      <Card>
        <CardHeader>
          <CardTitle>My certificates</CardTitle>
          <CardDescription>
            Certificates recorded against you and when they lapse. A lapsed
            certificate on a required skill is a compliance problem, so it is
            worth raising before the date rather than after.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {certificateRows.length === 0 ? (
            <EmptyState
              title="No certificates"
              description="No certificate has been recorded against your training or your skills."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Certificate for</TableHead>
                    <TableHead>Number</TableHead>
                    <TableHead>Earned</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead>Source</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {certificateRows.map((certificate) => {
                    const days = daysUntil(certificate.expiresOn);
                    const lapsed = days !== null && days < 0;
                    const soon =
                      days !== null && days >= 0 && days <= CERTIFICATE_HORIZON_DAYS;
                    return (
                      <TableRow
                        key={certificate.key}
                        className={lapsed ? "bg-destructive/10" : undefined}
                      >
                        <TableCell className="font-medium">{certificate.subject}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {certificate.number ?? "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(certificate.earnedOn)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {certificate.expiresOn ? formatDate(certificate.expiresOn) : "No expiry"}
                          {days === null ? null : (
                            <span
                              className={
                                lapsed
                                  ? "block text-xs font-medium text-destructive"
                                  : soon
                                    ? "block text-xs font-medium text-amber-700 dark:text-amber-400"
                                    : "block text-xs text-muted-foreground"
                              }
                            >
                              {lapsed
                                ? `Lapsed ${plural(Math.abs(days), "day")} ago`
                                : `In ${plural(days, "day")}`}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {certificate.source}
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

      {/* (c) Skills */}
      <Card>
        <CardHeader>
          <CardTitle>My skills</CardTitle>
          <CardDescription>
            The levels recorded against you, how each was assessed, and when.
            Passing a course that teaches a skill raises the level here
            automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {skillRows.length === 0 ? (
            <EmptyState
              title="No skills recorded"
              description="No skill has been assessed against your record yet."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Skill</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Level</TableHead>
                    <TableHead className="text-right">Years</TableHead>
                    <TableHead>Assessed</TableHead>
                    <TableHead>Evidence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {skillRows.map((record) => {
                    const skill = skillById.get(record.skill_id);
                    return (
                      <TableRow key={record.id}>
                        <TableCell className="font-medium">
                          {skill?.name ?? "Skill"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {skill?.category ? titleise(skill.category) : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatLevel(record.current_level)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatLevel(record.years_experience)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(record.assessed_on)}
                          {record.assessment_method
                            ? ` · ${titleise(record.assessment_method)}`
                            : ""}
                        </TableCell>
                        <TableCell className="max-w-64 text-sm text-muted-foreground">
                          {record.evidence_note ?? "—"}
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

      {/* (d) Career interests */}
      <Card>
        <CardHeader>
          <CardTitle>My career interests</CardTitle>
          <CardDescription>
            Where you have said you would like your career to go. You write this
            and you can change it at any time; HR can see it when they plan
            development and succession.
          </CardDescription>
          <CardAction>
            <CareerInterestDialog
              employeeId={employeeId}
              positions={positionOptions}
              paths={pathOptions}
            />
          </CardAction>
        </CardHeader>
        <CardContent>
          {interestRows.length === 0 ? (
            <EmptyState
              title="Nothing recorded yet"
              description="Tell HR what you are aiming for. Nothing is assumed on your behalf — if you record nothing, nothing is recorded."
            />
          ) : (
            <div className="grid gap-3">
              {interestRows.map((interest) => (
                <div
                  key={interest.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {interest.target_position_id
                        ? (positionById.get(interest.target_position_id)?.title ??
                          "A role no longer on the establishment")
                        : interest.career_path_id
                          ? (pathById.get(interest.career_path_id)?.name ?? "A career path")
                          : "General interest"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Recorded {formatDate(interest.expressed_on)} ·{" "}
                      {mobilityLabel(interest.mobility)}
                    </p>
                    {interest.aspiration ? (
                      <p className="mt-1 text-sm">{interest.aspiration}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <CareerInterestDialog
                      employeeId={employeeId}
                      positions={positionOptions}
                      paths={pathOptions}
                      interest={{
                        id: interest.id,
                        career_path_id: interest.career_path_id,
                        target_position_id: interest.target_position_id,
                        aspiration: interest.aspiration,
                        mobility: interest.mobility,
                        expressed_on: interest.expressed_on,
                      }}
                    />
                    <DeleteCareerInterestButton interestId={interest.id} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Succession plans and retention assessments about you are restricted to HR
        and are not shown here.
      </p>
    </div>
  );
}
