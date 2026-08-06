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

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Claims</CardTitle>
            <CardDescription>
              {plural(claimRows.length, "claim")} in this company, {awaiting.length}{" "}
              of them waiting on a reviewer. Claims
              waiting are listed first. The claimed and approved figures are kept by
              the database from the lines; nothing on this page adds them up.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sortedClaims.length === 0 ? (
              <EmptyState
                title="No claims"
                description="Nobody has raised a travel or expense claim in this company yet."
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-lg border md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Reference</TableHead>
                        <TableHead>Claimant</TableHead>
                        <TableHead>Period</TableHead>
                        <TableHead className="text-right">Claimed</TableHead>
                        <TableHead className="text-right">Approved</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="w-20 text-right">Open</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedClaims.map((claim) => {
                        const status = claimStatusStyle(claim.status);
                        const waiting = isReviewable(claim.status);
                        return (
                          <TableRow
                            key={claim.id}
                            // Awaiting a reviewer, so the row carries the same
                            // warn surface its status badge does. A static
                            // class rather than the tone helper: Tailwind
                            // cannot build a class name from a runtime value.
                            className={
                              waiting ? "bg-[var(--status-warn-surface)]" : undefined
                            }
                          >
                            <TableCell className="font-mono text-xs">
                              <Link
                                href={`/expenses/${claim.id}`}
                                className="underline-offset-4 hover:underline"
                              >
                                {claim.reference ?? "No reference"}
                              </Link>
                              <span className="block max-w-[16rem] truncate font-sans text-xs text-muted-foreground">
                                {claim.title}
                              </span>
                            </TableCell>
                            <TableCell>{claimantName(claim.employee_id)}</TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {periodLabel(
                                claim.claim_period_start,
                                claim.claim_period_end,
                              )}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {formatMoney(claim.total_claimed, claim.currency_code)}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {claim.status === "draft" ||
                              claim.status === "submitted" ? (
                                <span className="text-muted-foreground">
                                  Not reviewed
                                </span>
                              ) : (
                                formatMoney(claim.total_approved, claim.currency_code)
                              )}
                            </TableCell>
                            <TableCell>
                              <StatusBadge {...status} />
                            </TableCell>
                            <TableCell className="text-right">
                              <Button asChild variant="outline" size="xs">
                                <Link href={`/expenses/${claim.id}`}>Open</Link>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 md:hidden">
                  {sortedClaims.map((claim) => {
                    const status = claimStatusStyle(claim.status);
                    return (
                      <Link
                        key={claim.id}
                        href={`/expenses/${claim.id}`}
                        className="rounded-lg border p-3 transition-colors hover:bg-muted/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs">
                            {claim.reference ?? "No reference"}
                          </span>
                          <StatusBadge {...status} />
                        </div>
                        <p className="mt-1 font-medium">{claim.title}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {claimantName(claim.employee_id)} ·{" "}
                          {periodLabel(
                            claim.claim_period_start,
                            claim.claim_period_end,
                          )}
                        </p>
                        <p className="mt-2 text-sm tabular-nums">
                          Claimed{" "}
                          {formatMoney(claim.total_claimed, claim.currency_code)}
                          {claim.status === "draft" || claim.status === "submitted"
                            ? " · not reviewed"
                            : ` · approved ${formatMoney(
                                claim.total_approved,
                                claim.currency_code,
                              )}`}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
