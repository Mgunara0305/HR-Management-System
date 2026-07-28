import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  capitalise,
  formatDate,
  formatDateTime,
  formatMoney,
  humanise,
  plural,
  requestStatusStyle,
} from "../format";
import {
  DecideRequestDialog,
  NewWorkforceRequestDialog,
  OpenVacancyDialog,
  SubmitRequestButton,
  type LookupOption,
} from "./request-forms";

export const metadata: Metadata = { title: "Workforce requests" };

export default async function WorkforceRequestsPage() {
  const ctx = await requirePermission(PERMISSIONS.RECRUITMENT_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <EmptyState
        title="No company selected"
        description="Your account has no company visibility yet. Contact your administrator."
      />
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.RECRUITMENT_MANAGE);
  const canApprove = ctx.permissions.has(PERMISSIONS.RECRUITMENT_APPROVE);
  const supabase = await getServerSupabase();

  const [
    { data: requests },
    { data: vacancies },
    { data: departments },
    { data: branches },
    { data: positions },
    { data: grades },
  ] = await Promise.all([
    supabase
      .from("workforce_requests")
      .select("*")
      .eq("company_id", activeCompany.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("vacancies")
      .select("id, reference, title, status, headcount, workforce_request_id")
      .eq("company_id", activeCompany.id),
    supabase
      .from("departments")
      .select("id, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("branches")
      .select("id, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("positions")
      .select("id, code, title")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("title"),
    supabase
      .from("job_grades")
      .select("id, code, name")
      .eq("company_id", activeCompany.id)
      .eq("is_archived", false)
      .order("level_rank"),
  ]);

  const requestRows = requests ?? [];
  const vacancyRows = vacancies ?? [];

  // Names for whoever raised and decided each request.
  const actorIds = [
    ...new Set(
      requestRows
        .flatMap((request) => [request.requested_by, request.decided_by])
        .filter((value): value is string => value !== null),
    ),
  ];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", actorIds)
    : { data: [] };

  const actorNameById = new Map(
    (actors ?? []).map((actor) => [actor.id, actor.full_name]),
  );
  const departmentNameById = new Map(
    (departments ?? []).map((department) => [department.id, department.name]),
  );

  const departmentOptions: LookupOption[] = (departments ?? []).map((row) => ({
    id: row.id,
    label: row.name,
  }));
  const branchOptions: LookupOption[] = (branches ?? []).map((row) => ({
    id: row.id,
    label: row.name,
  }));
  const positionOptions: LookupOption[] = (positions ?? []).map((row) => ({
    id: row.id,
    label: `${row.code} — ${row.title}`,
  }));
  const gradeOptions: LookupOption[] = (grades ?? []).map((row) => ({
    id: row.id,
    label: `${row.code} — ${row.name}`,
  }));

  /** Headcount already committed to live vacancies on a request. */
  const usedHeadcount = (requestId: string) =>
    vacancyRows
      .filter(
        (vacancy) =>
          vacancy.workforce_request_id === requestId &&
          vacancy.status !== "cancelled" &&
          vacancy.status !== "closed",
      )
      .reduce((total, vacancy) => total + vacancy.headcount, 0);

  const budgetLabel = (request: (typeof requestRows)[number]) =>
    request.is_budgeted
      ? [
          request.budget_amount !== null
            ? formatMoney(request.budget_amount, request.currency_code ?? "")
            : "Budgeted",
          request.budget_reference,
        ]
          .filter(Boolean)
          .join(" · ")
      : "Not budgeted";

  const awaitingDecision = requestRows.filter(
    (request) => request.status === "submitted",
  ).length;

  return (
    <div>
      <PageHeader
        title="Workforce requests"
        description={`Headcount approval for ${activeCompany.name}. A vacancy can only be opened against an approved request.`}
      >
        <Button asChild variant="ghost">
          <Link href="/recruitment">← Recruitment</Link>
        </Button>
        {canManage ? (
          <NewWorkforceRequestDialog
            companyId={activeCompany.id}
            departments={departmentOptions}
            branches={branchOptions}
            positions={positionOptions}
            grades={gradeOptions}
          />
        ) : null}
      </PageHeader>

      {awaitingDecision > 0 ? (
        <p className="mb-4 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {plural(awaitingDecision, "request")} awaiting a decision.
          {canApprove
            ? " You hold the approval permission — the database will still refuse an approval of headcount you requested yourself."
            : " Approval is held by someone else."}
        </p>
      ) : null}

      {requestRows.length === 0 ? (
        <EmptyState
          title="No workforce requests"
          description={
            canManage
              ? "Raise a request to have headcount approved. Nothing can be advertised until a request is approved by someone other than the person who raised it."
              : "No headcount has been requested for this company yet."
          }
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Job title</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead className="text-right">Headcount</TableHead>
                  <TableHead className="text-right">Allocated</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Required by</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Decision</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requestRows.map((request) => {
                  const status = requestStatusStyle(request.status);
                  const used = usedHeadcount(request.id);
                  const remaining = request.headcount - used;
                  const linked = vacancyRows.filter(
                    (vacancy) => vacancy.workforce_request_id === request.id,
                  );
                  return (
                    <TableRow key={request.id}>
                      <TableCell className="font-medium">
                        {request.reference ?? "—"}
                        <span className="block text-xs text-muted-foreground">
                          {actorNameById.get(request.requested_by ?? "") ??
                            "Unknown requester"}
                        </span>
                      </TableCell>
                      <TableCell>{request.job_title}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {request.department_id
                          ? (departmentNameById.get(request.department_id) ?? "—")
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {request.headcount}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {used}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {capitalise(humanise(request.employment_type))}
                        <span className="block text-xs text-muted-foreground">
                          {capitalise(humanise(request.request_type))}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(request.required_by)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={status.variant}
                          className={status.className}
                        >
                          {status.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {request.decided_at ? (
                          <>
                            {formatDateTime(request.decided_at)}
                            <span className="block text-xs">
                              {actorNameById.get(request.decided_by ?? "") ??
                                "Unknown approver"}
                            </span>
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap justify-end gap-1">
                          {linked.map((vacancy) => (
                            <Button
                              key={vacancy.id}
                              asChild
                              variant="ghost"
                              size="xs"
                            >
                              <Link
                                href={`/recruitment/vacancies/${vacancy.id}`}
                              >
                                {vacancy.reference ?? vacancy.title}
                              </Link>
                            </Button>
                          ))}
                          {canManage && request.status === "draft" ? (
                            <SubmitRequestButton requestId={request.id} />
                          ) : null}
                          {canApprove && request.status === "submitted" ? (
                            <DecideRequestDialog
                              request={{
                                id: request.id,
                                reference: request.reference,
                                jobTitle: request.job_title,
                                headcount: request.headcount,
                                departmentName: request.department_id
                                  ? (departmentNameById.get(
                                      request.department_id,
                                    ) ?? null)
                                  : null,
                                employmentType: capitalise(
                                  humanise(request.employment_type),
                                ),
                                requestType: capitalise(
                                  humanise(request.request_type),
                                ),
                                justification: request.justification,
                                requiredBy: formatDate(request.required_by),
                                budgetLabel: budgetLabel(request),
                                requestedBy:
                                  actorNameById.get(request.requested_by ?? "") ??
                                  "Unknown requester",
                                submittedLabel: request.submitted_at
                                  ? `submitted ${formatDateTime(request.submitted_at)}`
                                  : "not yet submitted",
                              }}
                            />
                          ) : null}
                          {canManage &&
                          request.status === "approved" &&
                          remaining > 0 ? (
                            <OpenVacancyDialog
                              draft={{
                                requestId: request.id,
                                companyId: request.company_id,
                                reference: request.reference,
                                jobTitle: request.job_title,
                                remainingHeadcount: remaining,
                                employmentType: request.employment_type,
                                departmentId: request.department_id,
                                branchId: request.branch_id,
                                positionId: request.position_id,
                                gradeId: request.grade_id,
                              }}
                            />
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="grid gap-3 md:hidden">
            {requestRows.map((request) => {
              const status = requestStatusStyle(request.status);
              const used = usedHeadcount(request.id);
              const remaining = request.headcount - used;
              return (
                <div key={request.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {request.reference ?? request.job_title}
                    </span>
                    <Badge variant={status.variant} className={status.className}>
                      {status.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {request.job_title} · {plural(request.headcount, "post")} ·{" "}
                    {used} allocated
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {capitalise(humanise(request.employment_type))} ·{" "}
                    {capitalise(humanise(request.request_type))} · required{" "}
                    {formatDate(request.required_by)} · {budgetLabel(request)}
                  </p>
                  <p className="mt-2 text-sm">{request.justification}</p>
                  {request.decision_note ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Decision: {request.decision_note}
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-1">
                    {canManage && request.status === "draft" ? (
                      <SubmitRequestButton requestId={request.id} />
                    ) : null}
                    {canApprove && request.status === "submitted" ? (
                      <DecideRequestDialog
                        request={{
                          id: request.id,
                          reference: request.reference,
                          jobTitle: request.job_title,
                          headcount: request.headcount,
                          departmentName: request.department_id
                            ? (departmentNameById.get(request.department_id) ??
                              null)
                            : null,
                          employmentType: capitalise(
                            humanise(request.employment_type),
                          ),
                          requestType: capitalise(humanise(request.request_type)),
                          justification: request.justification,
                          requiredBy: formatDate(request.required_by),
                          budgetLabel: budgetLabel(request),
                          requestedBy:
                            actorNameById.get(request.requested_by ?? "") ??
                            "Unknown requester",
                          submittedLabel: request.submitted_at
                            ? `submitted ${formatDateTime(request.submitted_at)}`
                            : "not yet submitted",
                        }}
                      />
                    ) : null}
                    {canManage && request.status === "approved" && remaining > 0 ? (
                      <OpenVacancyDialog
                        draft={{
                          requestId: request.id,
                          companyId: request.company_id,
                          reference: request.reference,
                          jobTitle: request.job_title,
                          remainingHeadcount: remaining,
                          employmentType: request.employment_type,
                          departmentId: request.department_id,
                          branchId: request.branch_id,
                          positionId: request.position_id,
                          gradeId: request.grade_id,
                        }}
                      />
                    ) : null}
                    {vacancyRows
                      .filter(
                        (vacancy) => vacancy.workforce_request_id === request.id,
                      )
                      .map((vacancy) => (
                        <Button key={vacancy.id} asChild variant="ghost" size="xs">
                          <Link href={`/recruitment/vacancies/${vacancy.id}`}>
                            {vacancy.reference ?? vacancy.title}
                          </Link>
                        </Button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
