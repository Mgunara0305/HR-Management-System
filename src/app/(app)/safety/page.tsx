import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, HardHat, Megaphone } from "lucide-react";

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
  INSPECTION_HORIZON_DAYS,
  OPEN_INCIDENT_STATUSES,
  STATISTICS_WINDOW_DAYS,
  actionStatusStyle,
  controlLevelStyle,
  controlRank,
  daysUntil,
  formatDate,
  formatDateTime,
  formatStatistic,
  incidentStatusStyle,
  incidentTypeLabel,
  inspectionStatusStyle,
  plural,
  priorityStyle,
  severityStyle,
  titleise,
  todayIso,
} from "./format";

export const metadata: Metadata = { title: "Health & safety" };

/** One row of `hse_statistics`: a measure, its value, and the caveat that goes with it. */
interface StatisticRow {
  measure: string;
  value: number | null;
  note: string | null;
}

const DESCRIPTION =
  "Open incidents, the corrective actions that come out of them, inspections, and the numbers the database keeps on all of it.";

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

/** A name we may show, or an honest statement that we may not. */
function RestrictedName({ name }: { name: string | null }) {
  if (name) return <>{name}</>;
  return (
    <span className="text-muted-foreground italic">Not visible to your account</span>
  );
}

export default async function SafetyPage() {
  const ctx = await requirePermission(PERMISSIONS.SAFETY_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Health & safety" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canReport = ctx.permissions.has(PERMISSIONS.SAFETY_REPORT);
  const supabase = await getServerSupabase();

  const today = todayIso();
  const from = new Date();
  from.setUTCDate(from.getUTCDate() - STATISTICS_WINDOW_DAYS);
  const fromIso = from.toISOString().slice(0, 10);
  const horizon = new Date();
  horizon.setUTCDate(horizon.getUTCDate() + INSPECTION_HORIZON_DAYS);
  const horizonIso = horizon.toISOString().slice(0, 10);

  const [
    { data: statistics, error: statisticsError },
    { data: incidents },
    { data: actions },
    { data: inspections },
    { data: employees },
  ] = await Promise.all([
    // Every figure below comes from here. Nothing on this page recomputes one:
    // the frequency rate needs the hours actually worked, and the caveats that
    // come back with each measure are part of the answer.
    supabase.rpc("hse_statistics", {
      p_company: activeCompany.id,
      p_from: fromIso,
      p_to: today,
    }),
    supabase
      .from("hse_incidents")
      .select("*")
      .eq("company_id", activeCompany.id)
      .in("status", [...OPEN_INCIDENT_STATUSES])
      .order("occurred_at", { ascending: false })
      .limit(200),
    supabase
      .from("hse_actions")
      .select("*")
      .eq("company_id", activeCompany.id)
      .in("status", ["open", "in_progress", "overdue"])
      .order("due_date", { ascending: true, nullsFirst: false })
      .limit(300),
    supabase
      .from("hse_inspections")
      .select("*")
      .eq("company_id", activeCompany.id)
      .in("status", ["scheduled", "overdue"])
      .lte("scheduled_for", horizonIso)
      .order("scheduled_for", { ascending: true })
      .limit(100),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("company_id", activeCompany.id)
      .limit(2000),
  ]);

  // The generator types every returned column as non-null; the function itself
  // returns a null value for the frequency rate when no hours were worked, and
  // a null note for the measures that carry no caveat.
  const statisticRows: StatisticRow[] = statistics ?? [];
  const incidentRows = incidents ?? [];
  const actionRows = actions ?? [];
  const inspectionRows = inspections ?? [];
  const employeeRows = employees ?? [];

  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );

  // A list, not a statistic: the counts on this page all come from the RPC.
  const overdueActions = actionRows.filter(
    (action) =>
      action.status === "overdue" ||
      (action.due_date !== null && action.due_date < today),
  );
  const otherOpenActions = actionRows.filter(
    (action) => !overdueActions.includes(action),
  );

  return (
    <div>
      <PageHeader
        title="Health & safety"
        description={`${DESCRIPTION} ${activeCompany.name}.`}
      >
        {canReport ? (
          <Button asChild>
            <Link href="/safety/report">
              <Megaphone className="size-4" aria-hidden />
              Report a concern
            </Link>
          </Button>
        ) : null}
        <Button asChild variant="outline" size="sm">
          <Link href="/safety/inspections">
            <ClipboardCheck className="size-4" aria-hidden />
            Inspections
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/safety/ppe">
            <HardHat className="size-4" aria-hidden />
            PPE
          </Link>
        </Button>
      </PageHeader>

      <div className="grid gap-6">
        {/* (a) Statistics, straight from hse_statistics */}
        <SectionCard
          title={`Safety statistics — ${formatDate(fromIso)} to ${formatDate(today)}`}
          description="Computed by the database from incidents, injuries and the hours actually worked. The notes are part of the figures, not decoration."
        >
          {statisticsError ? (
            <div
              role="note"
              className="rounded-lg border bg-muted/40 px-4 py-3 text-sm"
            >
              The statistics could not be read for your account
              {statisticsError.message ? `: ${statisticsError.message}` : "."}
            </div>
          ) : statisticRows.length === 0 ? (
            <EmptyState
              title="No figures yet"
              description="Nothing has been recorded for this company in the period."
            />
          ) : (
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {statisticRows.map((statistic) => (
                <div key={statistic.measure} className="rounded-lg border p-3">
                  <dt className="text-xs uppercase text-muted-foreground">
                    {statistic.measure}
                  </dt>
                  <dd className="mt-0.5 text-2xl font-semibold tabular-nums">
                    {formatStatistic(statistic.value)}
                    {statistic.value === null ? (
                      <span className="ml-2 align-middle text-xs font-normal text-muted-foreground">
                        not calculable
                      </span>
                    ) : null}
                  </dd>
                  {statistic.note ? (
                    <p className="mt-1 text-xs text-muted-foreground">{statistic.note}</p>
                  ) : null}
                </div>
              ))}
            </dl>
          )}
        </SectionCard>

        {/* (b) Open incidents */}
        <SectionCard
          title="Open incidents"
          description="Everything reported and not yet closed. An incident describes what happened to a system; it is not a record of what somebody did wrong."
        >
          {incidentRows.length === 0 ? (
            <EmptyState
              title="Nothing open"
              description="Every incident reported for this company has been closed."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference</TableHead>
                    <TableHead>What happened</TableHead>
                    <TableHead>Occurred</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead>Reported by</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-20 text-right">Open</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {incidentRows.map((incident) => {
                    const status = incidentStatusStyle(incident.status);
                    const severity = severityStyle(incident.severity);
                    return (
                      <TableRow key={incident.id}>
                        <TableCell className="font-mono text-xs">
                          <Link
                            href={`/safety/incidents/${incident.id}`}
                            className="underline-offset-4 hover:underline"
                          >
                            {incident.reference ?? "No reference"}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-md">
                          <span className="font-medium">
                            {incidentTypeLabel(incident.incident_type)}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {incident.location_detail}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDateTime(incident.occurred_at)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={severity.variant} className={severity.className}>
                            {severity.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {incident.is_anonymous_report ? (
                            <span className="italic">Reported anonymously</span>
                          ) : incident.reported_by_employee_id ? (
                            <RestrictedName
                              name={
                                employeeNameById.get(incident.reported_by_employee_id) ??
                                null
                              }
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild variant="outline" size="xs">
                            <Link href={`/safety/incidents/${incident.id}`}>Open</Link>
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

        {/* (c) Overdue corrective actions */}
        <SectionCard
          title="Overdue corrective actions"
          description="Past their due date and still outstanding. An incident cannot be closed while any of these remain, which is the point of them."
        >
          {overdueActions.length === 0 ? (
            <EmptyState
              title="Nothing overdue"
              description={
                otherOpenActions.length > 0
                  ? `${plural(otherOpenActions.length, "corrective action")} outstanding, none of them past their date.`
                  : "No corrective actions are outstanding for this company."
              }
            />
          ) : (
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
                    <TableHead className="w-24 text-right">From</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...overdueActions]
                    .sort((a, b) => controlRank(a.control_level) - controlRank(b.control_level))
                    .map((action) => {
                      const status = actionStatusStyle(action.status);
                      const priority = priorityStyle(action.priority);
                      const control = controlLevelStyle(action.control_level);
                      const days = daysUntil(action.due_date);
                      return (
                        <TableRow key={action.id} className="bg-destructive/10">
                          <TableCell className="max-w-md">
                            <span className="font-medium">{action.action}</span>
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
                            {days !== null && days < 0 ? (
                              <span className="block text-xs font-medium text-destructive">
                                {plural(Math.abs(days), "day")} late
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <Badge variant={priority.variant} className={priority.className}>
                              {priority.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={status.variant} className={status.className}>
                              {status.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {action.incident_id ? (
                              <Button asChild variant="outline" size="xs">
                                <Link href={`/safety/incidents/${action.incident_id}`}>
                                  Incident
                                </Link>
                              </Button>
                            ) : action.inspection_id ? (
                              <Button asChild variant="outline" size="xs">
                                <Link href="/safety/inspections">Inspection</Link>
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (d) Upcoming inspections */}
        <SectionCard
          title={`Inspections due in the next ${INSPECTION_HORIZON_DAYS} days`}
          description="Scheduled and not yet carried out. Anything already past its date is listed first and marked."
          action={
            <Button asChild variant="outline" size="xs">
              <Link href="/safety/inspections">All inspections</Link>
            </Button>
          }
        >
          {inspectionRows.length === 0 ? (
            <EmptyState
              title="Nothing scheduled"
              description={`No inspection is due in the next ${INSPECTION_HORIZON_DAYS} days.`}
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Area</TableHead>
                    <TableHead>Due</TableHead>
                    <TableHead>Inspector</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inspectionRows.map((inspection) => {
                    const status = inspectionStatusStyle(inspection.status);
                    const days = daysUntil(inspection.scheduled_for);
                    const late = days !== null && days < 0;
                    return (
                      <TableRow
                        key={inspection.id}
                        className={late ? "bg-destructive/10" : undefined}
                      >
                        <TableCell className="font-mono text-xs">
                          <Link
                            href="/safety/inspections"
                            className="underline-offset-4 hover:underline"
                          >
                            {inspection.reference ?? "No reference"}
                          </Link>
                        </TableCell>
                        <TableCell>{titleise(inspection.inspection_type)}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {inspection.area ?? "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(inspection.scheduled_for)}
                          {days !== null ? (
                            <span
                              className={
                                late
                                  ? "block text-xs font-medium text-destructive"
                                  : "block text-xs text-muted-foreground"
                              }
                            >
                              {late
                                ? `${plural(Math.abs(days), "day")} late`
                                : `in ${plural(days, "day")}`}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          {inspection.inspector_employee_id ? (
                            <RestrictedName
                              name={
                                employeeNameById.get(inspection.inspector_employee_id) ??
                                null
                              }
                            />
                          ) : (
                            <span className="text-muted-foreground">
                              {inspection.external_inspector ?? "Not assigned"}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Figures on this page are as at {formatDate(today)}.
      </p>
    </div>
  );
}
