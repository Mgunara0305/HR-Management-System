import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getPolicySupabase } from "@/domains/policies/schema";
import { employeeDisplayName } from "@/domains/employees/queries";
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
  capitalise,
  coveragePercent,
  formatDate,
  formatDateTime,
  humanise,
  plural,
  versionStatusStyle,
} from "@/domains/policies/format";
import {
  ApproveVersionButton,
  ArchivePolicyButton,
  EditPolicyDialog,
  EditVersionDialog,
  NewPolicyDialog,
  NewVersionDialog,
  PublishVersionButton,
  type EmployeeOption,
} from "./policy-forms";

export const metadata: Metadata = { title: "Policies" };

const DESCRIPTION =
  "The policies in force, the version of each that applies, and the date it took effect.";

export default async function PoliciesPage() {
  const ctx = await requirePermission(PERMISSIONS.POLICIES_READ);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Policies" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canManage = ctx.permissions.has(PERMISSIONS.POLICIES_MANAGE);
  const canReport = ctx.permissions.has(PERMISSIONS.POLICIES_REPORT);
  const supabase = await getPolicySupabase();

  // A group-wide policy (no company) applies here too. Archived policies stay
  // visible to the people who manage them so archiving can be undone; everyone
  // else sees the library as it stands.
  const policyQuery = supabase
    .from("policies")
    .select("*")
    .or(`company_id.eq.${activeCompany.id},company_id.is.null`)
    .order("category")
    .order("code");
  const { data: policies } = await (canManage
    ? policyQuery
    : policyQuery.eq("is_archived", false));

  const policyRows = policies ?? [];
  const policyIds = policyRows.map((policy) => policy.id);

  // Row-level security returns drafts only to policy managers, so this same
  // query gives a reader the published history and a manager everything.
  const { data: versions } = policyIds.length
    ? await supabase
        .from("policy_versions")
        .select("*")
        .in("policy_id", policyIds)
        .order("version_number", { ascending: false })
    : { data: [] };

  const versionRows = versions ?? [];
  const publishedVersionIds = versionRows
    .filter((version) => version.status === "published")
    .map((version) => version.id);

  const ownerIds = [
    ...new Set(
      policyRows
        .map((policy) => policy.owner_employee_id)
        .filter((value): value is string => value !== null),
    ),
  ];
  const actorIds = [
    ...new Set(
      versionRows
        .flatMap((version) => [version.approved_by, version.published_by])
        .filter((value): value is string => value !== null),
    ),
  ];

  const [
    { data: owners },
    { data: actors },
    { data: acknowledgements },
    { count: eligibleCount },
    { data: employees },
  ] = await Promise.all([
    ownerIds.length
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name")
          .in("id", ownerIds)
      : Promise.resolve({ data: [] }),
    actorIds.length
      ? supabase.from("profiles").select("id, full_name").in("id", actorIds)
      : Promise.resolve({ data: [] }),
    // Acknowledgement rows are readable by policy reporters and managers; an
    // ordinary reader sees only their own, so coverage is not offered to them.
    (canReport || canManage) && publishedVersionIds.length
      ? supabase
          .from("policy_acknowledgements")
          .select("version_id, employee_id, acknowledged_at")
          .in("version_id", publishedVersionIds)
      : Promise.resolve({ data: [] }),
    // The population `publish_policy_version` notifies: active employees who
    // are still employed. If employee rows are not visible to this caller the
    // count comes back null and the page says so rather than inventing one.
    canReport
      ? supabase
          .from("employees")
          .select("id", { count: "exact", head: true })
          .eq("company_id", activeCompany.id)
          .eq("record_status", "active")
          .not("employment_status", "in", "(terminated,retired,deceased)")
      : Promise.resolve({ count: null }),
    canManage
      ? supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name, employee_number")
          .eq("company_id", activeCompany.id)
          .eq("record_status", "active")
          .order("surname")
          .limit(500)
      : Promise.resolve({ data: [] }),
  ]);

  const ownerNameById = new Map(
    (owners ?? []).map((owner) => [owner.id, employeeDisplayName(owner)]),
  );
  const actorNameById = new Map(
    (actors ?? []).map((actor) => [actor.id, actor.full_name]),
  );
  const employeeOptions: EmployeeOption[] = (employees ?? []).map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
  }));

  const acknowledgementRows = acknowledgements ?? [];
  const acknowledgedByVersion = new Map<string, number>();
  const lastAcknowledgedByVersion = new Map<string, string>();
  for (const row of acknowledgementRows) {
    acknowledgedByVersion.set(
      row.version_id,
      (acknowledgedByVersion.get(row.version_id) ?? 0) + 1,
    );
    const current = lastAcknowledgedByVersion.get(row.version_id);
    if (!current || row.acknowledged_at > current) {
      lastAcknowledgedByVersion.set(row.version_id, row.acknowledged_at);
    }
  }

  if (policyRows.length === 0) {
    return (
      <div>
        <PageHeader title="Policies" description={DESCRIPTION}>
          {canManage ? (
            <NewPolicyDialog
              companyId={activeCompany.id}
              employees={employeeOptions}
            />
          ) : null}
        </PageHeader>
        <EmptyState
          title="No policies yet"
          description={
            canManage
              ? "Create a policy, write its first version, have it approved, then publish it."
              : "No policy has been published for this company yet."
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Policies" description={DESCRIPTION}>
        {canManage ? (
          <NewPolicyDialog
            companyId={activeCompany.id}
            employees={employeeOptions}
          />
        ) : null}
      </PageHeader>

      <div className="grid gap-6">
        {policyRows.map((policy) => {
          const allVersions = versionRows.filter(
            (version) => version.policy_id === policy.id,
          );
          const current =
            allVersions.find((version) => version.status === "published") ?? null;
          const drafts = allVersions.filter((version) => version.status === "draft");
          const highestNumber = allVersions.reduce(
            (max, version) => Math.max(max, version.version_number),
            0,
          );
          const acknowledged = current
            ? (acknowledgedByVersion.get(current.id) ?? 0)
            : 0;
          const coverage = current
            ? coveragePercent(acknowledged, eligibleCount ?? null)
            : null;

          return (
            <Card key={policy.id}>
              <CardHeader>
                <CardTitle>
                  <span className="font-mono text-sm text-muted-foreground">
                    {policy.code}
                  </span>{" "}
                  {policy.title}
                </CardTitle>
                <CardDescription>
                  {policy.description ?? "No description recorded."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      {capitalise(humanise(policy.category))}
                    </Badge>
                    {policy.company_id === null ? (
                      <Badge variant="secondary">Applies across the group</Badge>
                    ) : null}
                    {policy.is_archived ? (
                      <Badge variant="secondary">
                        Archived — not shown in the library
                      </Badge>
                    ) : null}
                    {current ? (
                      <Badge
                        variant={versionStatusStyle(current.status).variant}
                        className={versionStatusStyle(current.status).className}
                      >
                        Version {current.version_number} in force
                      </Badge>
                    ) : (
                      <Badge variant="outline">No version in force</Badge>
                    )}
                    <span className="text-sm text-muted-foreground">
                      {current
                        ? `Effective ${formatDate(current.effective_from)}${
                            current.effective_to
                              ? ` until ${formatDate(current.effective_to)}`
                              : ""
                          }`
                        : "Nothing has been published for this policy yet."}
                      {policy.owner_employee_id
                        ? ` · Owner ${ownerNameById.get(policy.owner_employee_id) ?? "not visible"}`
                        : ""}
                      {policy.review_cycle_months
                        ? ` · Reviewed every ${plural(policy.review_cycle_months, "month")}`
                        : ""}
                    </span>
                  </div>

                  {current ? (
                    <>
                      <p className="text-sm text-muted-foreground">
                        {current.requires_acknowledgement
                          ? `Everyone it applies to is asked to acknowledge it within ${plural(
                              current.acknowledgement_due_days,
                              "day",
                            )} of the effective date.`
                          : "No acknowledgement is asked for on this version."}
                      </p>
                      {current.summary_of_changes ? (
                        <p className="rounded-md border px-3 py-2 text-sm">
                          <span className="text-muted-foreground">
                            What changed:{" "}
                          </span>
                          {current.summary_of_changes}
                        </p>
                      ) : null}
                      <details className="rounded-lg border">
                        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
                          Read version {current.version_number}
                        </summary>
                        <p className="border-t px-3 py-3 text-sm whitespace-pre-line">
                          {current.body ?? "No text recorded on this version."}
                        </p>
                      </details>
                    </>
                  ) : null}

                  {/* Coverage — POLICIES_REPORT */}
                  {canReport && current ? (
                    <section className="grid gap-1 rounded-md border p-3">
                      <h2 className="text-sm font-medium">
                        Acknowledgement coverage
                      </h2>
                      {!current.requires_acknowledgement ? (
                        <p className="text-sm text-muted-foreground">
                          This version does not ask for an acknowledgement, so
                          there is nothing to chase.
                        </p>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {eligibleCount === null
                            ? `${plural(acknowledged, "acknowledgement")} recorded against version ${current.version_number}. The eligible headcount is not visible to your account, so no percentage is shown.`
                            : `${acknowledged} of ${eligibleCount} employees have acknowledged version ${current.version_number}${
                                coverage === null ? "" : ` (${coverage}%)`
                              }. ${
                                eligibleCount - acknowledged <= 0
                                  ? "Nobody is outstanding."
                                  : `${eligibleCount - acknowledged} outstanding.`
                              }`}
                          {lastAcknowledgedByVersion.has(current.id)
                            ? ` Most recent ${formatDateTime(
                                lastAcknowledgedByVersion.get(current.id),
                              )}.`
                            : ""}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Counted against active employees who are still employed —
                        the same population the database notifies when a version
                        is published.
                      </p>
                    </section>
                  ) : null}

                  {/* Version editor — POLICIES_MANAGE */}
                  {canManage ? (
                    <section className="grid gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-sm font-medium">Versions</h2>
                        <div className="flex flex-wrap gap-2">
                          <NewVersionDialog
                            policyId={policy.id}
                            policyTitle={policy.title}
                            nextVersionNumber={highestNumber + 1}
                            currentBody={current?.body ?? null}
                          />
                          <EditPolicyDialog
                            policy={{
                              id: policy.id,
                              companyId: policy.company_id,
                              code: policy.code,
                              title: policy.title,
                              category: policy.category,
                              description: policy.description,
                              ownerEmployeeId: policy.owner_employee_id,
                              reviewCycleMonths: policy.review_cycle_months,
                            }}
                            employees={employeeOptions}
                          />
                          <ArchivePolicyButton
                            policyId={policy.id}
                            archived={policy.is_archived}
                          />
                        </div>
                      </div>

                      {drafts.length > 0 ? (
                        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                          {plural(drafts.length, "draft")} not yet published. A
                          draft binds nobody and is not visible outside the
                          policy team.
                        </p>
                      ) : null}

                      <div className="overflow-x-auto rounded-lg border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-16">Version</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Effective</TableHead>
                              <TableHead>Approved</TableHead>
                              <TableHead>Published</TableHead>
                              <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {allVersions.map((version) => {
                              const style = versionStatusStyle(version.status);
                              const isDraft = version.status === "draft";
                              return (
                                <TableRow key={version.id}>
                                  <TableCell className="tabular-nums">
                                    {version.version_number}
                                  </TableCell>
                                  <TableCell>
                                    <Badge
                                      variant={style.variant}
                                      className={style.className}
                                    >
                                      {style.label}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="whitespace-nowrap">
                                    {formatDate(version.effective_from)}
                                    {version.effective_to
                                      ? ` – ${formatDate(version.effective_to)}`
                                      : ""}
                                  </TableCell>
                                  <TableCell className="text-muted-foreground">
                                    {version.approved_by
                                      ? `${
                                          actorNameById.get(version.approved_by) ??
                                          "Unknown user"
                                        } · ${formatDate(version.approved_at)}`
                                      : "Not approved"}
                                  </TableCell>
                                  <TableCell className="text-muted-foreground">
                                    {version.published_by
                                      ? `${
                                          actorNameById.get(version.published_by) ??
                                          "Unknown user"
                                        } · ${formatDate(version.published_at)}`
                                      : "—"}
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex flex-wrap justify-end gap-2">
                                      {isDraft ? (
                                        <>
                                          <EditVersionDialog
                                            version={{
                                              id: version.id,
                                              policyId: version.policy_id,
                                              versionNumber: version.version_number,
                                              body: version.body,
                                              summaryOfChanges:
                                                version.summary_of_changes,
                                              effectiveFrom: version.effective_from,
                                              requiresAcknowledgement:
                                                version.requires_acknowledgement,
                                              acknowledgementDueDays:
                                                version.acknowledgement_due_days,
                                            }}
                                          />
                                          {version.approved_by === null ? (
                                            <ApproveVersionButton
                                              versionId={version.id}
                                            />
                                          ) : (
                                            <PublishVersionButton
                                              versionId={version.id}
                                              policyTitle={policy.title}
                                              versionNumber={version.version_number}
                                              effectiveFrom={version.effective_from}
                                              requiresAcknowledgement={
                                                version.requires_acknowledgement
                                              }
                                              supersedesVersion={
                                                current?.version_number ?? null
                                              }
                                            />
                                          )}
                                        </>
                                      ) : (
                                        <span className="text-xs text-muted-foreground">
                                          Published text cannot be edited — issue a
                                          new version
                                        </span>
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </section>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
