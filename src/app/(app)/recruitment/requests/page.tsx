import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data/data-table";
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

  // `usedHeadcount` scanned every vacancy per request, and the desktop table
  // did it again for the linked-vacancy list — three passes a row, twice over
  // once the mobile block repeated the lot. Grouped once here.
  const vacanciesByRequest = new Map<string, typeof vacancyRows>();
  for (const vacancy of vacancyRows) {
    if (!vacancy.workforce_request_id) continue;
    const list = vacanciesByRequest.get(vacancy.workforce_request_id);
    if (list) list.push(vacancy);
    else vacanciesByRequest.set(vacancy.workforce_request_id, [vacancy]);
  }

  const workforceRows = requestRows.map((request) => {
    const linked = vacanciesByRequest.get(request.id) ?? [];
    const used = linked
      .filter(
        (vacancy) =>
          vacancy.status !== "cancelled" && vacancy.status !== "closed",
      )
      .reduce((total, vacancy) => total + vacancy.headcount, 0);
    const departmentName = request.department_id
      ? (departmentNameById.get(request.department_id) ?? null)
      : null;
    return {
      request,
      linked,
      used,
      remaining: request.headcount - used,
      departmentName,
      status: requestStatusStyle(request.status),
      requesterName:
        actorNameById.get(request.requested_by ?? "") ?? "Unknown requester",
      approverName:
        actorNameById.get(request.decided_by ?? "") ?? "Unknown approver",
      // The decision dialog needs a dozen fields, and both layouts used to
      // build this object separately. Built once, passed to whichever renders.
      decision: {
        id: request.id,
        reference: request.reference,
        jobTitle: request.job_title,
        headcount: request.headcount,
        departmentName,
        employmentType: capitalise(humanise(request.employment_type)),
        requestType: capitalise(humanise(request.request_type)),
        justification: request.justification,
        requiredBy: formatDate(request.required_by),
        budgetLabel: budgetLabel(request),
        requestedBy:
          actorNameById.get(request.requested_by ?? "") ?? "Unknown requester",
        submittedLabel: request.submitted_at
          ? `submitted ${formatDateTime(request.submitted_at)}`
          : "not yet submitted",
      },
    };
  });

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

      <DataTable
        columns={[
          {
            key: "reference",
            header: "Reference",
            hideLabelInCard: true,
            cell: (r) => (
              <>
                <span className="font-medium">{r.request.reference ?? "—"}</span>
                <span className="block text-xs text-muted-foreground">
                  {r.requesterName}
                </span>
              </>
            ),
          },
          {
            key: "job_title",
            header: "Job title",
            cell: (r) => r.request.job_title,
          },
          {
            key: "department",
            header: "Department",
            cell: (r) => (
              <span className="whitespace-nowrap">
                {r.departmentName ?? "—"}
              </span>
            ),
          },
          {
            key: "headcount",
            header: "Headcount",
            align: "right",
            cell: (r) => (
              <span className="tabular-nums">{r.request.headcount}</span>
            ),
          },
          {
            key: "allocated",
            header: "Allocated",
            align: "right",
            cell: (r) => <span className="tabular-nums">{r.used}</span>,
          },
          {
            key: "type",
            header: "Type",
            cell: (r) => (
              <span className="whitespace-nowrap">
                {capitalise(humanise(r.request.employment_type))}
                <span className="block text-xs text-muted-foreground">
                  {capitalise(humanise(r.request.request_type))}
                </span>
              </span>
            ),
          },
          {
            key: "required_by",
            header: "Required by",
            cell: (r) => (
              <span className="whitespace-nowrap">
                {formatDate(r.request.required_by)}
              </span>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => <StatusBadge {...r.status} />,
          },
          {
            key: "decision",
            header: "Decision",
            hideOnMobile: true,
            cell: (r) =>
              r.request.decided_at ? (
                <span className="whitespace-nowrap text-muted-foreground">
                  {formatDateTime(r.request.decided_at)}
                  <span className="block text-xs">{r.approverName}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">—</span>
              ),
          },
          {
            key: "actions",
            header: "Actions",
            align: "right",
            hideLabelInCard: true,
            cell: (r) => (
              <div className="flex flex-wrap justify-end gap-1">
                {r.linked.map((vacancy) => (
                  <Button key={vacancy.id} asChild variant="ghost" size="xs">
                    <Link href={`/recruitment/vacancies/${vacancy.id}`}>
                      {vacancy.reference ?? vacancy.title}
                    </Link>
                  </Button>
                ))}
                {canManage && r.request.status === "draft" ? (
                  <SubmitRequestButton requestId={r.request.id} />
                ) : null}
                {canApprove && r.request.status === "submitted" ? (
                  <DecideRequestDialog request={r.decision} />
                ) : null}
                {canManage &&
                r.request.status === "approved" &&
                r.remaining > 0 ? (
                  <OpenVacancyDialog
                    draft={{
                      requestId: r.request.id,
                      companyId: r.request.company_id,
                      reference: r.request.reference,
                      jobTitle: r.request.job_title,
                      remainingHeadcount: r.remaining,
                      employmentType: r.request.employment_type,
                      departmentId: r.request.department_id,
                      branchId: r.request.branch_id,
                      positionId: r.request.position_id,
                      gradeId: r.request.grade_id,
                    }}
                  />
                ) : null}
              </div>
            ),
          },
        ]}
        rows={workforceRows}
        rowKey={(r) => r.request.id}
        params={{
          page: 1,
          pageSize: Math.max(workforceRows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/recruitment/requests"
        total={workforceRows.length}
        caption="Workforce requests"
        emptyTitle="No workforce requests"
        emptyDescription={
          canManage
            ? "Raise a request when a team needs headcount. A vacancy can only be opened against an approved request."
            : "No headcount has been requested for this company yet."
        }
      />
    </div>
  );
}
