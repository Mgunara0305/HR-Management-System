import type { Metadata } from "next";

import { getAccessContext } from "@/lib/permissions";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import type { Tables } from "@/lib/database/database.types";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  directionStyle,
  formatDateTime,
  isOpenStatus,
  isRateable,
  plural,
  priorityStyle,
  ticketStatusStyle,
  timeAgainstTarget,
} from "@/domains/helpdesk/format";
import {
  AddMessageForm,
  RateAnswerForm,
  RaiseRequestForm,
  type RequestCategoryOption,
} from "./request-forms";

export const metadata: Metadata = { title: "My requests" };

const DESCRIPTION =
  "Things you have asked HR, what has been said back, and how long they have to answer.";

type MessageRow = Tables<"helpdesk_messages">;

export default async function MyRequestsPage() {
  // No permission gate: everybody must be able to ask HR something, and the
  // permission that governs raising is checked by the action itself.
  const ctx = await getAccessContext();
  const activeCompany = await getActiveCompany(ctx);

  const supabase = await getServerSupabase();
  const { data: employeeId } = await supabase.rpc("current_employee_id");

  const { data: employee } = employeeId
    ? await supabase
        .from("employees")
        .select("id, company_id")
        .eq("id", employeeId)
        .maybeSingle()
    : { data: null };

  const companyId = employee?.company_id ?? activeCompany?.id ?? null;

  const [{ data: tickets }, { data: categories }] = await Promise.all([
    employeeId
      ? supabase
          .from("helpdesk_tickets")
          .select("*")
          .eq("raised_by_employee_id", employeeId)
          .order("opened_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    companyId
      ? supabase
          .from("helpdesk_categories")
          .select("id, name, description, default_priority, is_confidential")
          .eq("company_id", companyId)
          .eq("is_archived", false)
          .order("name")
      : Promise.resolve({ data: [] }),
  ]);

  const ticketRows = tickets ?? [];

  // Internal notes are kept from the raiser by the select policy on
  // `helpdesk_messages`. Asking for them to be left out as well is belt and
  // braces: the database is what makes it true, not this filter.
  const { data: messages } =
    ticketRows.length > 0
      ? await supabase
          .from("helpdesk_messages")
          .select("*")
          .in(
            "ticket_id",
            ticketRows.map((ticket) => ticket.id),
          )
          .neq("direction", "internal")
          .order("created_at", { ascending: true })
      : { data: [] };

  const messagesByTicket = new Map<string, MessageRow[]>();
  for (const message of messages ?? []) {
    const existing = messagesByTicket.get(message.ticket_id);
    if (existing) existing.push(message);
    else messagesByTicket.set(message.ticket_id, [message]);
  }

  const categoryOptions: RequestCategoryOption[] = (categories ?? []).map(
    (category) => ({
      id: category.id,
      name: category.name,
      description: category.description,
      defaultPriority: category.default_priority,
      isConfidential: category.is_confidential,
    }),
  );
  const categoryNameById = new Map(
    (categories ?? []).map((category) => [category.id, category.name]),
  );

  const now = new Date();
  const open = ticketRows.filter((ticket) => isOpenStatus(ticket.status));
  const settled = ticketRows.filter((ticket) => !isOpenStatus(ticket.status));

  const renderTicket = (ticket: (typeof ticketRows)[number]) => {
    const status = ticketStatusStyle(ticket.status);
    const priority = priorityStyle(ticket.priority);
    const target = timeAgainstTarget(ticket.resolve_due_at, ticket.resolved_at, now);
    const thread = messagesByTicket.get(ticket.id) ?? [];
    const canWrite = isOpenStatus(ticket.status);

    return (
      <li key={ticket.id} className="rounded-lg border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium">{ticket.subject}</p>
            <p className="text-xs text-muted-foreground">
              <span className="font-mono">{ticket.reference ?? "No reference"}</span>
              {" · "}
              {ticket.category_id
                ? (categoryNameById.get(ticket.category_id) ?? "Category")
                : "Something else"}
              {" · raised "}
              {formatDateTime(ticket.opened_at)}
              {ticket.raised_on_behalf ? " · recorded for you by HR" : ""}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <Badge variant={priority.variant} className={priority.className}>
              {priority.label}
            </Badge>
            <Badge variant={status.variant} className={status.className}>
              {status.label}
            </Badge>
          </div>
        </div>

        <p className="mt-2 text-sm whitespace-pre-wrap">{ticket.detail}</p>

        <p
          className={
            target.breached && canWrite
              ? "mt-2 text-xs font-medium text-destructive"
              : "mt-2 text-xs text-muted-foreground"
          }
        >
          {target.hasTarget
            ? ticket.resolved_at
              ? `Answered ${target.label.replace(" left", " inside the target").replace(" over target", " past the target")}.`
              : `HR aims to have this sorted by ${formatDateTime(
                  ticket.resolve_due_at,
                )} — ${target.label}.`
            : "No service target was in force when this was raised."}
        </p>

        {/* The thread the employee is entitled to see. */}
        <div className="mt-3 grid gap-2">
          {thread.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nothing has been sent to you on this yet.
            </p>
          ) : (
            <ol className="grid gap-2">
              {thread.map((message) => {
                const style = directionStyle(message.direction);
                return (
                  <li
                    key={message.id}
                    className={`rounded-md border p-2.5 ${style.className}`}
                  >
                    <p className="mb-1 text-xs font-medium">
                      {message.direction === "from_employee" ? "You" : "HR helpdesk"}
                      <span className="ml-2 font-normal text-muted-foreground">
                        {formatDateTime(message.created_at)}
                      </span>
                    </p>
                    <p className="text-sm whitespace-pre-wrap">{message.body}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {ticket.resolution ? (
          <div className="mt-3 rounded-md border border-emerald-300 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
            <p className="text-xs font-medium">What was done</p>
            <p className="mt-1 text-sm whitespace-pre-wrap">{ticket.resolution}</p>
          </div>
        ) : null}

        <div className="mt-3 grid gap-3">
          {canWrite ? <AddMessageForm ticketId={ticket.id} /> : null}

          {isRateable(ticket.status) ? (
            <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/40 px-3 py-2">
              {ticket.satisfaction_rating !== null ? (
                <p className="text-sm">
                  You rated this{" "}
                  <span className="font-medium tabular-nums">
                    {ticket.satisfaction_rating} out of 5
                  </span>
                  {ticket.satisfaction_at
                    ? ` on ${formatDateTime(ticket.satisfaction_at)}`
                    : ""}
                  .
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  This has been answered. How did it go?
                </p>
              )}
              <RateAnswerForm
                ticketId={ticket.id}
                existingRating={ticket.satisfaction_rating}
              />
            </div>
          ) : null}
        </div>
      </li>
    );
  };

  return (
    <div>
      <PageHeader title="My requests" description={DESCRIPTION}>
        {employeeId ? <RaiseRequestForm categories={categoryOptions} /> : null}
      </PageHeader>

      <p className="mb-6 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        Your requests are read by the people who handle the HR helpdesk and by
        whoever a request is assigned to. Your manager is not among them — a
        request is often about a manager. Notes the helpdesk writes to each
        other about a request are not shown here, and the database does not
        return them to you.
      </p>

      {!employeeId ? (
        <EmptyState
          title="No employee record is linked to your account"
          description="A request cannot be raised in your name until one is. Contact HR."
        />
      ) : (
        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Still open</CardTitle>
              <CardDescription>
                Requests the helpdesk has not finished with, newest first, with
                the time left against the target each was raised under.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {open.length === 0 ? (
                <EmptyState
                  title="Nothing open"
                  description={
                    settled.length > 0
                      ? `${plural(settled.length, "earlier request")} below.`
                      : "You have not asked HR anything yet."
                  }
                />
              ) : (
                <ol className="grid gap-4">{open.map(renderTicket)}</ol>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Answered and closed</CardTitle>
              <CardDescription>
                Requests that have been dealt with. You can still rate one, and
                change your rating, after it has been closed.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {settled.length === 0 ? (
                <EmptyState
                  title="Nothing here yet"
                  description="Nothing you have raised has been resolved, closed or cancelled."
                />
              ) : (
                <ol className="grid gap-4">{settled.map(renderTicket)}</ol>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
