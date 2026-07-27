import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import {
  formatDate,
  formatDateTime,
  humanise,
} from "@/domains/employees/format";
import type { Json } from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  ChangeRequestReviewDialog,
  type ChangeRequestView,
} from "./change-request-review";

export const metadata: Metadata = { title: "Change requests" };

const PAGE_SIZE = 25;

const TABS = [
  { key: "pending", label: "Pending" },
  { key: "decided", label: "Decided" },
  { key: "all", label: "All" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

/** Statuses behind each tab; `all` applies no filter. */
const TAB_STATUSES: Record<TabKey, string[] | null> = {
  pending: ["pending"],
  decided: ["approved", "rejected", "applied", "cancelled"],
  all: null,
};

const STATUS_BADGES: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  pending: "secondary",
  approved: "default",
  applied: "default",
  rejected: "destructive",
  cancelled: "outline",
};

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function toRecord(value: Json | null): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export default async function ChangeRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const ctx = await requirePermission(PERMISSIONS.EMPLOYEES_APPROVE_CHANGES);
  const activeCompany = await getActiveCompany(ctx);
  const supabase = await getServerSupabase();

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Your account has no company visibility yet. Contact your administrator."
      />
    );
  }

  const tab: TabKey = TABS.some((t) => t.key === params.status)
    ? (params.status as TabKey)
    : "pending";
  const page = Math.max(1, Number(params.page) || 1);

  let query = supabase
    .from("employee_change_requests")
    .select("*", { count: "exact" })
    .eq("company_id", activeCompany.id);
  const statuses = TAB_STATUSES[tab];
  if (statuses) query = query.in("status", statuses);

  const { data: requests, count } = await query
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const rows = requests ?? [];
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Batch lookups for the page rows only: employees, then requester profiles.
  const employeeIds = [...new Set(rows.map((r) => r.employee_id))];
  const requesterIds = [...new Set(rows.map((r) => r.requested_by))];
  const [{ data: employees }, { data: profiles }] = await Promise.all([
    employeeIds.length > 0
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name, profile_id")
          .in("id", employeeIds)
      : Promise.resolve({ data: [] }),
    requesterIds.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", requesterIds)
      : Promise.resolve({ data: [] }),
  ]);

  const employeeById = new Map((employees ?? []).map((e) => [e.id, e]));
  const requesterNames = new Map(
    (profiles ?? []).map((p) => [p.id, p.full_name]),
  );

  // Everything the dialog needs except the JSON payloads, which are
  // attached per row at render time.
  const views: Omit<ChangeRequestView, "currentValues" | "requestedValues">[] =
    rows.map((r) => {
      const employee = employeeById.get(r.employee_id);
      const employeeName = employee
        ? employeeDisplayName(employee)
        : "Unknown employee";
      // Profiles are RLS-gated (self or users.read); fall back to the
      // employee's own name when the requester is the employee themselves.
      const requesterName =
        requesterNames.get(r.requested_by) ??
        (employee?.profile_id === r.requested_by
          ? employeeName
          : "Unknown user");
      return {
        id: r.id,
        status: r.status,
        requestTypeLabel: capitalise(humanise(r.request_type)),
        createdAtLabel: formatDate(r.created_at),
        effectiveDateLabel: formatDate(r.effective_date),
        reason: r.reason,
        decisionNote: r.decision_note,
        decidedAtLabel: r.decided_at ? formatDateTime(r.decided_at) : null,
        employeeId: r.employee_id,
        employeeName,
        requesterName,
      };
    });
  const viewById = new Map(views.map((v) => [v.id, v]));

  const qs = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...overrides })) {
      if (v) next.set(k, v);
    }
    const s = next.toString();
    return s ? `?${s}` : "";
  };

  const emptyDescription =
    tab === "pending"
      ? "There are no pending change requests to review. New requests appear here as soon as they are raised."
      : tab === "decided"
        ? "No change requests have been decided yet."
        : `No change requests have been raised in ${activeCompany.name} yet.`;

  return (
    <div>
      <PageHeader
        title="Change requests"
        description={`Review and decide employee data-change requests in ${activeCompany.name}.`}
      />

      <div className="mb-4 flex items-center gap-3 text-sm">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/employees/change-requests${qs({
              status: t.key === "pending" ? undefined : t.key,
              page: undefined,
            })}`}
            className={
              tab === t.key
                ? "font-medium"
                : "text-muted-foreground hover:underline"
            }
          >
            {t.label}
          </Link>
        ))}
        <span className="ml-auto text-muted-foreground">
          {total} request{total === 1 ? "" : "s"}
        </span>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No change requests" description={emptyDescription} />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Created</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Request</TableHead>
                  <TableHead>Requested by</TableHead>
                  <TableHead>Effective</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-20 text-right">Review</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const view = viewById.get(r.id);
                  if (!view) return null;
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {view.createdAtLabel}
                      </TableCell>
                      <TableCell className="font-medium">
                        <Link
                          href={`/employees/${r.employee_id}`}
                          className="hover:underline"
                        >
                          {view.employeeName}
                        </Link>
                      </TableCell>
                      <TableCell>{view.requestTypeLabel}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {view.requesterName}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {view.effectiveDateLabel}
                      </TableCell>
                      <TableCell className="max-w-48 truncate text-muted-foreground">
                        {r.reason ?? "—"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS_BADGES[r.status] ?? "secondary"}>
                          {humanise(r.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <ChangeRequestReviewDialog
                          request={{
                            ...view,
                            currentValues: toRecord(r.current_values),
                            requestedValues: toRecord(r.requested_values),
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="grid gap-2 md:hidden">
            {rows.map((r) => {
              const view = viewById.get(r.id);
              if (!view) return null;
              return (
                <div key={r.id} className="rounded-lg border p-4">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/employees/${r.employee_id}`}
                      className="font-medium hover:underline"
                    >
                      {view.employeeName}
                    </Link>
                    <Badge variant={STATUS_BADGES[r.status] ?? "secondary"}>
                      {humanise(r.status)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {view.requestTypeLabel} · raised {view.createdAtLabel} by{" "}
                    {view.requesterName}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Effective {view.effectiveDateLabel}
                    {r.reason ? ` · ${r.reason}` : ""}
                  </p>
                  <div className="mt-3">
                    <ChangeRequestReviewDialog
                      request={{
                        ...view,
                        currentValues: toRecord(r.current_values),
                        requestedValues: toRecord(r.requested_values),
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between text-sm">
            <p className="text-muted-foreground">
              Showing {(page - 1) * PAGE_SIZE + 1}–
              {(page - 1) * PAGE_SIZE + rows.length} of {total}
            </p>
            <div className="flex gap-2">
              {page > 1 ? (
                <Button variant="outline" size="sm" asChild>
                  <Link
                    href={`/employees/change-requests${qs({
                      page: String(page - 1),
                    })}`}
                  >
                    Previous
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled>
                  Previous
                </Button>
              )}
              {page < totalPages ? (
                <Button variant="outline" size="sm" asChild>
                  <Link
                    href={`/employees/change-requests${qs({
                      page: String(page + 1),
                    })}`}
                  >
                    Next
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled>
                  Next
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
