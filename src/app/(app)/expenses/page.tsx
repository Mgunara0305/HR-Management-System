import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, Coins, SlidersHorizontal } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  claimQueueRank,
  claimStatusStyle,
  formatDate,
  formatMoney,
  isReviewable,
  plural,
} from "./format";

export const metadata: Metadata = { title: "Expenses" };

const DESCRIPTION =
  "Travel and expense claims for review, what each one asks for, and what has actually been approved.";

/** The claim period, or the honest absence of one. */
function periodLabel(start: string | null, end: string | null): string {
  if (start === null && end === null) return "Not stated";
  if (start !== null && end !== null) {
    return `${formatDate(start)} – ${formatDate(end)}`;
  }
  return formatDate(start ?? end);
}

/**
 * The claims queue.
 *
 * Totals are read, never summed here: `app.sync_expense_claim_totals` keeps
 * `total_claimed` and `total_approved` in step with the lines, and a figure
 * added up on this page would disagree with the one the approval check uses.
 */
export default async function ExpensesPage() {
  const ctx = await requirePermission(PERMISSIONS.EXPENSES_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Expenses" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.EXPENSES_MANAGE);
  const supabase = await getServerSupabase();

  const [{ data: claims }, { data: employees }, { data: perDiem }, { data: mileage }] =
    await Promise.all([
      supabase
        .from("expense_claims")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("submitted_at", { ascending: false, nullsFirst: false })
        .limit(300),
      supabase
        .from("employees")
        .select("id, employee_number, first_name, surname, preferred_name")
        .eq("company_id", activeCompany.id)
        .limit(2000),
      // Placeholder rates price real claims, so the queue says so rather than
      // leaving it on a settings page nobody opens.
      supabase
        .from("per_diem_rates")
        .select("id, source_reference")
        .eq("company_id", activeCompany.id)
        .is("effective_to", null)
        .limit(200),
      supabase
        .from("mileage_rates")
        .select("id, source_reference")
        .eq("company_id", activeCompany.id)
        .is("effective_to", null)
        .limit(200),
    ]);

  const claimRows = claims ?? [];
  const employeeRows = employees ?? [];
  const employeeNameById = new Map(
    employeeRows.map((employee) => [employee.id, employeeDisplayName(employee)]),
  );

  const placeholderRates = [...(perDiem ?? []), ...(mileage ?? [])].filter((rate) =>
    (rate.source_reference ?? "").toUpperCase().includes("PLACEHOLDER"),
  ).length;

  const sortedClaims = [...claimRows].sort((a, b) => {
    const byQueue = claimQueueRank(a.status) - claimQueueRank(b.status);
    if (byQueue !== 0) return byQueue;
    return (b.submitted_at ?? b.created_at).localeCompare(
      a.submitted_at ?? a.created_at,
    );
  });

  const awaiting = claimRows.filter((claim) => isReviewable(claim.status));
  const claimantName = (employeeId: string): string =>
    employeeNameById.get(employeeId) ?? "Someone outside your view";

  // The badge style, the claimant name and the waiting test resolved once per
  // claim. This also replaces a second, separately written mobile-card block
  // that rendered the same rows in a different order with different wording —
  // DataTable produces both layouts from one column list, so they cannot drift.
  const claimTableRows = sortedClaims.map((claim) => ({
    claim,
    status: claimStatusStyle(claim.status),
    claimant: claimantName(claim.employee_id),
    waiting: isReviewable(claim.status),
  }));

  return (
    <div>
      <PageHeader
        title="Expenses"
        description={`${DESCRIPTION} ${activeCompany.name}.`}
      >
        <Button asChild variant="outline" size="sm">
          <Link href="/my/expenses">
            <Coins className="size-4" aria-hidden />
            My claims
          </Link>
        </Button>
        {canManage ? (
          <Button asChild variant="outline" size="sm">
            <Link href="/expenses/rates">
              <SlidersHorizontal className="size-4" aria-hidden />
              Rates and categories
            </Link>
          </Button>
        ) : null}
      </PageHeader>

      {placeholderRates > 0 ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {plural(placeholderRates, "rate")} in force still{" "}
            {placeholderRates === 1 ? "carries" : "carry"} a development placeholder
            as the source. Per diem and mileage lines are priced from
            those rates, so anything approved against them is being paid at a figure
            nobody authorised.{" "}
            {canManage ? (
              <Link href="/expenses/rates" className="underline underline-offset-4">
                Replace them before approving anything.
              </Link>
            ) : (
              "Ask whoever configures expense rates to replace them before approving anything."
            )}
          </span>
        </div>
      ) : null}

      <p className="mb-4 text-sm text-muted-foreground">
        {plural(claimRows.length, "claim")} in this company, {awaiting.length} of
        them waiting on a reviewer — those are listed first. The claimed and
        approved figures are kept by the database from the lines; nothing on
        this page adds them up.
      </p>

      <DataTable
        columns={[
          {
            key: "reference",
            header: "Reference",
            hideLabelInCard: true,
            cell: (r) => (
              <>
                <Link
                  href={`/expenses/${r.claim.id}`}
                  className="font-mono text-xs underline-offset-4 hover:underline"
                >
                  {r.claim.reference ?? "No reference"}
                </Link>
                <span className="block max-w-[16rem] truncate text-xs text-muted-foreground">
                  {r.claim.title}
                </span>
              </>
            ),
          },
          {
            key: "claimant",
            header: "Claimant",
            cell: (r) => r.claimant,
          },
          {
            key: "period",
            header: "Period",
            hideOnMobile: true,
            cell: (r) => (
              <span className="whitespace-nowrap text-muted-foreground">
                {periodLabel(
                  r.claim.claim_period_start,
                  r.claim.claim_period_end,
                )}
              </span>
            ),
          },
          {
            key: "claimed",
            header: "Claimed",
            align: "right",
            cell: (r) => (
              <span className="whitespace-nowrap tabular-nums">
                {formatMoney(r.claim.total_claimed, r.claim.currency_code)}
              </span>
            ),
          },
          {
            key: "approved",
            header: "Approved",
            align: "right",
            cell: (r) =>
              // Nothing is shown as approved before a reviewer has been near
              // it — a zero here would read as "approved nothing".
              r.claim.status === "draft" || r.claim.status === "submitted" ? (
                <span className="text-muted-foreground">Not reviewed</span>
              ) : (
                <span className="whitespace-nowrap tabular-nums">
                  {formatMoney(r.claim.total_approved, r.claim.currency_code)}
                </span>
              ),
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => <StatusBadge {...r.status} />,
          },
          {
            key: "open",
            header: "Open",
            align: "right",
            hideLabelInCard: true,
            cell: (r) => (
              <Button asChild variant="outline" size="xs">
                <Link href={`/expenses/${r.claim.id}`}>Open</Link>
              </Button>
            ),
          },
        ]}
        rows={claimTableRows}
        rowKey={(r) => r.claim.id}
        // The tint repeats what the status column already says in words.
        rowClassName={(r) =>
          r.waiting ? "bg-[var(--status-warn-surface)]" : undefined
        }
        // Already ordered waiting-first by the query, and capped there.
        params={{
          page: 1,
          pageSize: Math.max(claimTableRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/expenses"
        total={claimTableRows.length}
        caption="Expense and travel claims"
        emptyTitle="No claims"
        emptyDescription="Nobody has raised a travel or expense claim in this company yet."
      />
    </div>
  );
}
