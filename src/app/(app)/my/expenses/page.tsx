import type { Metadata } from "next";
import Link from "next/link";
import { Coins, Info } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import type { Tables } from "@/lib/database/database.types";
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
  CLAIMABLE_TRAVEL_STATUSES,
  advanceStatusStyle,
  claimStatusStyle,
  formatDate,
  formatMoney,
  lineTypeStyle,
  plural,
  pricingBasis,
  titleise,
  travelStatusStyle,
} from "@/app/(app)/expenses/format";
import {
  AddExpenseLineDialog,
  NewClaimDialog,
  SubmitClaimButton,
  TravelAdvanceDialog,
  TravelRequestDialog,
  type Option,
} from "@/app/(app)/expenses/expense-forms";

export const metadata: Metadata = { title: "My expenses" };

const DESCRIPTION =
  "Your travel requests and expense claims, and what has been decided about them.";

type LineRow = Tables<"expense_lines">;

/**
 * The employee's own travel and expenses.
 *
 * The claim builder deliberately has no amount field for per diem or mileage.
 * Those lines carry days and kilometres, and `app.price_expense_line` writes
 * the figure from the rate in force on the line's date — the amounts shown here
 * are read back from the database after the insert, never computed on the way
 * in. A claimant who could type the amount could choose their own rate.
 */
export default async function MyExpensesPage() {
  const ctx = await getAccessContext();
  const supabase = await getServerSupabase();
  const { data: employeeId } = await supabase.rpc("current_employee_id");

  if (!employeeId) {
    return (
      <div>
        <PageHeader title="My expenses" description={DESCRIPTION} />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account, so there is nothing to claim against."
        />
      </div>
    );
  }

  const { data: employee } = await supabase
    .from("employees")
    .select("id, company_id")
    .eq("id", employeeId)
    .maybeSingle();

  if (!employee) {
    return (
      <div>
        <PageHeader title="My expenses" description={DESCRIPTION} />
        <EmptyState
          title="Employee record unavailable"
          description="Your employee record could not be read, so claims cannot be raised from here."
        />
      </div>
    );
  }

  const canClaim = ctx.permissions.has(PERMISSIONS.EXPENSES_CLAIM);
  const canReadQueue = ctx.permissions.has(PERMISSIONS.EXPENSES_READ);

  const [{ data: claims }, { data: trips }, { data: advances }, { data: categories }, { data: company }] =
    await Promise.all([
      supabase
        .from("expense_claims")
        .select("*")
        .eq("employee_id", employee.id)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("travel_requests")
        .select("*")
        .eq("employee_id", employee.id)
        .order("depart_on", { ascending: false })
        .limit(50),
      supabase
        .from("travel_advances")
        .select("*")
        .eq("employee_id", employee.id)
        .order("requested_on", { ascending: false })
        .limit(50),
      supabase
        .from("expense_categories")
        .select("id, code, name, company_id, is_archived, requires_receipt")
        .or(`company_id.eq.${employee.company_id},company_id.is.null`)
        .order("code")
        .limit(300),
      supabase
        .from("companies")
        .select("id, default_currency_code")
        .eq("id", employee.company_id)
        .maybeSingle(),
    ]);

  const claimRows = claims ?? [];
  const tripRows = trips ?? [];
  const advanceRows = advances ?? [];
  const defaultCurrency = company?.default_currency_code ?? "USD";

  const claimIds = claimRows.map((claim) => claim.id);
  const { data: lines } = claimIds.length
    ? await supabase
        .from("expense_lines")
        .select("*")
        .in("claim_id", claimIds)
        .order("expense_date")
        .limit(1000)
    : { data: [] as LineRow[] };

  const linesByClaim = new Map<string, LineRow[]>();
  for (const line of lines ?? []) {
    const existing = linesByClaim.get(line.claim_id);
    if (existing) existing.push(line);
    else linesByClaim.set(line.claim_id, [line]);
  }

  const categoryOptions: Option[] = (categories ?? [])
    .filter((category) => !category.is_archived)
    .map((category) => ({
      id: category.id,
      label: `${category.code} — ${category.name}${
        category.requires_receipt ? " (receipt required)" : ""
      }`,
    }));
  const categoryNameById = new Map(
    (categories ?? []).map((category) => [category.id, category.name]),
  );

  const tripOptions: Option[] = tripRows
    .filter((trip) =>
      (CLAIMABLE_TRAVEL_STATUSES as readonly string[]).includes(trip.status),
    )
    .map((trip) => ({
      id: trip.id,
      label: `${trip.reference ?? "Trip"} — ${trip.destination} (${formatDate(
        trip.depart_on,
      )})`,
    }));

  const drafts = claimRows.filter((claim) => claim.status === "draft");
  const submitted = claimRows.filter((claim) => claim.status !== "draft");

  const renderLines = (claim: Tables<"expense_claims">) => {
    const claimLines = linesByClaim.get(claim.id) ?? [];
    if (claimLines.length === 0) {
      return (
        <p className="text-sm text-muted-foreground">
          Nothing on this claim yet. A claim with no lines cannot be submitted.
        </p>
      );
    }
    return (
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>What it is for</TableHead>
              <TableHead className="text-right">Claimed</TableHead>
              <TableHead className="text-right">Approved</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {claimLines.map((line) => {
              const type = lineTypeStyle(line.line_type);
              const basis = pricingBasis(line);
              return (
                <TableRow key={line.id}>
                  <TableCell>
                    <Badge variant={type.variant} className={type.className}>
                      {type.label}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDate(line.expense_date)}
                  </TableCell>
                  <TableCell className="max-w-sm">
                    <span className="font-medium">{line.description}</span>
                    <span className="block text-xs text-muted-foreground">
                      {categoryNameById.get(line.category_id) ?? "Uncategorised"}
                      {basis ? ` · ${basis}` : ""}
                    </span>
                    {line.review_note ? (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Reviewer&rsquo;s note: {line.review_note}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    {formatMoney(
                      line.amount_in_claim_currency ?? line.amount_claimed,
                      claim.currency_code,
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    {line.amount_approved === null ? (
                      <span className="text-muted-foreground">Not decided</span>
                    ) : (
                      formatMoney(line.amount_approved, claim.currency_code)
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    );
  };

  return (
    <div>
      <PageHeader title="My expenses" description={DESCRIPTION}>
        {canReadQueue ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/expenses">
              <Coins className="size-4" aria-hidden />
              All claims
            </Link>
          </Button>
        ) : null}
        {canClaim ? (
          <>
            <TravelRequestDialog
              companyId={employee.company_id}
              employeeId={employee.id}
              defaultCurrency={defaultCurrency}
            />
            <NewClaimDialog
              companyId={employee.company_id}
              employeeId={employee.id}
              defaultCurrency={defaultCurrency}
              trips={tripOptions}
            />
          </>
        ) : null}
      </PageHeader>

      {canClaim ? null : (
        <div
          role="note"
          className="mb-4 flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Your account does not hold{" "}
            <span className="font-mono text-xs">expenses.claim</span>, so you can see
            what has been raised for you but cannot raise anything new here.
          </span>
        </div>
      )}

      <div className="grid gap-6">
        {/* Drafts — the claim builder */}
        <Card>
          <CardHeader>
            <CardTitle>Claims you are still building</CardTitle>
            <CardDescription>
              A per diem line asks for days and a mileage line asks for kilometres.
              Neither has an amount field: the figure comes from the rate in force
              on the line&rsquo;s date, and the amount shown is the one the database
              wrote after the line was saved.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {drafts.length === 0 ? (
              <EmptyState
                title="No drafts"
                description={
                  canClaim
                    ? "Start a claim, add its lines, then submit it. Nothing is visible to a reviewer until you submit."
                    : "You have no draft claims."
                }
              />
            ) : (
              <div className="grid gap-6">
                {drafts.map((claim) => {
                  const claimLines = linesByClaim.get(claim.id) ?? [];
                  const status = claimStatusStyle(claim.status);
                  return (
                    <div key={claim.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium">{claim.title}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {claim.reference ?? "No reference yet"} ·{" "}
                            {claim.currency_code}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                          {canClaim ? (
                            <>
                              <AddExpenseLineDialog
                                claimId={claim.id}
                                claimCurrency={claim.currency_code}
                                categories={categoryOptions}
                              />
                              <SubmitClaimButton
                                claimId={claim.id}
                                lineCount={claimLines.length}
                              />
                            </>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-2 text-sm tabular-nums">
                        {plural(claimLines.length, "line")} ·{" "}
                        {formatMoney(claim.total_claimed, claim.currency_code)} claimed
                        so far
                      </p>
                      <div className="mt-3">{renderLines(claim)}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Submitted and decided */}
        <Card>
          <CardHeader>
            <CardTitle>Claims you have submitted</CardTitle>
            <CardDescription>
              Once a claim is submitted its lines are the reviewer&rsquo;s to decide;
              a decided claim&rsquo;s lines cannot be changed at all. Any note against a
              line explains why less than the claimed amount was approved.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {submitted.length === 0 ? (
              <EmptyState
                title="Nothing submitted"
                description="You have not sent a claim for review yet."
              />
            ) : (
              <div className="grid gap-6">
                {submitted.map((claim) => {
                  const status = claimStatusStyle(claim.status);
                  return (
                    <div key={claim.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium">{claim.title}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {claim.reference ?? "No reference"} · {claim.currency_code}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                          {canReadQueue ? (
                            <Button asChild variant="outline" size="xs">
                              <Link href={`/expenses/${claim.id}`}>Open</Link>
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-2 text-sm tabular-nums">
                        Claimed{" "}
                        {formatMoney(claim.total_claimed, claim.currency_code)}
                        {claim.status === "submitted"
                          ? " · not reviewed yet"
                          : ` · approved ${formatMoney(
                              claim.total_approved,
                              claim.currency_code,
                            )}`}
                        {Number(claim.advance_offset) > 0
                          ? ` · less an advance of ${formatMoney(
                              claim.advance_offset,
                              claim.currency_code,
                            )}`
                          : ""}
                        {claim.paid_on
                          ? ` · paid ${formatDate(claim.paid_on)}`
                          : ""}
                      </p>
                      {claim.decision_note ? (
                        <p className="mt-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                          <span className="block text-xs uppercase text-muted-foreground">
                            What the reviewer said
                          </span>
                          {claim.decision_note}
                        </p>
                      ) : null}
                      <div className="mt-3">{renderLines(claim)}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Travel */}
        <Card>
          <CardHeader>
            <CardTitle>Your travel</CardTitle>
            <CardDescription>
              The destination type and whether meals or accommodation were provided
              decide what a per diem line against the trip is worth, so they are
              recorded on the request rather than argued about afterwards.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {tripRows.length === 0 ? (
              <EmptyState
                title="No travel requests"
                description={
                  canClaim
                    ? "Raise a request before you travel. A claim linked to a trip is priced from it."
                    : "You have no travel requests."
                }
              />
            ) : (
              <div className="grid gap-3">
                {tripRows.map((trip) => {
                  const status = travelStatusStyle(trip.status);
                  const tripAdvances = advanceRows.filter(
                    (advance) => advance.travel_request_id === trip.id,
                  );
                  return (
                    <div key={trip.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium">
                            {trip.destination} · {titleise(trip.destination_type)}
                          </p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {trip.reference ?? "No reference"} ·{" "}
                            {formatDate(trip.depart_on)} – {formatDate(trip.return_on)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={status.variant} className={status.className}>
                            {status.label}
                          </Badge>
                          {canClaim &&
                          trip.status !== "rejected" &&
                          trip.status !== "cancelled" ? (
                            <TravelAdvanceDialog
                              travelRequestId={trip.id}
                              tripLabel={trip.destination}
                              defaultCurrency={trip.currency_code ?? defaultCurrency}
                            />
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-2 text-sm">{trip.purpose}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Accommodation{" "}
                        {trip.accommodation_provided
                          ? "provided"
                          : trip.accommodation_required
                            ? "needed, not provided"
                            : "not needed"}{" "}
                        · meals {trip.meals_provided ? "provided" : "not provided"}.
                      </p>
                      {tripAdvances.length > 0 ? (
                        <ul className="mt-2 grid gap-1 text-sm">
                          {tripAdvances.map((advance) => {
                            const advanceStatus = advanceStatusStyle(advance.status);
                            return (
                              <li
                                key={advance.id}
                                className="flex flex-wrap items-center gap-2"
                              >
                                <Badge
                                  variant={advanceStatus.variant}
                                  className={advanceStatus.className}
                                >
                                  {advanceStatus.label}
                                </Badge>
                                <span className="tabular-nums">
                                  {formatMoney(advance.amount, advance.currency_code)}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  requested {formatDate(advance.requested_on)} ·
                                  accounted for{" "}
                                  {formatMoney(
                                    advance.acquitted_amount,
                                    advance.currency_code,
                                  )}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Nobody can approve their own claim, and every line has to be decided before
        a claim can be approved at all. If a line is approved at less than you
        claimed, the reason is recorded against it and you can read it here.
      </p>
    </div>
  );
}
