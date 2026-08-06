import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import type { Json } from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/data/data-table";
import { PageHeader } from "@/components/shell/page-header";

export const metadata: Metadata = { title: "Audit log" };

const PAGE_SIZE = 50;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

interface AuditFilters {
  action: string;
  entityType: string;
  from: string;
  to: string;
}

function firstString(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}

function shortId(value: string | null): string {
  return value ? `${value.slice(0, 8)}…` : "—";
}

function formatJson(value: Json | null): string {
  return value === null ? "—" : JSON.stringify(value, null, 2);
}

// `buildHref` lived here to keep the filters on the URL while paging. It had
// to list every filter by name, so a new filter meant remembering to add it or
// silently losing it on page 2. `buildTableHref` copies whatever is already on
// the URL instead, which is why DataTable's pager replaced it.

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission(PERMISSIONS.AUDIT_READ);
  const params = await searchParams;

  const filters: AuditFilters = {
    action: firstString(params.action),
    entityType: firstString(params.entity_type),
    from: DATE_PATTERN.test(firstString(params.from))
      ? firstString(params.from)
      : "",
    to: DATE_PATTERN.test(firstString(params.to)) ? firstString(params.to) : "",
  };
  const parsedPage = Number.parseInt(firstString(params.page), 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const supabase = await getServerSupabase();

  let dataQuery = supabase.from("audit_logs").select("*");
  let countQuery = supabase
    .from("audit_logs")
    .select("*", { count: "exact", head: true });

  if (filters.action) {
    dataQuery = dataQuery.ilike("action", `%${filters.action}%`);
    countQuery = countQuery.ilike("action", `%${filters.action}%`);
  }
  if (filters.entityType) {
    dataQuery = dataQuery.ilike("entity_type", `%${filters.entityType}%`);
    countQuery = countQuery.ilike("entity_type", `%${filters.entityType}%`);
  }
  if (filters.from) {
    dataQuery = dataQuery.gte("occurred_at", filters.from);
    countQuery = countQuery.gte("occurred_at", filters.from);
  }
  if (filters.to) {
    const endOfDay = `${filters.to}T23:59:59.999`;
    dataQuery = dataQuery.lte("occurred_at", endOfDay);
    countQuery = countQuery.lte("occurred_at", endOfDay);
  }

  const [{ data: rows }, { count }] = await Promise.all([
    dataQuery
      .order("occurred_at", { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    countQuery,
  ]);

  const total = count ?? 0;
  const hasFilters = Boolean(
    filters.action || filters.entityType || filters.from || filters.to,
  );

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Immutable record of every sensitive change in the system."
      />

      <form
        method="get"
        className="mb-4 flex flex-wrap items-end gap-3"
        aria-label="Filter audit log"
      >
        <div className="grid gap-1.5">
          <Label htmlFor="filter-action">Action</Label>
          <Input
            id="filter-action"
            name="action"
            defaultValue={filters.action}
            placeholder="e.g. company.updated"
            className="w-52"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-entity">Entity type</Label>
          <Input
            id="filter-entity"
            name="entity_type"
            defaultValue={filters.entityType}
            placeholder="e.g. companies"
            className="w-44"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-from">From</Label>
          <Input
            id="filter-from"
            name="from"
            type="date"
            defaultValue={filters.from}
            className="w-40"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="filter-to">To</Label>
          <Input
            id="filter-to"
            name="to"
            type="date"
            defaultValue={filters.to}
            className="w-40"
          />
        </div>
        <Button type="submit" variant="outline">
          Filter
        </Button>
        {hasFilters ? (
          <Button variant="ghost" asChild>
            <Link href="/admin/audit">Clear</Link>
          </Button>
        ) : null}
      </form>

      <DataTable
        columns={[
          {
            key: "time",
            header: "Time",
            hideLabelInCard: true,
            cell: (row) => (
              <span className="whitespace-nowrap text-muted-foreground">
                {formatTime(row.occurred_at)}
              </span>
            ),
          },
          {
            key: "action",
            header: "Action",
            cell: (row) => <Badge variant="secondary">{row.action}</Badge>,
          },
          {
            key: "entity_type",
            header: "Entity type",
            cell: (row) => row.entity_type,
          },
          {
            key: "entity",
            header: "Entity",
            cell: (row) => (
              <span className="font-mono text-xs">{shortId(row.entity_id)}</span>
            ),
          },
          {
            key: "user",
            header: "User",
            cell: (row) => (
              <span className="font-mono text-xs">{shortId(row.user_id)}</span>
            ),
          },
          {
            key: "reason",
            header: "Reason",
            hideOnMobile: true,
            cell: (row) => (
              <span className="block max-w-52 truncate text-muted-foreground">
                {row.reason ?? "—"}
              </span>
            ),
          },
          {
            key: "details",
            header: "Details",
            align: "right",
            hideLabelInCard: true,
            cell: (row) => (
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline" size="xs">
                    Details
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                  <DialogHeader>
                    <DialogTitle>{row.action}</DialogTitle>
                    <DialogDescription>
                      {formatTime(row.occurred_at)} · {row.entity_type}
                      {row.entity_id ? ` · ${row.entity_id}` : ""}
                    </DialogDescription>
                  </DialogHeader>
                  <div className="grid gap-4 text-sm">
                    <div className="grid gap-1">
                      <span className="font-medium">User</span>
                      <span className="font-mono text-xs">
                        {row.user_id ?? "—"}
                      </span>
                    </div>
                    {row.reason ? (
                      <div className="grid gap-1">
                        <span className="font-medium">Reason</span>
                        <span>{row.reason}</span>
                      </div>
                    ) : null}
                    <div className="grid gap-1">
                      <span className="font-medium">Previous values</span>
                      <pre className="max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                        {formatJson(row.previous_values)}
                      </pre>
                    </div>
                    <div className="grid gap-1">
                      <span className="font-medium">New values</span>
                      <pre className="max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                        {formatJson(row.new_values)}
                      </pre>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            ),
          },
        ]}
        rows={rows ?? []}
        rowKey={(row) => row.id}
        // Real server-side paging: the query already ranged to this page, and
        // `total` is the exact count. DataTable's pager copies the filter
        // params through, so it replaces the hand-built Previous/Next pair
        // and the "Showing x–y of z" line that had to be kept in step by hand.
        params={{
          page,
          pageSize: PAGE_SIZE,
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={params}
        pathname="/admin/audit"
        total={total}
        caption="Audit entries"
        emptyTitle="No audit entries"
        emptyDescription={
          hasFilters
            ? "Nothing matches the current filters. Adjust or clear them to see more."
            : "Audit entries will appear here as changes are made."
        }
      />
    </div>
  );
}
