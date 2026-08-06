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
import {
  StatusBadge,
  type StatusTone,
} from "@/components/ui/status-badge";
import { DataTable } from "@/components/data/data-table";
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

/**
 * `pending` is work owed to whoever raised it, and this queue exists to
 * surface exactly that. `approved` is not the end either — the change has
 * been agreed but not yet written to the record, which `applied` is.
 */
const STATUS_TONES: Record<string, StatusTone> = {
  pending: "warn",
  approved: "info",
  applied: "good",
  rejected: "critical",
  cancelled: "neutral",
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

  // Paired up once. The old row body looked each view up mid-render and bailed
  // with `return null` when it was missing, which silently dropped the row and
  // left the count above disagreeing with what was on screen. `views` is built
  // from `rows`, so a miss is impossible — filtering here says so explicitly
  // rather than hiding it in the markup.
  const requestRows = rows.flatMap((request) => {
    const view = viewById.get(request.id);
    return view ? [{ request, view }] : [];
  });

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
      <DataTable
        columns={[
          {
            key: "created",
            header: "Created",
            hideOnMobile: true,
            cell: (r) => (
              <span className="whitespace-nowrap text-muted-foreground">
                {r.view.createdAtLabel}
              </span>
            ),
          },
          {
            key: "employee",
            header: "Employee",
            hideLabelInCard: true,
            cell: (r) => (
              <Link
                href={`/employees/${r.request.employee_id}`}
                className="font-medium hover:underline"
              >
                {r.view.employeeName}
              </Link>
            ),
          },
          {
            key: "request",
            header: "Request",
            cell: (r) => r.view.requestTypeLabel,
          },
          {
            key: "requested_by",
            header: "Requested by",
            cell: (r) => (
              <span className="text-muted-foreground">
                {r.view.requesterName}
              </span>
            ),
          },
          {
            key: "effective",
            header: "Effective",
            cell: (r) => (
              <span className="whitespace-nowrap">
                {r.view.effectiveDateLabel}
              </span>
            ),
          },
          {
            key: "reason",
            header: "Reason",
            hideOnMobile: true,
            cell: (r) => (
              <span className="block max-w-48 truncate text-muted-foreground">
                {r.request.reason ?? "—"}
              </span>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => (
              <StatusBadge
                status={r.request.status}
                tone={STATUS_TONES[r.request.status] ?? "neutral"}
              />
            ),
          },
          {
            key: "review",
            header: "Review",
            align: "right",
            hideLabelInCard: true,
            cell: (r) => (
              <ChangeRequestReviewDialog
                request={{
                  ...r.view,
                  currentValues: toRecord(r.request.current_values),
                  requestedValues: toRecord(r.request.requested_values),
                }}
              />
            ),
          },
        ]}
        rows={requestRows}
        rowKey={(r) => r.request.id}
        // Server-side paging, and the filter chips above put their own
        // parameters on the URL — `buildTableHref` carries whatever is there
        // through, which is what the local `qs()` helper was doing by hand.
        params={{
          page,
          pageSize: PAGE_SIZE,
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={params}
        pathname="/employees/change-requests"
        total={total}
        caption="Employee change requests"
        emptyTitle="No change requests"
        emptyDescription={emptyDescription}
      />
    </div>
  );
}
