import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCap, ShieldAlert } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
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
  CERTIFICATE_HORIZON_DAYS,
  daysUntil,
  enrolmentStatusStyle,
  formatDate,
  formatDateTime,
  formatLevel,
  formatMoney,
  planStatusStyle,
  plural,
  sessionStatusStyle,
  takesPlace,
  titleise,
} from "./format";
import {
  ConfirmEnrolmentButton,
  WithdrawEnrolmentDialog,
} from "./enrolment-actions";
import {
  AddPlanItemDialog,
  BudgetDialog,
  CourseDialog,
  ManageCourseSkillsDialog,
  NewPlanDialog,
  PlanDecisionButtons,
  ProviderDialog,
  ScheduleSessionDialog,
  type CourseSkillLink,
  type Option,
} from "./training-forms";

export const metadata: Metadata = { title: "Training & skills" };

/** Name we are allowed to show, or an honest statement that we are not. */
function RestrictedName({ name }: { name: string | null }) {
  if (name) return <>{name}</>;
  return (
    <span className="text-muted-foreground italic">
      Not visible to your account
    </span>
  );
}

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

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-xs text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{value}</dd>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default async function TrainingPage() {
  const ctx = await requirePermission(PERMISSIONS.TRAINING_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Training & skills"
          description="Sessions, enrolments, certificates, and training budgets."
        />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.TRAINING_MANAGE);
  const supabase = await getServerSupabase();
  const scopeFilter = `company_id.is.null,company_id.eq.${activeCompany.id}`;
  const companyCurrency = activeCompany.default_currency_code ?? "USD";

  const todayIso = new Date().toISOString().slice(0, 10);
  const horizon = new Date();
  horizon.setUTCDate(horizon.getUTCDate() + CERTIFICATE_HORIZON_DAYS);
  const horizonIso = horizon.toISOString().slice(0, 10);

  const [
    { data: sessions },
    { data: courses },
    { data: providers },
    { data: skills },
    { data: courseSkills },
    { data: budgets },
    { data: departments },
    { data: employees },
    { data: plans },
    { data: skillCertificates },
  ] = await Promise.all([
    supabase
      .from("training_sessions")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("starts_at", { ascending: true })
      .limit(300),
    supabase
      .from("training_courses")
      .select("*")
      .or(scopeFilter)
      .order("code")
      .limit(300),
    supabase
      .from("training_providers")
      .select("*")
      .or(scopeFilter)
      .order("name")
      .limit(200),
    supabase
      .from("skills")
      .select("id, company_id, code, name, is_archived")
      .or(scopeFilter)
      .order("name")
      .limit(500),
    supabase.from("training_course_skills").select("*").limit(1000),
    // RLS on training_budgets requires training.manage to read as well as
    // write, so this comes back empty for everybody else. That is handled
    // below rather than being papered over with zeroes.
    supabase
      .from("training_budgets")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("financial_year", { ascending: false })
      .limit(200),
    supabase
      .from("departments")
      .select("id, name, code")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("company_id", activeCompany.id)
      .eq("record_status", "active")
      .order("surname")
      .order("first_name")
      .limit(1000),
    supabase
      .from("training_plans")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("employee_skills")
      .select("id, employee_id, skill_id, certificate_number, expires_on")
      .eq("company_id", activeCompany.id)
      .not("expires_on", "is", null)
      .lte("expires_on", horizonIso)
      .order("expires_on")
      .limit(300),
  ]);

  const sessionRows = sessions ?? [];
  const courseRows = courses ?? [];
  const providerRows = providers ?? [];
  const skillRows = skills ?? [];
  const courseSkillRows = courseSkills ?? [];
  const budgetRows = budgets ?? [];
  const departmentRows = departments ?? [];
  const employeeRows = employees ?? [];
  const planRows = plans ?? [];
  const skillCertificateRows = skillCertificates ?? [];

  const sessionIds = sessionRows.map((session) => session.id);
  const planIds = planRows.map((plan) => plan.id);

  const [{ data: enrolments }, { data: planItems }] = await Promise.all([
    sessionIds.length > 0
      ? supabase
          .from("training_enrolments")
          .select("*")
          .in("session_id", sessionIds)
          .limit(2000)
      : Promise.resolve({ data: [] as never[] }),
    planIds.length > 0
      ? supabase
          .from("training_plan_items")
          .select("*")
          .in("plan_id", planIds)
          .order("created_at")
          .limit(1000)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  const enrolmentRows = enrolments ?? [];
  const planItemRows = planItems ?? [];

  const courseById = new Map(courseRows.map((course) => [course.id, course]));
  const providerById = new Map(providerRows.map((provider) => [provider.id, provider]));
  const skillById = new Map(skillRows.map((skill) => [skill.id, skill]));
  const departmentById = new Map(departmentRows.map((d) => [d.id, d]));
  const sessionById = new Map(sessionRows.map((session) => [session.id, session]));
  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );

  /** Places taken follows the same statuses the SQL capacity guard counts. */
  const takenBySession = new Map<string, number>();
  for (const enrolment of enrolmentRows) {
    if (!takesPlace(enrolment.status)) continue;
    takenBySession.set(
      enrolment.session_id,
      (takenBySession.get(enrolment.session_id) ?? 0) + 1,
    );
  }

  const nowMs = new Date().getTime();
  const upcoming = sessionRows.filter(
    (session) =>
      new Date(session.starts_at).getTime() >= nowMs &&
      session.status !== "cancelled" &&
      session.status !== "completed",
  );

  const awaitingConfirmation = enrolmentRows
    .filter((enrolment) => enrolment.status === "nominated" || enrolment.status === "waitlisted")
    .sort((a, b) => a.nominated_at.localeCompare(b.nominated_at));

  // Certificates come from two places that hold the same fact: the enrolment
  // that produced them, and the skill record the trigger wrote. They are merged
  // on employee + number + date so one certificate is listed once.
  interface CertificateRow {
    key: string;
    employeeId: string;
    subject: string;
    certificateNumber: string | null;
    expiresOn: string;
    source: string;
  }
  const certificates = new Map<string, CertificateRow>();
  for (const enrolment of enrolmentRows) {
    if (!enrolment.certificate_expires_on) continue;
    if (enrolment.certificate_expires_on > horizonIso) continue;
    const session = sessionById.get(enrolment.session_id);
    const course = session ? courseById.get(session.course_id) : undefined;
    const key = `${enrolment.employee_id}|${enrolment.certificate_number ?? ""}|${enrolment.certificate_expires_on}`;
    certificates.set(key, {
      key,
      employeeId: enrolment.employee_id,
      subject: course ? `${course.code} — ${course.title}` : "Course certificate",
      certificateNumber: enrolment.certificate_number,
      expiresOn: enrolment.certificate_expires_on,
      source: "Course",
    });
  }
  for (const record of skillCertificateRows) {
    if (!record.expires_on) continue;
    const key = `${record.employee_id}|${record.certificate_number ?? ""}|${record.expires_on}`;
    if (certificates.has(key)) continue;
    const skill = skillById.get(record.skill_id);
    certificates.set(key, {
      key,
      employeeId: record.employee_id,
      subject: skill ? skill.name : "Skill certificate",
      certificateNumber: record.certificate_number,
      expiresOn: record.expires_on,
      source: "Skill record",
    });
  }
  const certificateRows = [...certificates.values()].sort((a, b) =>
    a.expiresOn.localeCompare(b.expiresOn),
  );

  const placesRemaining = upcoming.reduce((total, session) => {
    if (session.max_participants === null) return total;
    return total + Math.max(session.max_participants - (takenBySession.get(session.id) ?? 0), 0);
  }, 0);

  const linksByCourse = new Map<string, CourseSkillLink[]>();
  for (const link of courseSkillRows) {
    const skill = skillById.get(link.skill_id);
    if (!skill) continue;
    const list = linksByCourse.get(link.course_id) ?? [];
    list.push({
      id: link.id,
      skillId: link.skill_id,
      skillName: skill.name,
      targetLevel: link.target_level,
    });
    linksByCourse.set(link.course_id, list);
  }

  const itemsByPlan = new Map<string, typeof planItemRows>();
  for (const item of planItemRows) {
    const list = itemsByPlan.get(item.plan_id) ?? [];
    list.push(item);
    itemsByPlan.set(item.plan_id, list);
  }

  const sessionsByBudget = new Map<string, number>();
  for (const session of sessionRows) {
    if (!session.budget_id) continue;
    sessionsByBudget.set(session.budget_id, (sessionsByBudget.get(session.budget_id) ?? 0) + 1);
  }

  // Options for the dialogs -------------------------------------------------
  const courseOptions: Option[] = courseRows
    .filter((course) => !course.is_archived)
    .map((course) => ({ id: course.id, label: `${course.code} — ${course.title}` }));
  const providerOptions: Option[] = providerRows
    .filter((provider) => !provider.is_archived)
    .map((provider) => ({ id: provider.id, label: provider.name }));
  const skillOptions: Option[] = skillRows
    .filter((skill) => !skill.is_archived)
    .map((skill) => ({
      id: skill.id,
      label: skill.code ? `${skill.code} — ${skill.name}` : skill.name,
    }));
  const departmentOptions: Option[] = departmentRows.map((department) => ({
    id: department.id,
    label: `${department.code} — ${department.name}`,
  }));
  const employeeOptions: Option[] = employeeRows.map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)} (${employee.employee_number ?? "no number"})`,
  }));
  const budgetOptions: Option[] = budgetRows.map((budget) => ({
    id: budget.id,
    label: `${budget.financial_year} · ${
      budget.department_id
        ? (departmentById.get(budget.department_id)?.name ?? "Department")
        : "Company-wide"
    }`,
  }));

  return (
    <div>
      <PageHeader
        title="Training & skills"
        description={`Sessions, enrolments, certificates, and training budgets for ${activeCompany.name}.`}
      >
        <Button asChild variant="outline" size="sm">
          <Link href="/training/skills">
            <GraduationCap className="size-4" aria-hidden />
            Skills matrix
          </Link>
        </Button>
        {canManage ? (
          <ScheduleSessionDialog
            companyId={activeCompany.id}
            courses={courseOptions}
            providers={providerOptions}
            budgets={budgetOptions}
            defaultCurrency={companyCurrency}
          />
        ) : null}
      </PageHeader>

      <dl className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Upcoming sessions" value={String(upcoming.length)} />
        <Stat
          label="Places remaining"
          value={String(placesRemaining)}
          hint="Across upcoming sessions that state a limit"
        />
        <Stat
          label="Awaiting confirmation"
          value={String(awaitingConfirmation.length)}
          hint="Nominated or waitlisted"
        />
        <Stat
          label="Certificates expiring"
          value={String(certificateRows.length)}
          hint={`Within ${CERTIFICATE_HORIZON_DAYS} days`}
        />
      </dl>

      <div className="grid gap-6">
        {/* (a) Upcoming sessions */}
        <SectionCard
          title="Upcoming sessions"
          description="Scheduled deliveries, with the places still available on each. A session that states a limit cannot be over-filled — the database refuses the enrolment."
        >
          {upcoming.length === 0 ? (
            <EmptyState
              title="No upcoming sessions"
              description={
                canManage
                  ? "Nothing is scheduled. Schedule a session against a course to start nominating people."
                  : "Nothing is scheduled for this company at the moment."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Course</TableHead>
                    <TableHead>Starts</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Provider</TableHead>
                    <TableHead className="text-right">Places</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-20 text-right">Open</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {upcoming.map((session) => {
                    const course = courseById.get(session.course_id);
                    const taken = takenBySession.get(session.id) ?? 0;
                    const status = sessionStatusStyle(session.status);
                    const remaining =
                      session.max_participants === null
                        ? null
                        : Math.max(session.max_participants - taken, 0);
                    return (
                      <TableRow key={session.id}>
                        <TableCell className="font-medium">
                          <Link
                            href={`/training/sessions/${session.id}`}
                            className="underline-offset-4 hover:underline"
                          >
                            {course ? course.title : "Course not visible"}
                          </Link>
                          <span className="block font-mono text-xs text-muted-foreground">
                            {session.reference ?? course?.code ?? "—"}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDateTime(session.starts_at)}
                          {session.ends_at ? (
                            <span className="block text-xs text-muted-foreground">
                              to {formatDateTime(session.ends_at)}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>{session.location ?? "—"}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {session.provider_id
                            ? (providerById.get(session.provider_id)?.name ?? "—")
                            : "In-house"}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {remaining === null ? (
                            <span className="text-muted-foreground">No limit</span>
                          ) : (
                            <>
                              <span
                                className={
                                  remaining === 0 ? "font-medium text-destructive" : "font-medium"
                                }
                              >
                                {remaining}
                              </span>
                              <span className="text-muted-foreground">
                                {" "}
                                of {session.max_participants}
                              </span>
                            </>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild variant="outline" size="xs">
                            <Link href={`/training/sessions/${session.id}`}>Open</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (b) Enrolments awaiting confirmation */}
        <SectionCard
          title="Awaiting confirmation"
          description="Nominations that have not yet been confirmed, and anyone on a waitlist. Confirming a waitlisted place re-checks capacity, so it can still be refused."
        >
          {awaitingConfirmation.length === 0 ? (
            <EmptyState
              title="Nothing waiting"
              description="Every nomination has been confirmed or resolved."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Session</TableHead>
                    <TableHead>Starts</TableHead>
                    <TableHead>Nominated</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage ? <TableHead className="text-right">Decide</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {awaitingConfirmation.map((enrolment) => {
                    const session = sessionById.get(enrolment.session_id);
                    const course = session ? courseById.get(session.course_id) : undefined;
                    const status = enrolmentStatusStyle(enrolment.status);
                    const name = employeeNameById.get(enrolment.employee_id) ?? null;
                    return (
                      <TableRow key={enrolment.id}>
                        <TableCell className="font-medium">
                          <RestrictedName name={name} />
                        </TableCell>
                        <TableCell>
                          {session ? (
                            <Link
                              href={`/training/sessions/${session.id}`}
                              className="underline-offset-4 hover:underline"
                            >
                              {course ? course.title : "Session"}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {session ? formatDateTime(session.starts_at) : "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDateTime(enrolment.nominated_at)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                        </TableCell>
                        {canManage ? (
                          <TableCell>
                            <div className="flex justify-end gap-2">
                              <ConfirmEnrolmentButton
                                enrolmentId={enrolment.id}
                                employeeName={name ?? "This employee"}
                              />
                              <WithdrawEnrolmentDialog
                                enrolmentId={enrolment.id}
                                employeeName={name ?? "this employee"}
                              />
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
        </SectionCard>

        {/* (c) Certificates expiring */}
        <SectionCard
          title={`Certificates expiring within ${CERTIFICATE_HORIZON_DAYS} days`}
          description="Certificates already lapsed are listed first. A lapsed certificate on a mandatory skill shows as expired in the skills matrix, which is a different problem from never having held it."
        >
          {certificateRows.length === 0 ? (
            <EmptyState
              title="Nothing expiring"
              description={`No recorded certificate expires in the next ${CERTIFICATE_HORIZON_DAYS} days.`}
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Certificate for</TableHead>
                    <TableHead>Number</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead>Source</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {certificateRows.map((certificate) => {
                    const days = daysUntil(certificate.expiresOn);
                    const lapsed = days !== null && days < 0;
                    return (
                      <TableRow
                        key={certificate.key}
                        className={lapsed ? "bg-destructive/10" : undefined}
                      >
                        <TableCell className="font-medium">
                          <RestrictedName
                            name={employeeNameById.get(certificate.employeeId) ?? null}
                          />
                        </TableCell>
                        <TableCell>{certificate.subject}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {certificate.certificateNumber ?? "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(certificate.expiresOn)}
                          <span
                            className={
                              lapsed
                                ? "block text-xs font-medium text-destructive"
                                : "block text-xs text-muted-foreground"
                            }
                          >
                            {days === null
                              ? ""
                              : lapsed
                                ? `Lapsed ${plural(Math.abs(days), "day")} ago`
                                : `In ${plural(days, "day")}`}
                          </span>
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
        </SectionCard>

        {/* (d) Budgets */}
        <SectionCard
          title="Budget usage by department"
          description="Committed is money promised to booked sessions; spent is money already paid. Both are recorded deliberately — nothing here infers a figure from session costs."
          action={
            canManage ? (
              <BudgetDialog
                companyId={activeCompany.id}
                departments={departmentOptions}
                defaultCurrency={companyCurrency}
              />
            ) : undefined
          }
        >
          {!canManage ? (
            <div
              role="note"
              className="flex items-start gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm"
            >
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
              <p>
                Training budget figures are restricted to holders of{" "}
                <span className="font-mono text-xs">training.manage</span>, and the
                database returns nothing here for your account. This is not an
                empty budget — it is a budget you are not shown.
              </p>
            </div>
          ) : budgetRows.length === 0 ? (
            <EmptyState
              title="No budgets recorded"
              description="Add a budget per department, or one company-wide budget, for each financial year."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Department</TableHead>
                    <TableHead className="text-right">Year</TableHead>
                    <TableHead className="text-right">Budget</TableHead>
                    <TableHead className="text-right">Committed</TableHead>
                    <TableHead className="text-right">Spent</TableHead>
                    <TableHead className="text-right">Remaining</TableHead>
                    <TableHead className="text-right">Sessions</TableHead>
                    <TableHead className="w-20 text-right">Edit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {budgetRows.map((budget) => {
                    const amount = Number(budget.budget_amount);
                    const committed = Number(budget.committed_amount);
                    const spent = Number(budget.spent_amount);
                    const remaining = amount - committed - spent;
                    const overCommitted = remaining < 0;
                    const label = budget.department_id
                      ? (departmentById.get(budget.department_id)?.name ?? "Department")
                      : "Company-wide";
                    return (
                      <TableRow key={budget.id}>
                        <TableCell className="font-medium">
                          {label}
                          {budget.notes ? (
                            <span className="block text-xs text-muted-foreground">
                              {budget.notes}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {budget.financial_year}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {formatMoney(amount, budget.currency_code)}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {formatMoney(committed, budget.currency_code)}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {formatMoney(spent, budget.currency_code)}
                        </TableCell>
                        <TableCell
                          className={
                            overCommitted
                              ? "text-right font-medium whitespace-nowrap tabular-nums text-destructive"
                              : "text-right whitespace-nowrap tabular-nums"
                          }
                        >
                          {formatMoney(remaining, budget.currency_code)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {sessionsByBudget.get(budget.id) ?? 0}
                        </TableCell>
                        <TableCell className="text-right">
                          <BudgetDialog
                            companyId={activeCompany.id}
                            departments={departmentOptions}
                            defaultCurrency={companyCurrency}
                            budget={{
                              id: budget.id,
                              label: `${label} ${budget.financial_year}`,
                              budget_amount: budget.budget_amount,
                              committed_amount: budget.committed_amount,
                              spent_amount: budget.spent_amount,
                              notes: budget.notes,
                            }}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (e) Training plans */}
        <SectionCard
          title="Training plans"
          description="What development is intended and why, before anything is booked. A plan is approved or rejected as a whole, with the reason recorded."
          action={
            canManage ? (
              <NewPlanDialog
                companyId={activeCompany.id}
                employees={employeeOptions}
                departments={departmentOptions}
                defaultCurrency={companyCurrency}
              />
            ) : undefined
          }
        >
          {planRows.length === 0 ? (
            <EmptyState
              title="No training plans"
              description={
                canManage
                  ? "Create a plan from a skill gap, a review outcome, or a statutory requirement."
                  : "No training plans have been recorded for this company."
              }
            />
          ) : (
            <div className="grid gap-4">
              {planRows.map((plan) => {
                const items = itemsByPlan.get(plan.id) ?? [];
                const status = planStatusStyle(plan.status);
                const decidable = plan.status === "draft" || plan.status === "submitted";
                return (
                  <div key={plan.id} className="rounded-lg border">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold">
                          {plan.title}
                          <Badge
                            variant={status.variant}
                            className={`ml-2 ${status.className ?? ""}`}
                          >
                            {status.label}
                          </Badge>
                        </h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {plan.financial_year} · {titleise(plan.source)} ·{" "}
                          {plan.employee_id
                            ? (employeeNameById.get(plan.employee_id) ?? "Individual plan")
                            : plan.department_id
                              ? (departmentById.get(plan.department_id)?.name ?? "Department plan")
                              : "Company-wide"}
                          {plan.estimated_cost === null
                            ? ""
                            : ` · estimated ${formatMoney(plan.estimated_cost, plan.currency_code)}`}
                        </p>
                        {plan.rationale ? (
                          <p className="mt-1 text-sm text-muted-foreground">{plan.rationale}</p>
                        ) : null}
                        {plan.decision_note ? (
                          <p className="mt-1 text-sm">
                            <span className="font-medium">Decision:</span> {plan.decision_note}
                          </p>
                        ) : null}
                      </div>
                      {canManage ? (
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {decidable ? (
                            <AddPlanItemDialog
                              planId={plan.id}
                              planTitle={plan.title}
                              courses={courseOptions}
                              skills={skillOptions}
                            />
                          ) : null}
                          {decidable ? (
                            <PlanDecisionButtons planId={plan.id} planTitle={plan.title} />
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    {items.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-muted-foreground">
                        No items on this plan yet.
                      </p>
                    ) : (
                      <ul className="divide-y">
                        {items.map((item) => {
                          const course = item.course_id
                            ? courseById.get(item.course_id)
                            : undefined;
                          const skill = item.skill_id ? skillById.get(item.skill_id) : undefined;
                          return (
                            <li
                              key={item.id}
                              className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2 text-sm"
                            >
                              <span>
                                {course ? `${course.code} — ${course.title}` : null}
                                {course && skill ? " · " : null}
                                {skill ? `Skill: ${skill.name}` : null}
                                {!course && !skill ? (item.description ?? "Item") : null}
                                {(course || skill) && item.description ? (
                                  <span className="block text-xs text-muted-foreground">
                                    {item.description}
                                  </span>
                                ) : null}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {titleise(item.priority)}
                                {item.target_quarter ? ` · ${item.target_quarter}` : ""}
                                {item.estimated_cost === null
                                  ? ""
                                  : ` · ${formatMoney(item.estimated_cost, plan.currency_code)}`}
                                {" · "}
                                {titleise(item.status)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        {/* (f) Courses */}
        <SectionCard
          title="Courses"
          description="What can be delivered, and the skills a pass evidences. Linking a course to a skill is what lets a recorded pass raise the skills matrix."
          action={
            canManage ? (
              <CourseDialog
                companyId={activeCompany.id}
                companyName={activeCompany.name}
                defaultCurrency={companyCurrency}
                providers={providerOptions}
              />
            ) : undefined
          }
        >
          {courseRows.length === 0 ? (
            <EmptyState
              title="No courses"
              description={
                canManage
                  ? "Add the courses this business runs or buys in before scheduling a session."
                  : "No courses are visible to your account."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Title</TableHead>
                    <TableHead>Delivery</TableHead>
                    <TableHead>Provider</TableHead>
                    <TableHead className="text-right">Hours</TableHead>
                    <TableHead className="text-right">Cost each</TableHead>
                    <TableHead>Certificate</TableHead>
                    <TableHead>Scope</TableHead>
                    {canManage ? <TableHead className="text-right">Manage</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {courseRows.map((course) => (
                    <TableRow key={course.id}>
                      <TableCell className="font-mono text-xs">{course.code}</TableCell>
                      <TableCell className="font-medium">
                        {course.title}
                        {course.is_mandatory ? (
                          <Badge variant="secondary" className="ml-2">
                            Mandatory
                          </Badge>
                        ) : null}
                        {course.is_archived ? (
                          <Badge variant="outline" className="ml-2">
                            Archived
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>{titleise(course.delivery_mode)}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {course.provider_id
                          ? (providerById.get(course.provider_id)?.name ?? "—")
                          : "In-house"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatLevel(course.duration_hours)}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">
                        {formatMoney(course.cost_per_participant, course.currency_code)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {course.is_certifiable
                          ? course.certificate_valid_months
                            ? `${course.certificate_valid_months} months`
                            : "No expiry"
                          : "None"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {course.company_id ? activeCompany.name : "Group"}
                      </TableCell>
                      {canManage ? (
                        <TableCell>
                          <div className="flex justify-end gap-2">
                            <ManageCourseSkillsDialog
                              courseId={course.id}
                              courseLabel={`${course.code} — ${course.title}`}
                              skills={skillOptions}
                              links={linksByCourse.get(course.id) ?? []}
                            />
                            <CourseDialog
                              companyId={activeCompany.id}
                              companyName={activeCompany.name}
                              defaultCurrency={companyCurrency}
                              providers={providerOptions}
                              course={{
                                id: course.id,
                                code: course.code,
                                title: course.title,
                                description: course.description,
                                provider_id: course.provider_id,
                                delivery_mode: course.delivery_mode,
                                duration_hours: course.duration_hours,
                                cost_per_participant: course.cost_per_participant,
                                currency_code: course.currency_code,
                                is_certifiable: course.is_certifiable,
                                certificate_valid_months: course.certificate_valid_months,
                                is_mandatory: course.is_mandatory,
                                is_archived: course.is_archived,
                              }}
                            />
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (g) Providers */}
        <SectionCard
          title="Training providers"
          description="Who delivers the training. Accreditation is recorded because it decides whether a certificate is recognised outside this business."
          action={
            canManage ? (
              <ProviderDialog
                companyId={activeCompany.id}
                companyName={activeCompany.name}
              />
            ) : undefined
          }
        >
          {providerRows.length === 0 ? (
            <EmptyState
              title="No providers"
              description={
                canManage
                  ? "Add the external providers this business uses. Courses may also be delivered in-house with no provider."
                  : "No providers are visible to your account."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Accredited</TableHead>
                    <TableHead>Scope</TableHead>
                    {canManage ? <TableHead className="w-20 text-right">Edit</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {providerRows.map((provider) => (
                    <TableRow key={provider.id}>
                      <TableCell className="font-medium">
                        {provider.name}
                        {provider.is_archived ? (
                          <Badge variant="outline" className="ml-2">
                            Archived
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {provider.contact_name ?? "—"}
                        {provider.contact_email ? (
                          <span className="block text-xs">{provider.contact_email}</span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {provider.is_accredited ? (
                          <Badge variant="secondary">
                            {provider.accreditation_body ?? "Accredited"}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">Not recorded</span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {provider.company_id ? activeCompany.name : "Group"}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          <ProviderDialog
                            companyId={activeCompany.id}
                            companyName={activeCompany.name}
                            provider={{
                              id: provider.id,
                              name: provider.name,
                              contact_name: provider.contact_name,
                              contact_email: provider.contact_email,
                              contact_phone: provider.contact_phone,
                              is_accredited: provider.is_accredited,
                              accreditation_body: provider.accreditation_body,
                              notes: provider.notes,
                              is_archived: provider.is_archived,
                            }}
                          />
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Figures on this page are as at {formatDate(todayIso)}.
      </p>
    </div>
  );
}
