import Link from "next/link";
import { notFound } from "next/navigation";
import { MoveRight } from "lucide-react";

import { getServerSupabase } from "@/lib/database/server";
import { getEmployeeProfile } from "@/domains/employees/profile-queries";
import { formatDate, humanise } from "@/domains/employees/format";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shell/page-header";

const FILTERS = {
  all: null,
  movements: [
    "hired",
    "contract_renewal",
    "position_change",
    "promotion",
    "demotion",
    "transfer_department",
    "transfer_branch",
    "transfer_company",
    "manager_change",
    "acting_appointment",
    "temporary_assignment",
    "secondment",
    "rehire",
  ],
  status: [
    "status_change",
    "suspension",
    "reinstatement",
    "termination",
    "archive",
    "restore",
  ],
  corrections: [
    "detail_correction",
    "contact_change",
    "address_change",
    "emergency_contact_change",
  ],
} as const;

type FilterKey = keyof typeof FILTERS;

function isFilterKey(value: string | undefined): value is FilterKey {
  return value !== undefined && value in FILTERS;
}

function renderValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value).replaceAll("_", " ");
}

/** Compact key-level diff between the previous and new jsonb snapshots. */
function diffEntries(previous: unknown, next: unknown) {
  const prev =
    previous && typeof previous === "object" && !Array.isArray(previous)
      ? (previous as Record<string, unknown>)
      : {};
  const nxt =
    next && typeof next === "object" && !Array.isArray(next)
      ? (next as Record<string, unknown>)
      : {};
  const keys = [...new Set([...Object.keys(prev), ...Object.keys(nxt)])].sort();
  return keys
    .filter((key) => renderValue(prev[key]) !== renderValue(nxt[key]))
    .map((key) => ({ key, from: renderValue(prev[key]), to: renderValue(nxt[key]) }));
}

export default async function EmployeeHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const employee = await getEmployeeProfile(id);
  if (!employee) notFound();
  const supabase = await getServerSupabase();

  const filter: FilterKey = isFilterKey(query.filter) ? query.filter : "all";
  const changeTypes = FILTERS[filter];

  let historyQuery = supabase
    .from("employee_history")
    .select("*")
    .eq("employee_id", id)
    .order("effective_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (changeTypes) historyQuery = historyQuery.in("change_type", [...changeTypes]);
  const { data: history } = await historyQuery;

  // Resolve requester/approver names; short id as fallback for hidden profiles.
  const actorIds = [
    ...new Set(
      (history ?? [])
        .flatMap((h) => [h.requested_by, h.approved_by])
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const actorNames = new Map<string, string>();
  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", actorIds);
    for (const p of profiles ?? []) actorNames.set(p.id, p.full_name);
  }
  const actorLabel = (userId: string | null) =>
    userId ? (actorNames.get(userId) ?? `${userId.slice(0, 8)}…`) : null;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter history">
        {(Object.keys(FILTERS) as FilterKey[]).map((key) => {
          const active = key === filter;
          return (
            <Link
              key={key}
              href={
                key === "all"
                  ? `/employees/${id}/history`
                  : `/employees/${id}/history?filter=${key}`
              }
              aria-current={active ? "true" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-sm capitalize transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:border-border hover:text-foreground",
              )}
            >
              {key}
            </Link>
          );
        })}
      </div>

      {(history ?? []).length === 0 ? (
        <EmptyState
          title="No history entries"
          description={
            filter === "all"
              ? "Nothing has been recorded for this employee yet."
              : `No ${filter} entries have been recorded for this employee.`
          }
        />
      ) : (
        <ol className="grid gap-3">
          {(history ?? []).map((h) => {
            const changes = diffEntries(h.previous_values, h.new_values);
            const requested = actorLabel(h.requested_by);
            const approved = actorLabel(h.approved_by);
            return (
              <li key={h.id}>
                <Card size="sm">
                  <CardContent className="grid gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-medium capitalize">
                        {humanise(h.change_type)}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        Effective {formatDate(h.effective_date)}
                      </span>
                      {requested ? (
                        <span className="text-xs text-muted-foreground">
                          Requested by {requested}
                        </span>
                      ) : null}
                      {approved ? (
                        <span className="text-xs text-muted-foreground">
                          Approved by {approved}
                        </span>
                      ) : null}
                    </div>
                    {h.reason ? (
                      <p className="text-sm text-muted-foreground">{h.reason}</p>
                    ) : null}
                    {changes.length > 0 ? (
                      <ul className="grid gap-1 text-sm">
                        {changes.map((c) => (
                          <li key={c.key} className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium">{humanise(c.key)}:</span>
                            <span className="text-muted-foreground">{c.from}</span>
                            <MoveRight className="size-3 text-muted-foreground" aria-hidden />
                            <span>{c.to}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
