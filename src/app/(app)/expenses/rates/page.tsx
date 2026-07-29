import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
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
  PLACEHOLDER_WARNING,
  effectiveWindow,
  formatDate,
  formatDateTime,
  formatMoney,
  formatRate,
  isPlaceholderSource,
  plural,
  rateIsCurrent,
  titleise,
} from "../format";
import {
  ExpenseCategoryDialog,
  MileageRateDialog,
  PerDiemRateDialog,
  PlaceholderRateNotice,
  type Option,
} from "../expense-forms";

export const metadata: Metadata = { title: "Expense rates" };

const DESCRIPTION =
  "Per diem and mileage rates, the categories claims are coded to, and where every figure came from.";

/** The provenance cell: the source, and whether it is one anybody approved. */
function Source({
  source,
  approvedBy,
  approvedAt,
}: {
  source: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
}) {
  const placeholder = isPlaceholderSource(source);
  return (
    <div className="max-w-sm">
      {placeholder ? (
        <p className="flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            <span className="font-medium">Development placeholder.</span>{" "}
            {PLACEHOLDER_WARNING}
          </span>
        </p>
      ) : null}
      <p className={placeholder ? "mt-1 text-xs text-muted-foreground" : "text-xs"}>
        {source ?? "No source recorded — which is itself a problem."}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {approvedBy
          ? `Approved by ${approvedBy}${
              approvedAt ? ` on ${formatDateTime(approvedAt)}` : ""
            }`
          : "No approver recorded"}
      </p>
    </div>
  );
}

/**
 * Rates are configuration with a source and an approver, for the same reason
 * statutory payroll rates are: a subsistence figure with no provenance is
 * somebody's guess, and it is being paid to people. Anything still carrying a
 * development placeholder is shown as the defect it is, on the row itself as
 * well as at the top of the page.
 */
export default async function ExpenseRatesPage() {
  const ctx = await requirePermission(PERMISSIONS.EXPENSES_MANAGE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Expense rates" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const [{ data: perDiem }, { data: mileage }, { data: categories }, { data: grades }] =
    await Promise.all([
      supabase
        .from("per_diem_rates")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("destination_type")
        .order("effective_from", { ascending: false })
        .limit(300),
      supabase
        .from("mileage_rates")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("vehicle_type")
        .order("effective_from", { ascending: false })
        .limit(300),
      supabase
        .from("expense_categories")
        .select("*")
        .or(`company_id.eq.${activeCompany.id},company_id.is.null`)
        .order("code")
        .limit(300),
      supabase
        .from("job_grades")
        .select("id, name")
        .eq("company_id", activeCompany.id)
        .eq("is_archived", false)
        .order("level_rank")
        .limit(200),
    ]);

  const perDiemRows = perDiem ?? [];
  const mileageRows = mileage ?? [];
  const categoryRows = categories ?? [];

  const approverIds = [
    ...new Set(
      [
        ...perDiemRows.map((rate) => rate.approved_by),
        ...mileageRows.map((rate) => rate.approved_by),
      ].filter((value): value is string => value !== null),
    ),
  ];
  const { data: approvers } = approverIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", approverIds)
    : { data: [] as { id: string; full_name: string }[] };
  const approverNameById = new Map(
    (approvers ?? []).map((approver) => [approver.id, approver.full_name]),
  );
  const gradeNameById = new Map(
    (grades ?? []).map((grade) => [grade.id, grade.name]),
  );

  const placeholderCount = [...perDiemRows, ...mileageRows].filter((rate) =>
    isPlaceholderSource(rate.source_reference),
  ).length;

  const gradeOptions: Option[] = (grades ?? []).map((grade) => ({
    id: grade.id,
    label: grade.name,
  }));

  return (
    <div>
      <PageHeader
        title="Expense rates"
        description={`${DESCRIPTION} ${activeCompany.name}.`}
      >
        <Button asChild variant="ghost">
          <Link href="/expenses">← Claims</Link>
        </Button>
      </PageHeader>

      {placeholderCount > 0 ? (
        <div className="mb-4">
          <PlaceholderRateNotice count={placeholderCount} />
        </div>
      ) : null}

      <div className="grid gap-6">
        {/* Per diem */}
        <Card>
          <CardHeader>
            <CardTitle>Per diem</CardTitle>
            <CardDescription>
              A per diem line is priced from the version in force on the line&rsquo;s
              date, so adding a new version never repriced a claim already made. A
              grade-specific rate wins over the general one, and the reduced
              amounts apply when the trip records meals or accommodation as
              provided.
            </CardDescription>
            <CardAction>
              <PerDiemRateDialog
                companyId={activeCompany.id}
                defaultCurrency={activeCompany.default_currency_code}
                grades={gradeOptions}
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            {perDiemRows.length === 0 ? (
              <EmptyState
                title="No per diem rates"
                description="Nothing is configured, so the database refuses to price a per diem line at all — which is the right failure, because there is no figure to use."
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-lg border md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Destination</TableHead>
                        <TableHead>Grade</TableHead>
                        <TableHead className="text-right">Daily</TableHead>
                        <TableHead className="text-right">
                          Accommodation / meals provided
                        </TableHead>
                        <TableHead>In force</TableHead>
                        <TableHead>Source and approver</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {perDiemRows.map((rate) => {
                        const current = rateIsCurrent(
                          rate.effective_from,
                          rate.effective_to,
                        );
                        const placeholder = isPlaceholderSource(rate.source_reference);
                        return (
                          <TableRow
                            key={rate.id}
                            className={
                              placeholder && current
                                ? "bg-destructive/10"
                                : current
                                  ? undefined
                                  : "opacity-70"
                            }
                          >
                            <TableCell className="font-medium">
                              {titleise(rate.destination_type)}
                              {rate.destination ? (
                                <span className="block text-xs text-muted-foreground">
                                  {rate.destination}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {rate.grade_id
                                ? (gradeNameById.get(rate.grade_id) ?? "A grade")
                                : "All grades"}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {formatMoney(rate.daily_amount, rate.currency_code)}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums text-muted-foreground">
                              {formatMoney(
                                rate.accommodation_provided_amount,
                                rate.currency_code,
                              )}{" "}
                              /{" "}
                              {formatMoney(
                                rate.meals_provided_amount,
                                rate.currency_code,
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {effectiveWindow(rate.effective_from, rate.effective_to)}
                              <Badge
                                variant={current ? "secondary" : "outline"}
                                className="ml-2"
                              >
                                {current ? "Current" : "Superseded"}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Source
                                source={rate.source_reference}
                                approvedBy={
                                  rate.approved_by
                                    ? (approverNameById.get(rate.approved_by) ??
                                      "An unknown user")
                                    : null
                                }
                                approvedAt={rate.approved_at}
                              />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 md:hidden">
                  {perDiemRows.map((rate) => {
                    const current = rateIsCurrent(
                      rate.effective_from,
                      rate.effective_to,
                    );
                    return (
                      <div
                        key={rate.id}
                        className={`rounded-lg border p-3 ${
                          isPlaceholderSource(rate.source_reference) && current
                            ? "border-destructive/40 bg-destructive/5"
                            : ""
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">
                            {titleise(rate.destination_type)}
                          </span>
                          <Badge variant={current ? "secondary" : "outline"}>
                            {current ? "Current" : "Superseded"}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm tabular-nums">
                          {formatMoney(rate.daily_amount, rate.currency_code)} a day ·{" "}
                          {rate.grade_id
                            ? (gradeNameById.get(rate.grade_id) ?? "A grade")
                            : "all grades"}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {effectiveWindow(rate.effective_from, rate.effective_to)}
                        </p>
                        <div className="mt-2">
                          <Source
                            source={rate.source_reference}
                            approvedBy={
                              rate.approved_by
                                ? (approverNameById.get(rate.approved_by) ??
                                  "An unknown user")
                                : null
                            }
                            approvedAt={rate.approved_at}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Mileage */}
        <Card>
          <CardHeader>
            <CardTitle>Mileage</CardTitle>
            <CardDescription>
              Everything up to the threshold is paid at the headline rate and the
              remainder at the tapered one. That arithmetic belongs to the
              database, which is why a mileage line asks the claimant for
              kilometres and nothing else.
            </CardDescription>
            <CardAction>
              <MileageRateDialog
                companyId={activeCompany.id}
                defaultCurrency={activeCompany.default_currency_code}
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            {mileageRows.length === 0 ? (
              <EmptyState
                title="No mileage rates"
                description="Nothing is configured, so a mileage line cannot be priced. Add the approved rate before anybody claims distance."
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-lg border md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Vehicle</TableHead>
                        <TableHead className="text-right">Per km</TableHead>
                        <TableHead className="text-right">Taper</TableHead>
                        <TableHead>In force</TableHead>
                        <TableHead>Source and approver</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {mileageRows.map((rate) => {
                        const current = rateIsCurrent(
                          rate.effective_from,
                          rate.effective_to,
                        );
                        const placeholder = isPlaceholderSource(rate.source_reference);
                        return (
                          <TableRow
                            key={rate.id}
                            className={
                              placeholder && current
                                ? "bg-destructive/10"
                                : current
                                  ? undefined
                                  : "opacity-70"
                            }
                          >
                            <TableCell className="font-medium">
                              {titleise(rate.vehicle_type)}
                              {rate.engine_size_cc ? (
                                <span className="block text-xs text-muted-foreground">
                                  {rate.engine_size_cc} cc
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {formatRate(rate.rate_per_km, rate.currency_code)}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums text-muted-foreground">
                              {rate.threshold_km === null
                                ? "Flat rate"
                                : `Beyond ${rate.threshold_km} km: ${formatRate(
                                    rate.rate_above_threshold ?? rate.rate_per_km,
                                    rate.currency_code,
                                  )}`}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {effectiveWindow(rate.effective_from, rate.effective_to)}
                              <Badge
                                variant={current ? "secondary" : "outline"}
                                className="ml-2"
                              >
                                {current ? "Current" : "Superseded"}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Source
                                source={rate.source_reference}
                                approvedBy={
                                  rate.approved_by
                                    ? (approverNameById.get(rate.approved_by) ??
                                      "An unknown user")
                                    : null
                                }
                                approvedAt={rate.approved_at}
                              />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 md:hidden">
                  {mileageRows.map((rate) => {
                    const current = rateIsCurrent(
                      rate.effective_from,
                      rate.effective_to,
                    );
                    return (
                      <div
                        key={rate.id}
                        className={`rounded-lg border p-3 ${
                          isPlaceholderSource(rate.source_reference) && current
                            ? "border-destructive/40 bg-destructive/5"
                            : ""
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">
                            {titleise(rate.vehicle_type)}
                          </span>
                          <Badge variant={current ? "secondary" : "outline"}>
                            {current ? "Current" : "Superseded"}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm tabular-nums">
                          {formatRate(rate.rate_per_km, rate.currency_code)} per km
                          {rate.threshold_km === null
                            ? ""
                            : ` · beyond ${rate.threshold_km} km at ${formatRate(
                                rate.rate_above_threshold ?? rate.rate_per_km,
                                rate.currency_code,
                              )}`}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {effectiveWindow(rate.effective_from, rate.effective_to)}
                        </p>
                        <div className="mt-2">
                          <Source
                            source={rate.source_reference}
                            approvedBy={
                              rate.approved_by
                                ? (approverNameById.get(rate.approved_by) ??
                                  "An unknown user")
                                : null
                            }
                            approvedAt={rate.approved_at}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Categories */}
        <Card>
          <CardHeader>
            <CardTitle>Categories</CardTitle>
            <CardDescription>
              {plural(categoryRows.length, "category")}. The receipt rule set here
              is what the database checks at approval: a line above its
              category&rsquo;s threshold with nothing attached stops the claim being
              approved at all.
            </CardDescription>
            <CardAction>
              <ExpenseCategoryDialog companyId={activeCompany.id} />
            </CardAction>
          </CardHeader>
          <CardContent>
            {categoryRows.length === 0 ? (
              <EmptyState
                title="No categories"
                description="Lines are coded to a category, so nothing can be claimed until at least one exists."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Receipt</TableHead>
                      <TableHead className="text-right">Max per claim</TableHead>
                      <TableHead>GL</TableHead>
                      <TableHead className="w-20 text-right">Edit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {categoryRows.map((category) => (
                      <TableRow
                        key={category.id}
                        className={category.is_archived ? "opacity-60" : undefined}
                      >
                        <TableCell className="font-mono text-xs">
                          {category.code}
                          {category.company_id === null ? (
                            <Badge variant="outline" className="ml-2">
                              Group
                            </Badge>
                          ) : null}
                        </TableCell>
                        <TableCell className="font-medium">
                          {category.name}
                          {category.is_taxable ? (
                            <span className="block text-xs text-muted-foreground">
                              Taxable when reimbursed
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {category.requires_receipt
                            ? `Required above ${formatMoney(
                                category.receipt_threshold ?? 0,
                                activeCompany.default_currency_code,
                              )}`
                            : "Not required"}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {formatMoney(
                            category.max_per_claim,
                            activeCompany.default_currency_code,
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {category.gl_account ?? "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          {category.company_id === null ? (
                            <span className="text-xs text-muted-foreground">
                              Group-wide
                            </span>
                          ) : (
                            <ExpenseCategoryDialog
                              companyId={activeCompany.id}
                              category={{
                                id: category.id,
                                code: category.code,
                                name: category.name,
                                description: category.description,
                                requires_receipt: category.requires_receipt,
                                receipt_threshold: category.receipt_threshold,
                                max_per_claim: category.max_per_claim,
                                gl_account: category.gl_account,
                                is_taxable: category.is_taxable,
                                is_archived: category.is_archived,
                              }}
                            />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Rates are never edited in place. Adding a version closes the previous one
        the day before it starts, so a claim already priced keeps the figure it was
        priced at — as at {formatDate(new Date().toISOString().slice(0, 10))}.
      </p>
    </div>
  );
}
