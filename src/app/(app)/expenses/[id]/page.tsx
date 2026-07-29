import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CopyCheck, Paperclip } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import type { Tables } from "@/lib/database/database.types";
import { employeeDisplayName } from "@/domains/employees/queries";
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
  advanceStatusStyle,
  claimStatusStyle,
  formatDate,
  formatDateTime,
  formatMoney,
  isReviewable,
  lineTypeStyle,
  plural,
  pricingBasis,
  titleise,
  travelStatusStyle,
} from "../format";
import { ClaimDecisionActions, ReviewLineDialog } from "../expense-forms";

export const metadata: Metadata = { title: "Expense claim" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

type LineRow = Tables<"expense_lines">;

/** A line this one may be a repeat of, described well enough to go and look. */
interface DuplicateTarget {
  description: string;
  expenseDate: string;
  amount: number;
  currency: string;
  claimReference: string | null;
  claimId: string;
  sameClaim: boolean;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-md border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
      {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/** The duplicate warning, in the same words wherever it appears. */
function DuplicateNotice({ target }: { target: DuplicateTarget | null }) {
  return (
    <p className="mt-1 flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <CopyCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>
        {target === null ? (
          <>
            Possible duplicate: the database matched this against another line it
            can see but your account cannot. Ask before deciding it.
          </>
        ) : (
          <>
            Possible duplicate of &ldquo;{target.description}&rdquo; on{" "}
            {formatDate(target.expenseDate)} for{" "}
            {formatMoney(target.amount, target.currency)}
            {target.sameClaim
              ? " on this same claim"
              : ` on claim ${target.claimReference ?? "with no reference"}`}
            . Two identical fares on one day are ordinary — this is a prompt to
            look, not a finding.
          </>
        )}
      </span>
    </p>
  );
}

/**
 * One expense claim, line by line.
 *
 * Every figure here is read from the database. `app.price_expense_line` owns the
 * amount on a per diem or mileage line and `app.sync_expense_claim_totals` owns
 * the claim totals, so a per diem line shows the days it was priced from rather
 * than an arithmetic this page could get wrong.
 */
export default async function ExpenseClaimPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requirePermission(PERMISSIONS.EXPENSES_READ);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: claim } = await supabase
    .from("expense_claims")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  // RLS hides claims outside the caller's scope; treat them as missing.
  if (!claim) notFound();

  const canApprove = ctx.permissions.has(PERMISSIONS.EXPENSES_APPROVE);
  const canManage = ctx.permissions.has(PERMISSIONS.EXPENSES_MANAGE);
  const canPay = ctx.permissions.has(PERMISSIONS.EXPENSES_PAY);
  const canReviewLines = canApprove || canManage;
  const currency = claim.currency_code;

  const [
    { data: lines },
    { data: categories },
    { data: claimant },
    { data: trip },
    { data: advances },
  ] = await Promise.all([
    supabase
      .from("expense_lines")
      .select("*")
      .eq("claim_id", claim.id)
      .order("expense_date")
      .limit(500),
    supabase
      .from("expense_categories")
      .select("*")
      .or(`company_id.eq.${claim.company_id},company_id.is.null`)
      .limit(300),
    supabase
      .from("employees")
      .select("id, employee_number, first_name, surname, preferred_name")
      .eq("id", claim.employee_id)
      .maybeSingle(),
    claim.travel_request_id
      ? supabase
          .from("travel_requests")
          .select("*")
          .eq("id", claim.travel_request_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("travel_advances")
      .select("*")
      .eq("company_id", claim.company_id)
      .eq("employee_id", claim.employee_id)
      .order("requested_on", { ascending: false })
      .limit(20),
  ]);

  const lineRows: LineRow[] = lines ?? [];
  const categoryById = new Map((categories ?? []).map((row) => [row.id, row]));

  // The line each suspected duplicate matches. It can sit on another claim, so
  // it is fetched by id rather than looked for among the lines on screen.
  const duplicateIds = [
    ...new Set(
      lineRows
        .map((line) => line.duplicate_of_line_id)
        .filter((value): value is string => value !== null),
    ),
  ];
  const { data: matchedLines } = duplicateIds.length
    ? await supabase
        .from("expense_lines")
        .select(
          "id, claim_id, description, expense_date, amount_claimed, currency_code",
        )
        .in("id", duplicateIds)
    : {
        data: [] as {
          id: string;
          claim_id: string;
          description: string;
          expense_date: string;
          amount_claimed: number;
          currency_code: string;
        }[],
      };

  const matchedClaimIds = [
    ...new Set((matchedLines ?? []).map((line) => line.claim_id)),
  ];
  const { data: matchedClaims } = matchedClaimIds.length
    ? await supabase
        .from("expense_claims")
        .select("id, reference")
        .in("id", matchedClaimIds)
    : { data: [] as { id: string; reference: string | null }[] };

  const matchedClaimById = new Map(
    (matchedClaims ?? []).map((row) => [row.id, row]),
  );
  const duplicateById = new Map<string, DuplicateTarget>(
    (matchedLines ?? []).map((line) => [
      line.id,
      {
        description: line.description,
        expenseDate: line.expense_date,
        amount: Number(line.amount_claimed),
        currency: line.currency_code,
        claimReference: matchedClaimById.get(line.claim_id)?.reference ?? null,
        claimId: line.claim_id,
        sameClaim: line.claim_id === claim.id,
      },
    ]),
  );

  const actorIds = [
    ...new Set(
      [claim.submitted_by, claim.approved_by].filter(
        (value): value is string => value !== null,
      ),
    ),
  ];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", actorIds)
    : { data: [] as { id: string; full_name: string }[] };
  const actorNameById = new Map(
    (actors ?? []).map((actor) => [actor.id, actor.full_name]),
  );

  const status = claimStatusStyle(claim.status);
  const reviewable = isReviewable(claim.status);
  const unreviewed = lineRows.filter((line) => line.amount_approved === null);
  const duplicates = lineRows.filter((line) => line.is_duplicate_suspected);
  const missingReceipts = lineRows.filter((line) => {
    if (line.line_type !== "receipt") return false;
    const category = categoryById.get(line.category_id);
    if (!category?.requires_receipt) return false;
    if (line.receipt_document_id !== null) return false;
    const amount = Number(line.amount_approved ?? line.amount_claimed);
    return amount > Number(category.receipt_threshold ?? 0);
  });
  const linkedAdvances = (advances ?? []).filter(
    (advance) => advance.travel_request_id === claim.travel_request_id,
  );

  const claimantLabel = claimant
    ? `${employeeDisplayName(claimant)}${
        claimant.employee_number ? ` (${claimant.employee_number})` : ""
      }`
    : "Someone outside your view";

  return (
    <div>
      <PageHeader
        title={claim.reference ?? "Expense claim"}
        description={`${claim.title} · ${claimantLabel}`}
      >
        <Button asChild variant="ghost">
          <Link href="/expenses">← All claims</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant="outline">{currency}</Badge>
        <span className="text-sm text-muted-foreground">
          {claim.claim_period_start || claim.claim_period_end
            ? `${formatDate(claim.claim_period_start)} – ${formatDate(
                claim.claim_period_end,
              )}`
            : "No claim period stated"}
          {claim.submitted_at
            ? ` · submitted ${formatDateTime(claim.submitted_at)}`
            : " · not yet submitted"}
        </span>
      </div>

      <div className="mb-6">
        <ClaimDecisionActions
          claimId={claim.id}
          status={claim.status}
          canApprove={canApprove}
          canPay={canPay}
        />
      </div>

      {reviewable && unreviewed.length > 0 ? (
        <div
          role="note"
          className="mb-4 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {plural(unreviewed.length, "line")} still without a decision. The
            database refuses to approve a claim while any line is unreviewed, so
            each one below needs an amount before this claim can go anywhere.
          </span>
        </div>
      ) : null}

      {reviewable && missingReceipts.length > 0 ? (
        <div
          role="note"
          className="mb-4 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          <Paperclip className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {plural(missingReceipts.length, "line")} above its category&rsquo;s
            receipt threshold with nothing attached. Approval will be refused until
            the receipt is there.
          </span>
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* Totals */}
        <Card>
          <CardHeader>
            <CardTitle>Totals</CardTitle>
            <CardDescription>
              Kept in step with the lines by the database. Nothing on this page adds
              them up, and nothing types them in.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                label="Claimed"
                value={formatMoney(claim.total_claimed, currency)}
                note={plural(lineRows.length, "line")}
              />
              <Stat
                label="Approved"
                value={
                  unreviewed.length === lineRows.length && lineRows.length > 0
                    ? "Not reviewed"
                    : formatMoney(claim.total_approved, currency)
                }
                note={
                  unreviewed.length > 0
                    ? `${unreviewed.length} still to decide`
                    : "Every line decided"
                }
              />
              <Stat
                label="Advance offset"
                value={formatMoney(claim.advance_offset, currency)}
                note="Money already drawn against the trip"
              />
              <Stat
                label="Net payable"
                value={formatMoney(claim.net_payable, currency)}
                note={
                  claim.paid_on
                    ? `Paid ${formatDate(claim.paid_on)}${
                        claim.payment_reference ? ` · ${claim.payment_reference}` : ""
                      }`
                    : "Not yet paid"
                }
              />
            </dl>
            {claim.decision_note ? (
              <p className="mt-4 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                <span className="block text-xs uppercase text-muted-foreground">
                  Decision note
                </span>
                {claim.decision_note}
              </p>
            ) : null}
            <p className="mt-3 text-xs text-muted-foreground">
              {claim.submitted_by
                ? `Submitted by ${actorNameById.get(claim.submitted_by) ?? "an unknown user"}. `
                : ""}
              {claim.approved_by
                ? `Decided by ${
                    actorNameById.get(claim.approved_by) ?? "an unknown user"
                  }${claim.approved_at ? ` on ${formatDateTime(claim.approved_at)}` : ""}.`
                : "No decision recorded yet."}
            </p>
          </CardContent>
        </Card>

        {/* Lines */}
        <Card>
          <CardHeader>
            <CardTitle>Lines</CardTitle>
            <CardDescription>
              Per diem and mileage lines show the days or the distance they were
              priced from — the amount belongs to the rate in force on the line&rsquo;s
              date, not to whoever typed the line.
              {duplicates.length > 0
                ? ` ${plural(duplicates.length, "line")} flagged as a possible duplicate; that is a prompt to look, never a refusal.`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {lineRows.length === 0 ? (
              <EmptyState
                title="No lines"
                description="This claim has nothing on it yet, so there is nothing to review."
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-lg border md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Type</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>What it is for</TableHead>
                        <TableHead className="text-right">Claimed</TableHead>
                        <TableHead className="text-right">Approved</TableHead>
                        <TableHead className="w-24 text-right">Decide</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lineRows.map((line) => {
                        const type = lineTypeStyle(line.line_type);
                        const category = categoryById.get(line.category_id);
                        const basis = pricingBasis(line);
                        const claimed = line.amount_in_claim_currency ?? line.amount_claimed;
                        return (
                          <TableRow
                            key={line.id}
                            className={
                              line.is_duplicate_suspected
                                ? "bg-amber-50/70 dark:bg-amber-950/40"
                                : undefined
                            }
                          >
                            <TableCell>
                              <Badge variant={type.variant} className={type.className}>
                                {type.label}
                              </Badge>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {formatDate(line.expense_date)}
                            </TableCell>
                            <TableCell className="max-w-md">
                              <span className="font-medium">{line.description}</span>
                              <span className="block text-xs text-muted-foreground">
                                {category ? category.name : "Uncategorised"}
                                {line.merchant ? ` · ${line.merchant}` : ""}
                                {basis ? ` · ${basis}` : ""}
                              </span>
                              {line.is_duplicate_suspected ? (
                                <DuplicateNotice
                                  target={
                                    line.duplicate_of_line_id
                                      ? (duplicateById.get(line.duplicate_of_line_id) ??
                                        null)
                                      : null
                                  }
                                />
                              ) : null}
                              {line.review_note ? (
                                <span className="mt-1 block text-xs text-muted-foreground">
                                  Reviewer&rsquo;s note: {line.review_note}
                                </span>
                              ) : null}
                              {category?.requires_receipt &&
                              line.line_type === "receipt" &&
                              line.receipt_document_id === null ? (
                                <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300">
                                  No receipt attached — {category.name} requires one
                                  above{" "}
                                  {formatMoney(
                                    category.receipt_threshold ?? 0,
                                    currency,
                                  )}
                                  .
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {formatMoney(claimed, currency)}
                              {line.currency_code !== currency ? (
                                <span className="block text-xs text-muted-foreground">
                                  {formatMoney(line.amount_claimed, line.currency_code)}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {line.amount_approved === null ? (
                                <span className="text-muted-foreground">
                                  Not decided
                                </span>
                              ) : (
                                formatMoney(line.amount_approved, currency)
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {canReviewLines && reviewable ? (
                                <ReviewLineDialog
                                  lineId={line.id}
                                  description={`${line.description} — ${formatDate(
                                    line.expense_date,
                                  )}`}
                                  claimedAmount={claimed}
                                  currency={currency}
                                  currentApproved={line.amount_approved}
                                  currentNote={line.review_note}
                                />
                              ) : null}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 md:hidden">
                  {lineRows.map((line) => {
                    const type = lineTypeStyle(line.line_type);
                    const category = categoryById.get(line.category_id);
                    const basis = pricingBasis(line);
                    const claimed = line.amount_in_claim_currency ?? line.amount_claimed;
                    return (
                      <div
                        key={line.id}
                        className={`rounded-lg border p-3 ${
                          line.is_duplicate_suspected
                            ? "border-amber-300 dark:border-amber-900"
                            : ""
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge variant={type.variant} className={type.className}>
                            {type.label}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {formatDate(line.expense_date)}
                          </span>
                        </div>
                        <p className="mt-1 font-medium">{line.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {category ? category.name : "Uncategorised"}
                          {basis ? ` · ${basis}` : ""}
                        </p>
                        {line.is_duplicate_suspected ? (
                          <DuplicateNotice
                            target={
                              line.duplicate_of_line_id
                                ? (duplicateById.get(line.duplicate_of_line_id) ?? null)
                                : null
                            }
                          />
                        ) : null}
                        <p className="mt-2 text-sm tabular-nums">
                          Claimed {formatMoney(claimed, currency)} ·{" "}
                          {line.amount_approved === null
                            ? "not decided"
                            : `approved ${formatMoney(line.amount_approved, currency)}`}
                        </p>
                        {line.review_note ? (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Reviewer&rsquo;s note: {line.review_note}
                          </p>
                        ) : null}
                        {canReviewLines && reviewable ? (
                          <div className="mt-2">
                            <ReviewLineDialog
                              lineId={line.id}
                              description={`${line.description} — ${formatDate(
                                line.expense_date,
                              )}`}
                              claimedAmount={claimed}
                              currency={currency}
                              currentApproved={line.amount_approved}
                              currentNote={line.review_note}
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* The trip */}
        {trip ? (
          <Card>
            <CardHeader>
              <CardTitle>The trip this claim is against</CardTitle>
              <CardDescription>
                Per diem on this claim is priced from the trip&rsquo;s destination type
                and from whether accommodation or meals were laid on, so these are
                not decoration.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={travelStatusStyle(trip.status).variant}
                  className={travelStatusStyle(trip.status).className}
                >
                  {travelStatusStyle(trip.status).label}
                </Badge>
                <span className="font-mono text-xs">
                  {trip.reference ?? "No reference"}
                </span>
                <span className="text-sm">
                  {trip.destination} · {titleise(trip.destination_type)} ·{" "}
                  {formatDate(trip.depart_on)} – {formatDate(trip.return_on)}
                </span>
              </div>
              <p className="mt-2 text-sm">{trip.purpose}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Accommodation{" "}
                {trip.accommodation_provided
                  ? "provided by the company"
                  : trip.accommodation_required
                    ? "needed and not provided"
                    : "not needed"}{" "}
                · meals {trip.meals_provided ? "provided" : "not provided"}.
              </p>

              {linkedAdvances.length > 0 ? (
                <div className="mt-4 overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Advance</TableHead>
                        <TableHead>Requested</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead className="text-right">
                          Accounted for
                        </TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {linkedAdvances.map((advance) => {
                        const advanceStatus = advanceStatusStyle(advance.status);
                        return (
                          <TableRow key={advance.id}>
                            <TableCell className="text-muted-foreground">
                              Against {trip.reference ?? "this trip"}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {formatDate(advance.requested_on)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {formatMoney(advance.amount, advance.currency_code)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {formatMoney(
                                advance.acquitted_amount,
                                advance.currency_code,
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={advanceStatus.variant}
                                className={advanceStatus.className}
                              >
                                {advanceStatus.label}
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
        ) : null}
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        The database refuses an approval by the claimant, an approval with any line
        undecided, and an approval where a required receipt is missing. Those
        refusals are shown to you word for word rather than being guessed at here.
      </p>
    </div>
  );
}
