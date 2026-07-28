import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, Megaphone, ShieldAlert } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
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
  PPE_REPLACEMENT_HORIZON_DAYS,
  actionStatusStyle,
  controlLevelStyle,
  daysUntil,
  formatDate,
  formatDateTime,
  isOutstanding,
  plural,
  ppeStatusStyle,
  priorityStyle,
  returnToWorkStatusStyle,
} from "@/app/(app)/safety/format";
import {
  AcknowledgePpeButton,
  CompleteActionDialog,
} from "@/app/(app)/safety/safety-forms";

export const metadata: Metadata = { title: "My safety" };

const DESCRIPTION =
  "The protective equipment issued to you, anything agreed about your return to work, and the quickest way to report a concern.";

/**
 * The employee's own view of health and safety.
 *
 * The reporting link is the first thing on the page and stays visible whatever
 * else is empty: everything else here is a record, but reporting is the thing
 * that actually prevents the next incident.
 */
export default async function MySafetyPage() {
  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();

  const canReport = ctx.permissions.has(PERMISSIONS.SAFETY_REPORT);
  const canReadSafety = ctx.permissions.has(PERMISSIONS.SAFETY_READ);
  // Supervisors and line managers carry out inspections but hold no
  // `safety.read`, so the sidebar's single Health & safety entry never appears
  // for them. This is where they pick the inspection sheet up.
  const canInspect = ctx.permissions.has(PERMISSIONS.SAFETY_INSPECT);
  const { data: employeeId } = await supabase.rpc("current_employee_id");

  const reportCallout = (
    <Card className="mb-6 border-sky-300 bg-sky-50 dark:border-sky-900 dark:bg-sky-950">
      <CardHeader>
        <CardTitle>Seen something unsafe?</CardTitle>
        <CardDescription>
          Report it, including anything that nearly went wrong. A near miss costs
          nothing to report and is the cheapest warning a business ever gets. You can
          report without giving your name.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2">
        {canReport ? (
          <Button asChild size="lg">
            <Link href="/safety/report">
              <Megaphone className="size-4" aria-hidden />
              Report a safety concern
            </Link>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            Your account does not hold{" "}
            <span className="font-mono text-xs">safety.report</span>, so the reporting
            form is not available to it. Tell your supervisor or the safety team
            directly.
          </p>
        )}
        {canInspect || canReadSafety ? (
          <Button asChild variant="outline">
            <Link href="/safety/inspections">
              <ClipboardCheck className="size-4" aria-hidden />
              Safety inspections
            </Link>
          </Button>
        ) : null}
        {canReadSafety ? (
          <Button asChild variant="outline">
            <Link href="/safety">Safety register</Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );

  if (!employeeId) {
    return (
      <div>
        <PageHeader title="My safety" description={DESCRIPTION} />
        {reportCallout}
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account, so there is no PPE or return-to-work information to show."
        />
      </div>
    );
  }

  const [{ data: issues }, { data: plans }, { data: actions }, { data: types }] =
    await Promise.all([
      supabase
        .from("ppe_issues")
        .select("*")
        .eq("employee_id", employeeId)
        .order("issued_on", { ascending: false })
        .limit(200),
      supabase
        .from("return_to_work")
        .select("*")
        .eq("employee_id", employeeId)
        .order("absence_start", { ascending: false })
        .limit(50),
      supabase
        .from("hse_actions")
        .select("*")
        .eq("owner_employee_id", employeeId)
        .in("status", ["open", "in_progress", "overdue"])
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(100),
      supabase.from("ppe_types").select("id, name, code, requires_fit_test").limit(300),
    ]);

  const issueRows = issues ?? [];
  const planRows = plans ?? [];
  const actionRows = actions ?? [];
  const typeById = new Map((types ?? []).map((type) => [type.id, type]));

  const current = issueRows.filter((issue) => issue.status === "issued");
  const past = issueRows.filter((issue) => issue.status !== "issued");
  const livePlan = planRows.find((plan) => plan.status !== "closed") ?? null;

  return (
    <div>
      <PageHeader title="My safety" description={DESCRIPTION} />

      {reportCallout}

      <div className="grid gap-6">
        {/* (a) PPE issued to me */}
        <Card>
          <CardHeader>
            <CardTitle>Protective equipment issued to you</CardTitle>
            <CardDescription>
              Confirm each item once you have it. If something is worn out, damaged or
              lost, say so before its replacement date rather than after — PPE that has
              stopped working looks exactly like PPE that still works.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {current.length === 0 ? (
              <EmptyState
                title="Nothing on issue"
                description="No protective equipment is recorded as issued to you at the moment."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Issued</TableHead>
                      <TableHead>Size / serial</TableHead>
                      <TableHead>Replacement due</TableHead>
                      <TableHead>Confirmed</TableHead>
                      <TableHead className="text-right">Confirm</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {current.map((issue) => {
                      const type = typeById.get(issue.ppe_type_id);
                      const name = type ? type.name : "Item";
                      const days = daysUntil(issue.replacement_due);
                      const overdue = days !== null && days < 0;
                      const soon =
                        days !== null && days >= 0 && days <= PPE_REPLACEMENT_HORIZON_DAYS;
                      return (
                        <TableRow
                          key={issue.id}
                          className={overdue ? "bg-destructive/10" : undefined}
                        >
                          <TableCell className="font-medium">
                            {name}
                            {issue.quantity > 1 ? (
                              <span className="block text-xs text-muted-foreground">
                                ×{issue.quantity}
                              </span>
                            ) : null}
                            {type?.requires_fit_test ? (
                              <span className="block text-xs text-muted-foreground">
                                {issue.fit_tested_on
                                  ? `Fit tested ${formatDate(issue.fit_tested_on)}`
                                  : "Needs a fit test — not yet recorded"}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDate(issue.issued_on)}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {issue.size ?? "—"}
                            {issue.serial_number ? (
                              <span className="block font-mono text-xs">
                                {issue.serial_number}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {formatDate(issue.replacement_due)}
                            {days !== null ? (
                              <span
                                className={
                                  overdue
                                    ? "block text-xs font-medium text-destructive"
                                    : soon
                                      ? "block text-xs font-medium text-amber-700 dark:text-amber-300"
                                      : "block text-xs text-muted-foreground"
                                }
                              >
                                {overdue
                                  ? `${plural(Math.abs(days), "day")} overdue — ask for a replacement`
                                  : `in ${plural(days, "day")}`}
                              </span>
                            ) : (
                              <span className="block text-xs text-muted-foreground">
                                No replacement interval set for this item
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {issue.employee_acknowledged_at ? (
                              formatDateTime(issue.employee_acknowledged_at)
                            ) : (
                              <span className="italic">Not yet</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {issue.employee_acknowledged_at ? (
                              <span className="text-xs text-muted-foreground">
                                Confirmed
                              </span>
                            ) : (
                              <AcknowledgePpeButton issueId={issue.id} itemLabel={name} />
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {past.length > 0 ? (
              <div className="mt-4 overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Previously issued</TableHead>
                      <TableHead>Issued</TableHead>
                      <TableHead>Back in</TableHead>
                      <TableHead>Outcome</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {past.map((issue) => {
                      const type = typeById.get(issue.ppe_type_id);
                      const status = ppeStatusStyle(issue.status);
                      return (
                        <TableRow key={issue.id}>
                          <TableCell>{type ? type.name : "Item"}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDate(issue.issued_on)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDate(issue.returned_on)}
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
            ) : null}
          </CardContent>
        </Card>

        {/* (b) Return to work */}
        <Card>
          <CardHeader>
            <CardTitle>Your return to work</CardTitle>
            <CardDescription>
              What has been agreed about coming back after time off through injury or
              illness. Your manager can see the restrictions and adjustments because
              they have to act on them; the medical detail behind them stays with the
              people who need it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {planRows.length === 0 ? (
              <EmptyState
                title="No return-to-work plan"
                description="Nothing has been recorded for you, which normally means you have not been off work through injury or illness."
              />
            ) : (
              <div className="grid gap-4">
                {planRows.map((plan) => {
                  const status = returnToWorkStatusStyle(plan.status);
                  const isLive = livePlan !== null && plan.id === livePlan.id;
                  return (
                    <div
                      key={plan.id}
                      className={
                        isLive ? "rounded-lg border-2 border-primary/40 p-4" : "rounded-lg border p-4"
                      }
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={status.variant} className={status.className}>
                          {status.label}
                        </Badge>
                        <span className="text-sm">
                          Absent from {formatDate(plan.absence_start)}
                          {plan.absence_end
                            ? ` to ${formatDate(plan.absence_end)}`
                            : " — still recorded as ongoing"}
                        </span>
                      </div>
                      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div>
                          <dt className="text-xs uppercase text-muted-foreground">
                            Fit for full duties
                          </dt>
                          <dd className="mt-0.5 text-sm">
                            {plan.fit_for_full_duties === null
                              ? "Not yet assessed"
                              : plan.fit_for_full_duties
                                ? "Yes"
                                : "Not yet"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase text-muted-foreground">
                            Review on
                          </dt>
                          <dd className="mt-0.5 text-sm">{formatDate(plan.review_date)}</dd>
                        </div>
                        {plan.restrictions ? (
                          <div className="sm:col-span-2">
                            <dt className="text-xs uppercase text-muted-foreground">
                              Restrictions
                            </dt>
                            <dd className="mt-0.5 text-sm">{plan.restrictions}</dd>
                          </div>
                        ) : null}
                        {plan.adjustments_agreed ? (
                          <div className="sm:col-span-2">
                            <dt className="text-xs uppercase text-muted-foreground">
                              Adjustments agreed
                            </dt>
                            <dd className="mt-0.5 text-sm">{plan.adjustments_agreed}</dd>
                          </div>
                        ) : null}
                        {plan.notes ? (
                          <div className="sm:col-span-2">
                            <dt className="text-xs uppercase text-muted-foreground">
                              Notes
                            </dt>
                            <dd className="mt-0.5 text-sm">{plan.notes}</dd>
                          </div>
                        ) : null}
                      </dl>
                      {plan.interview_held_on ? (
                        <p className="mt-3 text-xs text-muted-foreground">
                          Return-to-work interview held {formatDate(plan.interview_held_on)}.
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* (c) Safety actions I own */}
        {actionRows.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Safety actions you own</CardTitle>
              <CardDescription>
                Corrective actions assigned to you. Each one holds an incident open
                until it is done, so recording what you did is what closes it.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Action</TableHead>
                      <TableHead>Control level</TableHead>
                      <TableHead>Due</TableHead>
                      <TableHead>Priority</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Done</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {actionRows.map((action) => {
                      const status = actionStatusStyle(action.status);
                      const priority = priorityStyle(action.priority);
                      const control = controlLevelStyle(action.control_level);
                      const days = daysUntil(action.due_date);
                      const late = days !== null && days < 0;
                      return (
                        <TableRow
                          key={action.id}
                          className={late ? "bg-destructive/10" : undefined}
                        >
                          <TableCell className="max-w-sm font-medium">
                            {action.action}
                          </TableCell>
                          <TableCell>
                            <Badge variant={control.variant} className={control.className}>
                              {control.label}
                            </Badge>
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
                            <Badge variant={status.variant} className={status.className}>
                              {status.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {isOutstanding(action.status) ? (
                              <CompleteActionDialog
                                actionId={action.id}
                                actionText={action.action}
                              />
                            ) : null}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Reporting a hazard is never held against the person who reports it. If
          something here is wrong or out of date, say so — that is a safety problem in
          itself.
        </span>
      </p>
    </div>
  );
}
