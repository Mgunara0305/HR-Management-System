import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EyeOff, Lock, Send } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import type { Tables } from "@/lib/database/database.types";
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
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  DIRECTION_STYLES,
  directionStyle,
  laneInk,
  laneStyle,
  formatDateTime,
  isRateable,
  priorityStyle,
  ticketStatusStyle,
  timeAgainstTarget,
  titleise,
  type MessageDirection,
} from "@/domains/helpdesk/format";
import {
  AssignTicketDialog,
  CloseTicketButton,
  InternalNoteDialog,
  ReplyDialog,
  ResolveDialog,
  StatusControls,
  type EmployeeOption,
} from "../helpdesk-dialogs";

export const metadata: Metadata = { title: "Helpdesk ticket" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

type MessageRow = Tables<"helpdesk_messages">;

/**
 * The one thing on this page that must never be misread.
 *
 * A reply is written for the employee and they read it. An internal note is
 * written about the ticket and they never see it — the select policy on
 * `helpdesk_messages` keeps notes away from the raiser. The database enforces
 * that; this page's job is to make sure nobody types the wrong one into the
 * wrong box, so the two are given different colours, different borders,
 * different icons and an explicit statement of who can read each.
 */
function MessageCard({
  message,
  authorName,
}: {
  message: MessageRow;
  authorName: string;
}) {
  const style = directionStyle(message.direction);
  const internal = message.direction === "internal";
  return (
    <li
      className={`rounded-lg border p-3 ${style.className}`}
      style={laneStyle(style.tone)}
      aria-label={internal ? "Internal note, not visible to the employee" : style.label}
    >
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <Badge
          variant="secondary"
          className="gap-1 border-transparent"
          style={{
            background: `var(--status-${style.badge.tone})`,
            color: "#fff",
          }}
        >
          {internal ? (
            <EyeOff className="size-3" aria-hidden />
          ) : message.direction === "to_employee" ? (
            <Send className="size-3" aria-hidden />
          ) : null}
          {style.badge.label}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {authorName} · {formatDateTime(message.created_at)}
        </span>
      </div>
      <p className="text-sm whitespace-pre-wrap">{message.body}</p>
      <p
        className={internal ? "mt-2 text-xs font-medium" : "mt-2 text-xs text-muted-foreground"}
        style={internal ? laneInk(style.tone) : undefined}
      >
        {style.audience}
      </p>
    </li>
  );
}

/** A short key so the colours on the thread mean something before you scroll. */
function ThreadLegend() {
  const order: MessageDirection[] = ["from_employee", "to_employee", "internal"];
  return (
    <ul className="mb-4 grid gap-2 sm:grid-cols-3">
      {order.map((direction) => {
        const style = DIRECTION_STYLES[direction];
        return (
          <li
            key={direction}
            className={`rounded-md border p-2 ${style.className}`}
            style={laneStyle(style.tone)}
          >
            <p className="text-xs font-medium">{style.label}</p>
            <p className="text-xs text-muted-foreground">{style.audience}</p>
          </li>
        );
      })}
    </ul>
  );
}

export default async function HelpdeskTicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requirePermission(PERMISSIONS.HELPDESK_HANDLE);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: ticket } = await supabase
    .from("helpdesk_tickets")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides tickets the caller may not read — including, deliberately, the
  // raiser's own manager. Treat them as missing rather than as forbidden.
  if (!ticket) notFound();

  // The permission is held per company; holding it somewhere else is not
  // permission to act here, and the actions re-check the same thing.
  const { data: canHandleHere } = await supabase.rpc(
    "user_has_permission_in_company",
    {
      perm: PERMISSIONS.HELPDESK_HANDLE,
      target_company: ticket.company_id,
    },
  );
  const canHandle = canHandleHere === true;

  const [{ data: messages }, { data: category }, { data: employees }] =
    await Promise.all([
      supabase
        .from("helpdesk_messages")
        .select("*")
        .eq("ticket_id", ticket.id)
        .order("created_at", { ascending: true }),
      ticket.category_id
        ? supabase
            .from("helpdesk_categories")
            .select("id, name, code, is_confidential")
            .eq("id", ticket.category_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("employees")
        .select("id, employee_number, first_name, surname, preferred_name")
        .eq("company_id", ticket.company_id)
        .eq("record_status", "active")
        .order("surname")
        .limit(2000),
    ]);

  const messageRows = messages ?? [];
  const employeeRows = employees ?? [];
  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );
  const employeeOptions: EmployeeOption[] = employeeRows.map((employee) => ({
    id: employee.id,
    name: employeeDisplayName(employee),
    employeeNumber: employee.employee_number,
  }));

  const authorIds = [
    ...new Set(
      messageRows
        .map((message) => message.author_user_id)
        .filter((value): value is string => value !== null),
    ),
  ];
  const { data: authors } =
    authorIds.length > 0
      ? await supabase.from("profiles").select("id, full_name").in("id", authorIds)
      : { data: [] };
  const authorNameById = new Map(
    (authors ?? []).map((author) => [author.id, author.full_name]),
  );

  const now = new Date();
  const status = ticketStatusStyle(ticket.status);
  const priority = priorityStyle(ticket.priority);
  // Both targets were stamped on the ticket when it was opened, from the
  // service level in force at that moment. Nothing here recalculates them;
  // this only describes the distance between then and the moment the
  // obligation was met, or now if it has not been.
  const resolveTarget = timeAgainstTarget(
    ticket.resolve_due_at,
    ticket.resolved_at,
    now,
  );
  const respondTarget = timeAgainstTarget(
    ticket.respond_due_at,
    ticket.first_response_at,
    now,
  );
  const live = !["resolved", "closed", "cancelled"].includes(ticket.status);

  return (
    <div>
      <PageHeader
        title={ticket.reference ?? "Helpdesk ticket"}
        description={ticket.subject}
      >
        <Button asChild variant="ghost">
          <Link href="/helpdesk">← Queue</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatusBadge {...status} />
        <StatusBadge {...priority} />
        {ticket.is_confidential ? (
          <Badge variant="outline">
            <Lock className="size-3" aria-hidden />
            Confidential
          </Badge>
        ) : null}
        {category ? <Badge variant="outline">{category.name}</Badge> : null}
        {ticket.raised_on_behalf ? (
          <Badge variant="outline">Raised on their behalf</Badge>
        ) : null}
        <span className="text-sm text-muted-foreground">
          Raised by{" "}
          {employeeNameById.get(ticket.raised_by_employee_id) ??
            "somebody your account cannot see"}{" "}
          on {formatDateTime(ticket.opened_at)}
        </span>
      </div>

      {resolveTarget.breached && live ? (
        <p
          role="alert"
          className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
        >
          This ticket is {resolveTarget.label} — the resolution target stamped on
          it when it was opened has been missed.
        </p>
      ) : null}

      {canHandle ? (
        <div className="mb-6 grid gap-3">
          <div className="flex flex-wrap gap-2">
            <ReplyDialog ticketId={ticket.id} />
            <InternalNoteDialog ticketId={ticket.id} />
            <AssignTicketDialog
              ticketId={ticket.id}
              employees={employeeOptions}
              currentAssigneeId={ticket.assigned_to_employee_id}
            />
            {live ? (
              <ResolveDialog
                ticketId={ticket.id}
                existingResolution={ticket.resolution}
              />
            ) : null}
            {ticket.status === "resolved" ? (
              <CloseTicketButton ticketId={ticket.id} />
            ) : null}
          </div>
          {live ? <StatusControls ticketId={ticket.id} status={ticket.status} /> : null}
        </div>
      ) : (
        <p className="mb-6 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          You can read this ticket but not act on it — handling it needs the
          helpdesk handling permission for this company.
        </p>
      )}

      <div className="grid gap-6">
        {/* Service targets */}
        <Card>
          <CardHeader>
            <CardTitle>Time against target</CardTitle>
            <CardDescription>
              Measured against the response and resolution times stamped on this
              ticket when it was opened. Changing the service level afterwards
              cannot move these.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div
                className={`rounded-lg border p-3 ${
                  resolveTarget.breached ? "border-destructive/40 bg-destructive/10" : ""
                }`}
              >
                <dt className="text-xs uppercase text-muted-foreground">
                  Resolution target
                </dt>
                <dd
                  className={`mt-0.5 text-lg font-semibold ${
                    resolveTarget.breached ? "text-destructive" : ""
                  }`}
                >
                  {resolveTarget.label}
                </dd>
                <p className="mt-1 text-xs text-muted-foreground">
                  {resolveTarget.hasTarget
                    ? `Due ${formatDateTime(ticket.resolve_due_at)}${
                        ticket.resolved_at
                          ? ` · resolved ${formatDateTime(ticket.resolved_at)}`
                          : ""
                      }`
                    : "Nothing to measure against."}
                </p>
                {resolveTarget.breached ? (
                  <p className="mt-1 text-xs font-medium text-destructive">
                    Target missed.
                  </p>
                ) : null}
              </div>
              <div
                className={`rounded-lg border p-3 ${
                  respondTarget.breached ? "border-destructive/40 bg-destructive/10" : ""
                }`}
              >
                <dt className="text-xs uppercase text-muted-foreground">
                  First response target
                </dt>
                <dd
                  className={`mt-0.5 text-lg font-semibold ${
                    respondTarget.breached ? "text-destructive" : ""
                  }`}
                >
                  {respondTarget.label}
                </dd>
                <p className="mt-1 text-xs text-muted-foreground">
                  {ticket.first_response_at
                    ? `Answered ${formatDateTime(ticket.first_response_at)}`
                    : respondTarget.hasTarget
                      ? `Due ${formatDateTime(ticket.respond_due_at)} — no reply sent yet`
                      : "No reply sent yet."}
                </p>
                {respondTarget.breached ? (
                  <p className="mt-1 text-xs font-medium text-destructive">
                    Target missed.
                  </p>
                ) : null}
              </div>
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              Assigned to{" "}
              {ticket.assigned_to_employee_id
                ? (employeeNameById.get(ticket.assigned_to_employee_id) ??
                  "somebody your account cannot see")
                : "nobody yet"}
              . Time remaining is as at {formatDateTime(now.toISOString())}.
            </p>
          </CardContent>
        </Card>

        {/* What was asked */}
        <Card>
          <CardHeader>
            <CardTitle>What was asked</CardTitle>
            <CardDescription>
              The request as it was written. The employee reads this ticket, so
              anything recorded about it that they should not read belongs in an
              internal note.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap">{ticket.detail}</p>
          </CardContent>
        </Card>

        {/* Thread */}
        <Card>
          <CardHeader>
            <CardTitle>Thread</CardTitle>
            <CardDescription>
              Replies are written for the employee and they read them. Internal
              notes are kept from them by the database, not by convention — the
              two are coloured and labelled differently so they are never
              confused.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ThreadLegend />
            {messageRows.length === 0 ? (
              <EmptyState
                title="Nothing has been written yet"
                description="No reply has been sent and no note has been added to this ticket."
              />
            ) : (
              <ol className="grid gap-3">
                {messageRows.map((message) => (
                  <MessageCard
                    key={message.id}
                    message={message}
                    authorName={
                      message.author_user_id
                        ? (authorNameById.get(message.author_user_id) ??
                          "Unknown user")
                        : "System"
                    }
                  />
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        {/* Resolution and satisfaction */}
        <Card>
          <CardHeader>
            <CardTitle>Resolution</CardTitle>
            <CardDescription>
              The database refuses to mark a ticket resolved without a note
              saying what was done. That note is what the employee is shown, and
              what they rate.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ticket.resolution ? (
              <div className="grid gap-3">
                <p className="text-sm whitespace-pre-wrap">{ticket.resolution}</p>
                <p className="text-xs text-muted-foreground">
                  {titleise(ticket.status)}
                  {ticket.resolved_at
                    ? ` · resolved ${formatDateTime(ticket.resolved_at)}`
                    : ""}
                  {ticket.closed_at ? ` · closed ${formatDateTime(ticket.closed_at)}` : ""}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nothing recorded yet.
              </p>
            )}

            <div className="mt-4 rounded-lg border p-3">
              <p className="text-xs uppercase text-muted-foreground">
                How the employee found it
              </p>
              {ticket.satisfaction_rating !== null ? (
                <>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums">
                    {ticket.satisfaction_rating} out of 5
                  </p>
                  {ticket.satisfaction_comment ? (
                    <p className="mt-1 text-sm whitespace-pre-wrap">
                      {ticket.satisfaction_comment}
                    </p>
                  ) : null}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Rated {formatDateTime(ticket.satisfaction_at)}.
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {isRateable(ticket.status)
                    ? "Not rated. Only the person who raised the ticket can rate it, from their own requests page."
                    : "A rating can only be given once the ticket has been resolved."}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
