import { Fragment } from "react";
import type { Metadata } from "next";
import { TriangleAlert } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { formatDate, humanise } from "@/domains/employees/format";
import type { StatutoryRuleSetRow, TaxBandRow } from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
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
  ManageBandsDialog,
  NewDeductionTypeDialog,
  NewEarningTypeDialog,
  NewExchangeRateDialog,
  NewPayrollGroupDialog,
  NewPayrollPeriodDialog,
  StatutoryRuleDialog,
  type BandView,
  type Option,
} from "./configuration-forms";

export const metadata: Metadata = { title: "Payroll configuration" };

// Display helpers ------------------------------------------------------------

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const numberFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 2,
});

const rateFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 4,
});

/** Currency in en-GB; falls back to a plain amount for unknown codes. */
function formatMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined) return "—";
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${numberFormat.format(value)}`;
  }
}

function formatRate(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `${rateFormat.format(value)}%`;
}

/** The headline figures of a rule version, in one cell. */
function ruleFigures(rule: StatutoryRuleSetRow): string {
  const parts: string[] = [];
  if (rule.calculation === "progressive_bands") {
    parts.push("From bands");
  } else if (rule.calculation === "fixed_amount") {
    parts.push(formatMoney(numeric(rule.fixed_amount), rule.currency_code));
  } else {
    parts.push(`Employee ${formatRate(numeric(rule.employee_rate) ?? 0)}`);
    const employer = numeric(rule.employer_rate) ?? 0;
    if (employer > 0) parts.push(`employer ${formatRate(employer)}`);
  }
  const ceiling = numeric(rule.ceiling_amount);
  if (ceiling !== null) {
    parts.push(`ceiling ${formatMoney(ceiling, rule.currency_code)}`);
  }
  return parts.join(" · ");
}

function numeric(value: number | string | null): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function SectionCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

// Page -----------------------------------------------------------------------

export default async function PayrollConfigurationPage() {
  const ctx = await requirePermission(PERMISSIONS.PAYROLL_CONFIGURE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader
          title="Payroll configuration"
          description="Groups, periods, pay elements, statutory rules, and exchange rates."
        />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();
  const scopeFilter = `company_id.is.null,company_id.eq.${activeCompany.id}`;
  const companyCurrency = activeCompany.default_currency_code ?? "USD";

  const [
    { data: groups },
    { data: periods },
    { data: earningTypes },
    { data: deductionTypes },
    { data: rules },
    { data: exchangeRates },
  ] = await Promise.all([
    supabase
      .from("payroll_groups")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("code"),
    supabase
      .from("payroll_periods")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("period_start", { ascending: false })
      .limit(60),
    supabase
      .from("earning_types")
      .select("*")
      .or(scopeFilter)
      .order("sort_order")
      .order("code"),
    supabase
      .from("deduction_types")
      .select("*")
      .or(scopeFilter)
      .order("priority")
      .order("code"),
    supabase
      .from("statutory_rule_sets")
      .select("*")
      .or(scopeFilter)
      .order("code")
      .order("effective_from", { ascending: false }),
    supabase
      .from("exchange_rates")
      .select("*")
      .or(scopeFilter)
      .order("effective_from", { ascending: false })
      .limit(60),
  ]);

  const groupRows = groups ?? [];
  const periodRows = periods ?? [];
  const earningRows = earningTypes ?? [];
  const deductionRows = deductionTypes ?? [];
  const ruleRows = rules ?? [];
  const rateRows = exchangeRates ?? [];

  const ruleIds = ruleRows.map((rule) => rule.id);
  const approverIds = [
    ...new Set(ruleRows.map((rule) => rule.approved_by).filter((id): id is string => !!id)),
  ];

  const [{ data: bands }, { data: approvers }] = await Promise.all([
    ruleIds.length > 0
      ? supabase
          .from("tax_bands")
          .select("*")
          .in("rule_set_id", ruleIds)
          .order("band_order")
      : Promise.resolve({ data: [] as TaxBandRow[] }),
    approverIds.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", approverIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);

  const groupNameById = new Map(groupRows.map((group) => [group.id, group.name]));
  const deductionNameById = new Map(
    deductionRows.map((type) => [type.id, `${type.code} — ${type.name}`]),
  );
  const approverNameById = new Map(
    (approvers ?? []).map((profile) => [profile.id, profile.full_name]),
  );

  const bandsByRule = new Map<string, BandView[]>();
  for (const band of bands ?? []) {
    const list = bandsByRule.get(band.rule_set_id) ?? [];
    list.push({
      band_order: band.band_order,
      lower_bound: Number(band.lower_bound),
      upper_bound: band.upper_bound === null ? null : Number(band.upper_bound),
      rate_percent: Number(band.rate_percent),
      cumulative_at_lower:
        band.cumulative_at_lower === null ? null : Number(band.cumulative_at_lower),
    });
    bandsByRule.set(band.rule_set_id, list);
  }

  // Every version of a code, newest first, so the history is auditable.
  const rulesByCode = new Map<string, StatutoryRuleSetRow[]>();
  for (const rule of ruleRows) {
    const list = rulesByCode.get(rule.code) ?? [];
    list.push(rule);
    rulesByCode.set(rule.code, list);
  }

  const deductionOptions: Option[] = deductionRows
    .filter((type) => !type.is_archived)
    .map((type) => ({ id: type.id, label: `${type.code} — ${type.name}` }));
  const groupOptions: Option[] = groupRows
    .filter((group) => !group.is_archived)
    .map((group) => ({ id: group.id, label: `${group.code} — ${group.name}` }));

  const today = new Date().toISOString().slice(0, 10);
  const inEffect = (rule: StatutoryRuleSetRow) =>
    rule.effective_from <= today &&
    (rule.effective_to === null || rule.effective_to >= today);

  return (
    <div>
      <PageHeader
        title="Payroll configuration"
        description={`Groups, periods, pay elements, statutory rules, and exchange rates for ${activeCompany.name}.`}
      />

      <div
        role="alert"
        className="mb-6 flex items-start gap-3 rounded-lg border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
      >
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div>
          <p className="font-medium">Development placeholder rates</p>
          <p className="mt-0.5">
            Statutory rates in this environment are development placeholders.
            Obtain authorised current rates, enter them as new effective-dated
            versions with a source reference, and complete the Zimbabwe
            configuration checklist before running a real payroll.
          </p>
        </div>
      </div>

      <div className="grid gap-6">
        {/* (a) Payroll groups */}
        <SectionCard
          title="Payroll groups"
          description="Each group fixes a pay frequency, currency, rounding, and the divisors that turn a period salary into hourly and daily rates."
          action={
            <NewPayrollGroupDialog
              companyId={activeCompany.id}
              defaultCurrency={companyCurrency}
            />
          }
        >
          {groupRows.length === 0 ? (
            <EmptyState
              title="No payroll groups"
              description="Create a payroll group before adding periods or running a payroll."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Frequency</TableHead>
                    <TableHead>Currency</TableHead>
                    <TableHead className="text-right">Hourly divisor</TableHead>
                    <TableHead className="text-right">Period days</TableHead>
                    <TableHead>Rounding</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groupRows.map((group) => (
                    <TableRow key={group.id}>
                      <TableCell className="font-mono text-xs">{group.code}</TableCell>
                      <TableCell className="font-medium">{group.name}</TableCell>
                      <TableCell>{capitalise(humanise(group.frequency))}</TableCell>
                      <TableCell>{group.currency_code}</TableCell>
                      <TableCell className="text-right">
                        {numberFormat.format(Number(group.hourly_divisor))}
                      </TableCell>
                      <TableCell className="text-right">
                        {numberFormat.format(Number(group.period_days))}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {capitalise(humanise(group.rounding_mode))} ·{" "}
                        {group.rounding_dp} dp
                      </TableCell>
                      <TableCell>
                        {group.is_archived ? (
                          <Badge variant="outline">Archived</Badge>
                        ) : (
                          <Badge variant="secondary">Active</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (b) Periods */}
        <SectionCard
          title="Payroll periods"
          description="The pay periods a run is booked against, with the payment date and the tax year the results report under."
          action={
            <NewPayrollPeriodDialog
              companyId={activeCompany.id}
              groups={groupOptions}
            />
          }
        >
          {periodRows.length === 0 ? (
            <EmptyState
              title="No payroll periods"
              description="Add the periods for each payroll group; a run always belongs to one period."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Group</TableHead>
                    <TableHead>Period</TableHead>
                    <TableHead>Payment date</TableHead>
                    <TableHead className="text-right">Tax year</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {periodRows.map((period) => (
                    <TableRow key={period.id}>
                      <TableCell className="font-mono text-xs">{period.code}</TableCell>
                      <TableCell className="font-medium">{period.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {groupNameById.get(period.payroll_group_id) ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(period.period_start)} – {formatDate(period.period_end)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(period.payment_date)}
                      </TableCell>
                      <TableCell className="text-right">{period.tax_year}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            period.status === "open"
                              ? "secondary"
                              : period.status === "processing"
                                ? "default"
                                : "outline"
                          }
                        >
                          {capitalise(humanise(period.status))}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (c) Earning types */}
        <SectionCard
          title="Earning types"
          description="How each payment is taxed and which employer contributions it feeds. Types with no company are shared across the group."
          action={
            <NewEarningTypeDialog
              companyId={activeCompany.id}
              companyName={activeCompany.name}
            />
          }
        >
          {earningRows.length === 0 ? (
            <EmptyState
              title="No earning types"
              description="Add the allowances, bonuses, and other payments this payroll pays out."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Taxable</TableHead>
                    <TableHead>Contributions</TableHead>
                    <TableHead>GL account</TableHead>
                    <TableHead>Scope</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {earningRows.map((type) => {
                    const portion = Number(type.taxable_portion);
                    return (
                      <TableRow key={type.id}>
                        <TableCell className="font-mono text-xs">{type.code}</TableCell>
                        <TableCell className="font-medium">
                          {type.name}
                          {type.is_archived ? (
                            <Badge variant="outline" className="ml-2">
                              Archived
                            </Badge>
                          ) : null}
                        </TableCell>
                        <TableCell>{capitalise(humanise(type.category))}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {type.is_taxable ? (
                            <Badge variant="secondary">
                              {portion < 1
                                ? `Taxable ${rateFormat.format(portion * 100)}%`
                                : "Taxable"}
                            </Badge>
                          ) : (
                            <Badge variant="outline">Not taxable</Badge>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {[
                            type.affects_social_security ? "social security" : null,
                            type.affects_pension ? "pension" : null,
                          ]
                            .filter(Boolean)
                            .join(", ") || "none"}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {type.gl_account ?? "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {type.company_id ? activeCompany.name : "Group"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (d) Deduction types */}
        <SectionCard
          title="Deduction types"
          description="Deduction order and whether an amount reduces taxable pay. System types are written by the statutory engine and cannot be entered by hand."
          action={
            <NewDeductionTypeDialog
              companyId={activeCompany.id}
              companyName={activeCompany.name}
            />
          }
        >
          {deductionRows.length === 0 ? (
            <EmptyState
              title="No deduction types"
              description="Statutory rules need a deduction type to post against; add at least one before configuring rules."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Reduces taxable</TableHead>
                    <TableHead>Employer matched</TableHead>
                    <TableHead className="text-right">Priority</TableHead>
                    <TableHead>GL account</TableHead>
                    <TableHead>Scope</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deductionRows.map((type) => (
                    <TableRow key={type.id}>
                      <TableCell className="font-mono text-xs">{type.code}</TableCell>
                      <TableCell className="font-medium">
                        {type.name}
                        {type.is_system ? (
                          <Badge variant="outline" className="ml-2">
                            System
                          </Badge>
                        ) : null}
                        {type.is_archived ? (
                          <Badge variant="outline" className="ml-2">
                            Archived
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>{capitalise(humanise(type.category))}</TableCell>
                      <TableCell>{type.reduces_taxable ? "Yes" : "No"}</TableCell>
                      <TableCell>{type.employer_matched ? "Yes" : "No"}</TableCell>
                      <TableCell className="text-right">{type.priority}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {type.gl_account ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {type.company_id ? activeCompany.name : "Group"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        {/* (e) Statutory rules */}
        <SectionCard
          title="Statutory rules"
          description="Every version of every rule, newest first. A rate change is a new effective-dated version — the previous version closes the day before, so payrolls already run keep the figures they used."
          action={
            <StatutoryRuleDialog
              companyId={activeCompany.id}
              companyName={activeCompany.name}
              deductionTypes={deductionOptions}
            />
          }
        >
          {rulesByCode.size === 0 ? (
            <EmptyState
              title="No statutory rules configured"
              description="No income tax, social security, or levy rules exist yet. Add each one as an effective-dated version with the source it came from."
            />
          ) : (
            <div className="grid gap-4">
              {[...rulesByCode.entries()].map(([code, versions]) => {
                const latest = versions[0];
                return (
                  <div key={code} className="rounded-lg border">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                      <div>
                        <h3 className="text-sm font-semibold">
                          <span className="font-mono">{code}</span> — {latest.name}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {capitalise(humanise(latest.kind))} ·{" "}
                          {capitalise(humanise(latest.calculation))} · basis{" "}
                          {humanise(latest.basis)} · {versions.length} version
                          {versions.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <StatutoryRuleDialog
                        companyId={activeCompany.id}
                        companyName={activeCompany.name}
                        deductionTypes={deductionOptions}
                        defaults={{
                          company_id: latest.company_id,
                          code: latest.code,
                          name: latest.name,
                          kind: latest.kind,
                          calculation: latest.calculation,
                          basis: latest.basis,
                          employee_rate: numeric(latest.employee_rate) ?? 0,
                          employer_rate: numeric(latest.employer_rate) ?? 0,
                          ceiling_amount: numeric(latest.ceiling_amount),
                          deduction_type_id: latest.deduction_type_id,
                        }}
                      />
                    </div>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Effective</TableHead>
                            <TableHead>Kind</TableHead>
                            <TableHead>Calculation</TableHead>
                            <TableHead>Rates</TableHead>
                            <TableHead>Deduction type</TableHead>
                            <TableHead>Source reference</TableHead>
                            <TableHead>Approved by</TableHead>
                            <TableHead>Scope</TableHead>
                            <TableHead className="w-32 text-right">Bands</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {versions.map((rule) => {
                            const ruleBands = bandsByRule.get(rule.id) ?? [];
                            const progressive = rule.calculation === "progressive_bands";
                            const label = `${rule.code} from ${formatDate(rule.effective_from)}`;
                            return (
                              <Fragment key={rule.id}>
                                <TableRow>
                                  <TableCell className="whitespace-nowrap">
                                    <span className="font-medium">
                                      {formatDate(rule.effective_from)}
                                    </span>
                                    {" → "}
                                    {rule.effective_to
                                      ? formatDate(rule.effective_to)
                                      : "open"}
                                    {rule.effective_to === null && inEffect(rule) ? (
                                      <Badge variant="secondary" className="ml-2">
                                        In effect
                                      </Badge>
                                    ) : null}
                                  </TableCell>
                                  <TableCell>{capitalise(humanise(rule.kind))}</TableCell>
                                  <TableCell className="whitespace-nowrap">
                                    {capitalise(humanise(rule.calculation))}
                                  </TableCell>
                                  <TableCell className="whitespace-nowrap">
                                    {ruleFigures(rule)}
                                  </TableCell>
                                  <TableCell className="text-muted-foreground">
                                    {rule.deduction_type_id
                                      ? (deductionNameById.get(rule.deduction_type_id) ??
                                        "—")
                                      : "—"}
                                  </TableCell>
                                  <TableCell className="max-w-64 text-muted-foreground">
                                    {rule.source_reference ?? (
                                      <span className="text-destructive">
                                        No source recorded
                                      </span>
                                    )}
                                  </TableCell>
                                  <TableCell className="whitespace-nowrap text-muted-foreground">
                                    {rule.approved_by
                                      ? (approverNameById.get(rule.approved_by) ??
                                        "Unknown user")
                                      : "—"}
                                  </TableCell>
                                  <TableCell className="text-muted-foreground">
                                    {rule.company_id ? activeCompany.name : "Group"}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    {progressive ? (
                                      <ManageBandsDialog
                                        ruleSetId={rule.id}
                                        ruleLabel={label}
                                        bands={ruleBands}
                                      />
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </TableCell>
                                </TableRow>
                                {progressive ? (
                                  <TableRow>
                                    <TableCell colSpan={9} className="bg-muted/30">
                                      <details>
                                        <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                                          {ruleBands.length === 0
                                            ? "No bands entered for this version"
                                            : `${ruleBands.length} band${
                                                ruleBands.length === 1 ? "" : "s"
                                              } — show`}
                                        </summary>
                                        {ruleBands.length === 0 ? (
                                          <p className="mt-2 text-xs text-muted-foreground">
                                            This version calculates from bands but has
                                            none. Add them with &ldquo;Manage
                                            bands&rdquo; before a run uses this
                                            version.
                                          </p>
                                        ) : (
                                          <div className="mt-2 overflow-x-auto rounded-md border bg-background">
                                            <table className="w-full min-w-[28rem] text-xs">
                                              <thead className="border-b bg-muted/50 text-muted-foreground">
                                                <tr>
                                                  <th className="px-3 py-1.5 text-left">
                                                    Order
                                                  </th>
                                                  <th className="px-3 py-1.5 text-right">
                                                    Lower
                                                  </th>
                                                  <th className="px-3 py-1.5 text-right">
                                                    Upper
                                                  </th>
                                                  <th className="px-3 py-1.5 text-right">
                                                    Rate
                                                  </th>
                                                  <th className="px-3 py-1.5 text-right">
                                                    Cumulative at lower
                                                  </th>
                                                </tr>
                                              </thead>
                                              <tbody>
                                                {ruleBands.map((band) => (
                                                  <tr
                                                    key={`${rule.id}-${band.band_order}`}
                                                    className="border-b last:border-b-0"
                                                  >
                                                    <td className="px-3 py-1.5">
                                                      {band.band_order}
                                                    </td>
                                                    <td className="px-3 py-1.5 text-right">
                                                      {formatMoney(
                                                        band.lower_bound,
                                                        rule.currency_code,
                                                      )}
                                                    </td>
                                                    <td className="px-3 py-1.5 text-right">
                                                      {band.upper_bound === null
                                                        ? "No limit"
                                                        : formatMoney(
                                                            band.upper_bound,
                                                            rule.currency_code,
                                                          )}
                                                    </td>
                                                    <td className="px-3 py-1.5 text-right">
                                                      {formatRate(band.rate_percent)}
                                                    </td>
                                                    <td className="px-3 py-1.5 text-right">
                                                      {band.cumulative_at_lower === null
                                                        ? "—"
                                                        : formatMoney(
                                                            band.cumulative_at_lower,
                                                            rule.currency_code,
                                                          )}
                                                    </td>
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          </div>
                                        )}
                                      </details>
                                    </TableCell>
                                  </TableRow>
                                ) : null}
                              </Fragment>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        {/* (f) Exchange rates */}
        <SectionCard
          title="Exchange rates"
          description="Effective-dated conversion rates for multi-currency payrolls. A new rate closes the open rate for the same pair the day before."
          action={
            <NewExchangeRateDialog
              companyId={activeCompany.id}
              companyName={activeCompany.name}
              defaultCurrency={companyCurrency}
            />
          }
        >
          {rateRows.length === 0 ? (
            <EmptyState
              title="No exchange rates"
              description="Add a rate for each currency pair this payroll converts between."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Pair</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead>Effective</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Scope</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rateRows.map((rate) => (
                    <TableRow key={rate.id}>
                      <TableCell className="font-medium whitespace-nowrap">
                        {rate.from_currency} → {rate.to_currency}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {new Intl.NumberFormat("en-GB", {
                          maximumFractionDigits: 8,
                        }).format(Number(rate.rate))}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(rate.effective_from)} –{" "}
                        {rate.effective_to ? formatDate(rate.effective_to) : "open"}
                        {rate.effective_to === null ? (
                          <Badge variant="secondary" className="ml-2">
                            Current
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-64 text-muted-foreground">
                        {rate.source ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {rate.company_id ? activeCompany.name : "Group"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
