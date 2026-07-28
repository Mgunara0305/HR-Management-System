import type { Metadata } from "next";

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
import type { Json, LeavePolicyRuleRow } from "@/lib/database/types";
import { Badge } from "@/components/ui/badge";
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
  AccrualRunner,
  AdjustmentDecideDialog,
  CarryForwardRunner,
  NewAdjustmentDialog,
  NewRuleDialog,
  ReconciliationRunner,
  type RuleDefaults,
} from "./admin-forms";

export const metadata: Metadata = { title: "Leave administration" };

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function toRecord(value: Json | null): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function accrualSummary(rule: LeavePolicyRuleRow): string {
  if (rule.accrual_frequency === "none") return "No accrual";
  if (rule.accrual_frequency === "annual") {
    return `${Number(rule.annual_entitlement_days ?? rule.accrual_amount)} d/year`;
  }
  return `${Number(rule.accrual_amount)} d/month`;
}

function carryForwardSummary(rule: LeavePolicyRuleRow): string {
  if (Number(rule.carry_forward_max_days) <= 0) return "—";
  const expiry = rule.carry_forward_expiry_months;
  return `max ${Number(rule.carry_forward_max_days)} d${
    expiry ? `, expires after ${expiry} mo` : ""
  }`;
}

function SectionHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

export default async function LeaveAdminPage() {
  const ctx = await requirePermission(PERMISSIONS.LEAVE_ADMIN);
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

  const scopeFilter = `company_id.is.null,company_id.eq.${activeCompany.id}`;

  const [
    { data: leaveTypes },
    { data: policies },
    { data: adjustments },
    { data: activeEmployees },
    { data: leaveYears },
    { data: jobRuns },
  ] = await Promise.all([
    supabase
      .from("leave_types")
      .select("*")
      .or(scopeFilter)
      .order("sort_order")
      .order("name"),
    supabase.from("leave_policies").select("*").or(scopeFilter).order("name"),
    supabase
      .from("leave_adjustments")
      .select("*")
      .eq("company_id", activeCompany.id)
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(100),
    supabase
      .from("employees")
      .select("id, first_name, surname, preferred_name")
      .eq("company_id", activeCompany.id)
      .eq("record_status", "active")
      .order("first_name")
      .limit(500),
    supabase
      .from("leave_years")
      .select("id, label, start_date, end_date, status")
      .eq("company_id", activeCompany.id)
      .order("start_date", { ascending: false }),
    supabase
      .from("job_runs")
      .select("*")
      .like("job_key", "leave%")
      .order("started_at", { ascending: false })
      .limit(10),
  ]);

  const types = leaveTypes ?? [];
  const policyRows = policies ?? [];
  const adjustmentRows = adjustments ?? [];
  const policyIds = policyRows.map((p) => p.id);

  const [{ data: rules }, { data: assignments }, { data: adjustmentEmployees }] =
    await Promise.all([
      policyIds.length > 0
        ? supabase
            .from("leave_policy_rules")
            .select("*")
            .in("policy_id", policyIds)
            .order("effective_from", { ascending: false })
        : Promise.resolve({ data: [] }),
      policyIds.length > 0
        ? supabase
            .from("leave_policy_assignments")
            .select("*")
            .in("policy_id", policyIds)
            .order("effective_from", { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [] }),
      adjustmentRows.length > 0
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name")
            .in("id", [...new Set(adjustmentRows.map((a) => a.employee_id))])
        : Promise.resolve({ data: [] }),
    ]);

  const typeNameById = new Map(types.map((t) => [t.id, t.name]));
  const policyById = new Map(policyRows.map((p) => [p.id, p]));
  const employeeNameById = new Map(
    [...(activeEmployees ?? []), ...(adjustmentEmployees ?? [])].map((e) => [
      e.id,
      employeeDisplayName(e),
    ]),
  );

  // Current rule per policy: effective today, newest effective_from first.
  const today = new Date().toISOString().slice(0, 10);
  const currentRuleByPolicy = new Map<string, LeavePolicyRuleRow>();
  for (const rule of rules ?? []) {
    if (rule.effective_from > today) continue;
    if (rule.effective_to !== null && rule.effective_to < today) continue;
    const existing = currentRuleByPolicy.get(rule.policy_id);
    if (!existing || rule.effective_from > existing.effective_from) {
      currentRuleByPolicy.set(rule.policy_id, rule);
    }
  }

  const ruleDefaults = (rule: LeavePolicyRuleRow | undefined): RuleDefaults | null =>
    rule
      ? {
          accrual_frequency: rule.accrual_frequency,
          accrual_amount: Number(rule.accrual_amount),
          annual_entitlement_days:
            rule.annual_entitlement_days === null
              ? null
              : Number(rule.annual_entitlement_days),
          max_balance_days:
            rule.max_balance_days === null ? null : Number(rule.max_balance_days),
          notice_days: rule.notice_days,
          min_request_days: Number(rule.min_request_days),
          max_request_days:
            rule.max_request_days === null ? null : Number(rule.max_request_days),
          allow_half_day: rule.allow_half_day,
          reserve_on_pending: rule.reserve_on_pending,
          carry_forward_max_days: Number(rule.carry_forward_max_days),
          carry_forward_expiry_months: rule.carry_forward_expiry_months,
          document_required: rule.document_required,
          hr_verification_required: rule.hr_verification_required,
        }
      : null;

  // Previous month for the accrual runner (only completed months accrue).
  const now = new Date();
  const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const defaultMonth = `${previousMonth.getFullYear()}-${String(
    previousMonth.getMonth() + 1,
  ).padStart(2, "0")}`;

  const selectableTypes = types
    .filter((t) => !t.is_archived)
    .map((t) => ({ id: t.id, name: t.name }));
  const selectableEmployees = (activeEmployees ?? []).map((e) => ({
    id: e.id,
    name: employeeDisplayName(e),
  }));

  return (
    <div>
      <PageHeader
        title="Leave administration"
        description={`Types, policies, adjustments, and ledger jobs for ${activeCompany.name}.`}
      />

      <div className="grid gap-8">
        {/* (a) Leave types */}
        <section>
          <SectionHeader
            title="Leave types"
            description="The catalogue of leave types available to employees. Group types apply to every company."
          />
          {types.length === 0 ? (
            <EmptyState
              title="No leave types"
              description="No leave types are configured yet."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Paid</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Restriction</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {types.map((type) => (
                    <TableRow key={type.id}>
                      <TableCell className="font-mono text-xs">
                        {type.code}
                      </TableCell>
                      <TableCell className="font-medium">{type.name}</TableCell>
                      <TableCell>{type.is_paid ? "Paid" : "Unpaid"}</TableCell>
                      <TableCell>
                        {type.balance_source === "toil" ? "TOIL" : "Ledger"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {type.gender_restriction
                          ? capitalise(type.gender_restriction)
                          : "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {type.company_id ? activeCompany.name : "Group"}
                      </TableCell>
                      <TableCell>
                        {type.is_archived ? (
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
        </section>

        {/* (b) Policies and rules */}
        <section>
          <SectionHeader
            title="Policies and rules"
            description="Each policy carries effective-dated rule versions; the newest applicable version governs new requests."
          />
          {policyRows.length === 0 ? (
            <EmptyState
              title="No leave policies"
              description="No leave policies are configured yet."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Policy</TableHead>
                    <TableHead>Leave type</TableHead>
                    <TableHead>Current rule</TableHead>
                    <TableHead>Accrual</TableHead>
                    <TableHead>Carry-forward</TableHead>
                    <TableHead>Notice</TableHead>
                    <TableHead>Reserves pending</TableHead>
                    <TableHead className="w-32 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {policyRows.map((policy) => {
                    const rule = currentRuleByPolicy.get(policy.id);
                    return (
                      <TableRow key={policy.id}>
                        <TableCell className="font-medium">
                          {policy.name}
                          {policy.is_archived ? (
                            <Badge variant="outline" className="ml-2">
                              Archived
                            </Badge>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          {typeNameById.get(policy.leave_type_id) ?? "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {rule
                            ? `from ${formatDate(rule.effective_from)}`
                            : "No active rule"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {rule ? accrualSummary(rule) : "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {rule ? carryForwardSummary(rule) : "—"}
                        </TableCell>
                        <TableCell>
                          {rule ? `${rule.notice_days} d` : "—"}
                        </TableCell>
                        <TableCell>
                          {rule ? (rule.reserve_on_pending ? "Yes" : "No") : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <NewRuleDialog
                            policyId={policy.id}
                            policyName={policy.name}
                            defaults={ruleDefaults(rule)}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        {/* (c) Assignments */}
        <section>
          <SectionHeader
            title="Policy assignments"
            description="Who each policy applies to. The most specific matching scope wins."
          />
          {(assignments ?? []).length === 0 ? (
            <EmptyState
              title="No assignments"
              description="No policy assignments exist yet, so no policy resolves for any employee."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Policy</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead>Effective</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(assignments ?? []).map((assignment) => (
                    <TableRow key={assignment.id}>
                      <TableCell className="font-medium">
                        {policyById.get(assignment.policy_id)?.name ?? "—"}
                      </TableCell>
                      <TableCell>
                        {capitalise(humanise(assignment.scope_type))}
                      </TableCell>
                      <TableCell className="max-w-64 truncate font-mono text-xs text-muted-foreground">
                        {assignment.scope_ref ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDate(assignment.effective_from)} –{" "}
                        {assignment.effective_to
                          ? formatDate(assignment.effective_to)
                          : "open"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        {/* (d) Adjustments */}
        <section>
          <SectionHeader
            title="Balance adjustments"
            description="Pending manual adjustments awaiting a second administrator's approval."
          >
            <NewAdjustmentDialog
              employees={selectableEmployees}
              leaveTypes={selectableTypes}
            />
          </SectionHeader>
          {adjustmentRows.length === 0 ? (
            <EmptyState
              title="No pending adjustments"
              description="Approved adjustments post straight to the leave ledger and appear in employee balances."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Leave type</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Effective</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Requested</TableHead>
                    <TableHead className="w-20 text-right">Decide</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {adjustmentRows.map((adjustment) => {
                    const employeeName =
                      employeeNameById.get(adjustment.employee_id) ??
                      "Unknown employee";
                    const typeName =
                      typeNameById.get(adjustment.leave_type_id) ?? "—";
                    const amountLabel = `${Number(adjustment.amount)} d`;
                    return (
                      <TableRow key={adjustment.id}>
                        <TableCell className="font-medium">
                          {employeeName}
                        </TableCell>
                        <TableCell>{typeName}</TableCell>
                        <TableCell>
                          {capitalise(humanise(adjustment.kind))}
                        </TableCell>
                        <TableCell>{amountLabel}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(adjustment.effective_date)}
                        </TableCell>
                        <TableCell className="max-w-48 truncate text-muted-foreground">
                          {adjustment.reason}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(adjustment.created_at)}
                        </TableCell>
                        <TableCell className="text-right">
                          <AdjustmentDecideDialog
                            adjustment={{
                              id: adjustment.id,
                              employeeName,
                              typeName,
                              kindLabel: capitalise(humanise(adjustment.kind)),
                              amountLabel,
                              effectiveLabel: formatDate(
                                adjustment.effective_date,
                              ),
                              reason: adjustment.reason,
                            }}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        {/* (e)(f)(g) Runners */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Monthly accrual</CardTitle>
              <CardDescription>
                Post the monthly accrual for a completed month. Postings are
                idempotent — re-runs skip months already accrued.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AccrualRunner defaultMonth={defaultMonth} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Carry-forward</CardTitle>
              <CardDescription>
                Carry unused balances from a closed leave year into the next,
                within each policy&apos;s limits.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CarryForwardRunner
                years={(leaveYears ?? []).map((year) => ({
                  id: year.id,
                  label: `${year.label} (${formatDate(year.start_date)} – ${formatDate(year.end_date)})`,
                }))}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Reconciliation</CardTitle>
              <CardDescription>
                Compare cached balance projections against the immutable
                ledger and list any discrepancies.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ReconciliationRunner companyId={activeCompany.id} />
            </CardContent>
          </Card>
        </div>

        {/* (h) Recent job runs */}
        <section>
          <SectionHeader
            title="Recent leave jobs"
            description="The last ten accrual and leave maintenance runs."
          />
          {(jobRuns ?? []).length === 0 ? (
            <EmptyState
              title="No job runs"
              description="No leave jobs have run yet. Manual accrual runs are recorded here."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Job</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Started</TableHead>
                    <TableHead>Finished</TableHead>
                    <TableHead>Result</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(jobRuns ?? []).map((run) => {
                    const detail = toRecord(run.detail);
                    const processed = detail.processed;
                    const skipped = detail.skipped;
                    const resultLabel =
                      processed !== undefined || skipped !== undefined
                        ? `processed ${processed ?? 0} · skipped ${skipped ?? 0}`
                        : (run.error ?? "—");
                    return (
                      <TableRow key={run.id}>
                        <TableCell className="font-mono text-xs">
                          {run.job_key}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              run.status === "succeeded"
                                ? "secondary"
                                : run.status === "failed"
                                  ? "destructive"
                                  : "outline"
                            }
                          >
                            {humanise(run.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDateTime(run.started_at)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {run.finished_at
                            ? formatDateTime(run.finished_at)
                            : "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {String(resultLabel)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
