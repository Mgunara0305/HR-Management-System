import type { Metadata } from "next";
import Link from "next/link";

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
  OPEN_TICKET_STATUSES,
  SLA_WINDOW_DAYS,
  formatDate,
  formatDateTime,
  formatMeasure,
  plural,
  priorityStyle,
  ticketStatusStyle,
  timeAgainstTarget,
} from "@/domains/helpdesk/format";
import {
  AssignTicketDialog,
  CategoryDialog,
  RaiseOnBehalfDialog,
  SlaTargetDialog,
  type CategoryOption,
  type EmployeeOption,
} from "./helpdesk-dialogs";

export const metadata: Metadata = { title: "HR helpdesk" };

/** One row of `helpdesk_sla_performance`: a measure, its value, its caveat. */
interface PerformanceRow {
  measure: string;
  value: number | null;
  note: string | null;
}

const DESCRIPTION =
  "Tickets people have raised with HR, what time is left against the target each was opened under, and how the desk is actually performing.";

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
  return <span className="text-muted-foreground italic">Not visible to your account</span>;
}

export default async function HelpdeskPage() {
  const ctx = await requirePermission(PERMISSIONS.HELPDESK_HANDLE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="HR helpdesk" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canConfigure = ctx.permissions.has(PERMISSIONS.HELPDESK_ADMIN);
  const supabase = await getServerSupabase();

  const today = new Date();
  const todayIso = today.toISOString().slice(0, 10);
  const from = new Date();
  from.setUTCDate(from.getUTCDate() - SLA_WINDOW_DAYS);
  const fromIso = from.toISOString().slice(0, 10);

  const [
    { data: performance, error: performanceError },
    { data: tickets },
    { data: categories },
    { data: slaTargets },
    { data: employees },
  ] = await Promise.all([
    // Every figure below comes from here. Nothing on this page recomputes one:
    // each ticket was measured against the target stamped on it when it was
    // opened, and the notes that come back are part of the answer.
    supabase.rpc("helpdesk_sla_performance", {
      p_company: activeCompany.id,
      p_from: fromIso,
      p_to: todayIso,
    }),
    supabase
      .from("helpdesk_tickets")
      .select("*")
      .eq("company_id", activeCompany.id)
      .in("status", [...OPEN_TICKET_STATUSES])
      .order("resolve_due_at", { ascending: true, nullsFirst: false })
      .limit(300),
    supabase
      .from("helpdesk_categories")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("code"),
    supabase
      .from("helpdesk_sla_targets")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("effective_from", { ascending: false })
      .limit(100),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("company_id", activeCompany.id)
      .eq("record_status", "active")
      .order("surname")
      .limit(2000),
  ]);

  // The generator types every returned column as non-null; the function itself
  // returns a null average when nobody has rated anything, and a null note for
  // the measures that carry no caveat.
  const performanceRows: PerformanceRow[] = performance ?? [];
  const ticketRows = tickets ?? [];
  const categoryRows = categories ?? [];
  const slaRows = slaTargets ?? [];
  const employeeRows = employees ?? [];

  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const categoryNameById = new Map(
    categoryRows.map((category) => [category.id, category.name]),
  );

  const employeeOptions: EmployeeOption[] = employeeRows.map((employee) => ({
    id: employee.id,
    name: employeeDisplayName(employee),
    employeeNumber: employee.employee_number,
  }));
  const categoryOptions: CategoryOption[] = categoryRows.map((category) => ({
    id: category.id,
    code: category.code,
    name: category.name,
    description: category.description,
    defaultPriority: category.default_priority,
    isConfidential: category.is_confidential,
    assignedTeam: category.assigned_team,
    isArchived: category.is_archived,
  }));

  // Two lists, not two statistics: the split is on `resolve_due_at`, which the
  // database stamped from the target in force when each ticket was opened. The
  // counts that mean anything are in the panel above, from the function.
  const now = new Date();
  const breached = ticketRows.filter(
    (ticket) =>
      ticket.resolve_due_at !== null && new Date(ticket.resolve_due_at) < now,
  );
  const withinTarget = ticketRows.filter((ticket) => !breached.includes(ticket));

  const renderTicketRows = (rows: typeof ticketRows, flagged: boolean) =>
    rows.map((ticket) => {
      const status = ticketStatusStyle(ticket.status);
      const priority = priorityStyle(ticket.priority);
      const resolveTarget = timeAgainstTarget(ticket.resolve_due_at, null, now);
      const respondTarget = timeAgainstTarget(
        ticket.respond_due_at,
        ticket.first_response_at,
        now,
      );
      return (
        <TableRow key={ticket.id} className={flagged ? "bg-destructive/10" : undefined}>
          <TableCell className="font-mono text-xs">
            <Link
              href={`/helpdesk/${ticket.id}`}
              className="underline-offset-4 hover:underline"
            >
              {ticket.reference ?? "No reference"}
            </Link>
          </TableCell>
          <TableCell className="max-w-sm">
            <span className="font-medium">{ticket.subject}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {ticket.category_id
                ? (categoryNameById.get(ticket.category_id) ?? "Category not visible")
                : "Not categorised"}
              {ticket.is_confidential ? " · confidential" : ""}
              {ticket.raised_on_behalf ? " · raised on their behalf" : ""}
            </span>
          </TableCell>
          <TableCell>
            <RestrictedName
              name={employeeNameById.get(ticket.raised_by_employee_id) ?? null}
            />
          </TableCell>
          <TableCell>
            {ticket.assigned_to_employee_id ? (
              <RestrictedName
                name={employeeNameById.get(ticket.assigned_to_employee_id) ?? null}
              />
            ) : (
              <span className="text-muted-foreground">Unassigned</span>
            )}
          </TableCell>
          <TableCell>
            <Badge variant={priority.variant} className={priority.className}>
              {priority.label}
            </Badge>
          </TableCell>
          <TableCell className="whitespace-nowrap">
            {resolveTarget.hasTarget ? (
              <>
                <span
                  className={
                    resolveTarget.breached
                      ? "text-sm font-medium text-destructive"
                      : "text-sm"
                  }
                >
                  {resolveTarget.label}
                </span>
                <span className="block text-xs text-muted-foreground">
                  due {formatDateTime(ticket.resolve_due_at)}
                </span>
              </>
            ) : (
              <span className="text-xs text-muted-foreground">
                {resolveTarget.label}
              </span>
            )}
          </TableCell>
          <TableCell className="whitespace-nowrap">
            {ticket.first_response_at ? (
              <span
                className={
                  respondTarget.breached
                    ? "text-xs text-destructive"
                    : "text-xs text-muted-foreground"
                }
              >
                Answered {formatDateTime(ticket.first_response_at)}
              </span>
            ) : (
              <span
                className={
                  respondTarget.breached
                    ? "text-xs font-medium text-destructive"
                    : "text-xs text-muted-foreground"
                }
              >
                {respondTarget.hasTarget
                  ? `No reply yet — ${respondTarget.label}`
                  : "No reply yet"}
              </span>
            )}
          </TableCell>
          <TableCell>
            <Badge variant={status.variant} className={status.className}>
              {status.label}
            </Badge>
          </TableCell>
          <TableCell className="text-right">
            <div className="flex justify-end gap-1">
              <AssignTicketDialog
                ticketId={ticket.id}
                employees={employeeOptions}
                currentAssigneeId={ticket.assigned_to_employee_id}
                size="xs"
              />
              <Button asChild variant="outline" size="xs">
                <Link href={`/helpdesk/${ticket.id}`}>Open</Link>
              </Button>
            </div>
          </TableCell>
        </TableRow>
      );
    });

  const columnHeader = (
    <TableHeader>
      <TableRow>
        <TableHead>Reference</TableHead>
        <TableHead>Subject</TableHead>
        <TableHead>Raised by</TableHead>
        <TableHead>Assigned to</TableHead>
        <TableHead>Priority</TableHead>
        <TableHead>Resolution target</TableHead>
        <TableHead>First response</TableHead>
        <TableHead>Status</TableHead>
        <TableHead className="w-40 text-right">Actions</TableHead>
      </TableRow>
    </TableHeader>
  );

  return (
    <div>
      <PageHeader title="HR helpdesk" description={`${DESCRIPTION} ${activeCompany.name}.`}>
        <RaiseOnBehalfDialog
          categories={categoryOptions}
          employees={employeeOptions}
        />
        <Button asChild variant="outline" size="sm">
          <Link href="/my/requests">My own requests</Link>
        </Button>
      </PageHeader>

      <p className="mb-6 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        A ticket is readable by the person who raised it, whoever it is assigned
        to, and holders of the helpdesk handling permission. Not by the
        raiser&apos;s manager — a ticket is often about the manager.
      </p>

      <div className="grid gap-6">
        {/* (a) Performance, straight from helpdesk_sla_performance */}
        <SectionCard
          title={`Service level performance — ${formatDate(fromIso)} to ${formatDate(todayIso)}`}
          description="Computed by the database against the target stamped on each ticket when it was opened. The notes are part of the figures, not decoration."
        >
          {performanceError ? (
            <div role="note" className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
              The performance figures could not be read for your account
              {performanceError.message ? `: ${performanceError.message}` : "."}
            </div>
          ) : performanceRows.length === 0 ? (
            <EmptyState
              title="No figures yet"
              description="No ticket has been opened for this company in the period."
            />
          ) : (
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {performanceRows.map((measure) => (
                <div key={measure.measure} className="rounded-lg border p-3">
                  <dt className="text-xs uppercase text-muted-foreground">
                    {measure.measure}
                  </dt>
                  <dd className="mt-0.5 text-2xl font-semibold tabular-nums">
                    {formatMeasure(measure.value)}
                    {measure.value === null ? (
                      <span className="ml-2 align-middle text-xs font-normal text-muted-foreground">
                        nothing to average
                      </span>
                    ) : null}
                  </dd>
                  {measure.note ? (
                    <p className="mt-1 text-xs text-muted-foreground">{measure.note}</p>
                  ) : null}
                </div>
              ))}
            </dl>
          )}
        </SectionCard>

        {/* (b) Past their target */}
        <SectionCard
          title="Past their resolution target"
          description="Open tickets whose resolution target has already gone by. Whoever holds one is notified when it passes; this is what is still outstanding."
        >
          {breached.length === 0 ? (
            <EmptyState
              title="Nothing past its target"
              description={
                withinTarget.length > 0
                  ? `${plural(withinTarget.length, "open ticket")}, all still inside the target they were opened under.`
                  : "No ticket is open for this company."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                {columnHeader}
                <TableBody>{renderTicketRows(breached, true)}</TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (c) The rest of the queue */}
        <SectionCard
          title="Open tickets"
          description="Everything still open, soonest target first, with the time left against the target each was opened under."
        >
          {withinTarget.length === 0 ? (
            <EmptyState
              title="Nothing else open"
              description="Every other ticket for this company has been resolved, closed or cancelled."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                {columnHeader}
                <TableBody>{renderTicketRows(withinTarget, false)}</TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (d) Configuration */}
        <SectionCard
          title="Categories and service targets"
          description="What an organisation means by 'urgent', and how long it undertakes to take, are its decisions. They are configuration, and they are effective-dated so history stays honest."
          action={
            canConfigure ? (
              <div className="flex flex-wrap gap-2">
                <CategoryDialog companyId={activeCompany.id} />
                <SlaTargetDialog
                  companyId={activeCompany.id}
                  categories={categoryOptions}
                />
              </div>
            ) : null
          }
        >
          {!canConfigure ? (
            <p className="mb-4 text-sm text-muted-foreground">
              You can see the configuration but not change it; that needs the
              helpdesk administration permission.
            </p>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-medium">Categories</h3>
              {categoryOptions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No category is configured, so tickets arrive uncategorised.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {categoryOptions.map((category) => {
                    const priority = priorityStyle(category.defaultPriority);
                    return (
                      <li
                        key={category.id}
                        className="flex flex-wrap items-start justify-between gap-3 px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            <span className="font-mono text-xs text-muted-foreground">
                              {category.code}
                            </span>{" "}
                            {category.name}
                          </p>
                          {category.description ? (
                            <p className="text-xs text-muted-foreground">
                              {category.description}
                            </p>
                          ) : null}
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge variant={priority.variant} className={priority.className}>
                              {priority.label} by default
                            </Badge>
                            {category.isConfidential ? (
                              <Badge variant="outline">Confidential</Badge>
                            ) : null}
                            {category.assignedTeam ? (
                              <Badge variant="outline">{category.assignedTeam}</Badge>
                            ) : null}
                            {category.isArchived ? (
                              <Badge variant="secondary">Archived</Badge>
                            ) : null}
                          </div>
                        </div>
                        {canConfigure ? (
                          <CategoryDialog
                            companyId={activeCompany.id}
                            category={category}
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-sm font-medium">Service targets</h3>
              {slaRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No service target is configured. Tickets raised now are stamped
                  with no target at all, and cannot be measured against one later.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Priority</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead className="text-right">Respond</TableHead>
                        <TableHead className="text-right">Resolve</TableHead>
                        <TableHead>From</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {slaRows.map((target) => {
                        const priority = priorityStyle(target.priority);
                        const expired =
                          target.effective_to !== null && target.effective_to < todayIso;
                        return (
                          <TableRow key={target.id} className={expired ? "opacity-60" : undefined}>
                            <TableCell>
                              <Badge variant={priority.variant} className={priority.className}>
                                {priority.label}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {target.category_id
                                ? (categoryNameById.get(target.category_id) ?? "—")
                                : "Every category"}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {Number(target.respond_within_hours)} h
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {Number(target.resolve_within_hours)} h
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {formatDate(target.effective_from)}
                              {target.effective_to
                                ? ` to ${formatDate(target.effective_to)}`
                                : ""}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </div>
        </SectionCard>
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Time remaining is as at {formatDateTime(now.toISOString())}.
      </p>
    </div>
  );
}
