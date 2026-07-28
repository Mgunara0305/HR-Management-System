import type { Metadata } from "next";

import { getAccessContext } from "@/lib/permissions";
import { getPolicySupabase } from "@/domains/policies/schema";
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
  acknowledgementMethodLabel,
  formatDate,
  formatDateTime,
} from "@/domains/policies/format";
import { AcknowledgeForm } from "./acknowledge-form";

export const metadata: Metadata = { title: "My policies" };

const DESCRIPTION =
  "The policies you have been asked to read, and the ones you have already acknowledged.";

export default async function MyPoliciesPage() {
  await getAccessContext();
  const supabase = await getPolicySupabase();

  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) {
    return (
      <div>
        <PageHeader title="My policies" description={DESCRIPTION} />
        <EmptyState
          title="No employee record"
          description="No employee record is linked to your account, so there is nothing to show here."
        />
      </div>
    );
  }

  // What is still owed, worked out by the database rather than tracked
  // separately, so it cannot drift from what has actually been published.
  const { data: outstanding, error: outstandingError } = await supabase.rpc(
    "outstanding_policy_acknowledgements",
    { p_employee: employeeId },
  );

  const outstandingRows = outstanding ?? [];
  const outstandingVersionIds = outstandingRows.map((row) => row.version_id);

  const [{ data: outstandingVersions }, { data: acknowledgements }] =
    await Promise.all([
      outstandingVersionIds.length
        ? supabase
            .from("policy_versions")
            .select("id, body, summary_of_changes, acknowledgement_due_days")
            .in("id", outstandingVersionIds)
        : Promise.resolve({ data: [] }),
      supabase
        .from("policy_acknowledgements")
        .select("id, version_id, acknowledged_at, method, note")
        .eq("employee_id", employeeId)
        .order("acknowledged_at", { ascending: false }),
    ]);

  const acknowledgementRows = acknowledgements ?? [];
  const acknowledgedVersionIds = acknowledgementRows.map((row) => row.version_id);

  const { data: acknowledgedVersions } = acknowledgedVersionIds.length
    ? await supabase
        .from("policy_versions")
        .select("id, policy_id, version_number, effective_from")
        .in("id", acknowledgedVersionIds)
    : { data: [] };

  const acknowledgedVersionRows = acknowledgedVersions ?? [];
  const policyIds = [
    ...new Set(acknowledgedVersionRows.map((version) => version.policy_id)),
  ];
  const { data: policies } = policyIds.length
    ? await supabase.from("policies").select("id, code, title").in("id", policyIds)
    : { data: [] };

  const versionById = new Map(
    (outstandingVersions ?? []).map((version) => [version.id, version]),
  );
  const acknowledgedVersionById = new Map(
    acknowledgedVersionRows.map((version) => [version.id, version]),
  );
  const policyById = new Map(
    (policies ?? []).map((policy) => [policy.id, policy]),
  );

  const overdueCount = outstandingRows.filter((row) => row.is_overdue).length;

  return (
    <div className="grid gap-6">
      <PageHeader title="My policies" description={DESCRIPTION} />

      {/* Outstanding */}
      <section className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">To read</h2>
          {outstandingRows.length > 0 ? (
            <Badge variant="outline">
              {outstandingRows.length === 1
                ? "1 policy"
                : `${outstandingRows.length} policies`}
            </Badge>
          ) : null}
          {overdueCount > 0 ? (
            <Badge variant="destructive">{overdueCount} past the due date</Badge>
          ) : null}
        </div>

        {outstandingError ? (
          <p className="text-sm text-destructive">
            Your outstanding policies could not be loaded: {outstandingError.message}
          </p>
        ) : outstandingRows.length === 0 ? (
          <EmptyState
            title="Nothing outstanding"
            description="You have acknowledged every policy currently asked of you."
          />
        ) : (
          outstandingRows.map((row) => {
            const version = versionById.get(row.version_id);
            return (
              <Card key={row.version_id}>
                <CardHeader>
                  <CardTitle>
                    <span className="font-mono text-sm text-muted-foreground">
                      {row.policy_code}
                    </span>{" "}
                    {row.policy_title}
                  </CardTitle>
                  <CardDescription>
                    Version {row.version_number} · in force from{" "}
                    {formatDate(row.effective_from)} · please acknowledge by{" "}
                    {formatDate(row.due_on)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4">
                    {row.is_overdue ? (
                      <p
                        role="alert"
                        className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
                      >
                        The date by which this was to be acknowledged has passed.
                        The policy applies from {formatDate(row.effective_from)}{" "}
                        either way.
                      </p>
                    ) : null}

                    {version?.summary_of_changes ? (
                      <p className="rounded-md border px-3 py-2 text-sm">
                        <span className="text-muted-foreground">
                          What changed:{" "}
                        </span>
                        {version.summary_of_changes}
                      </p>
                    ) : null}

                    <div className="rounded-lg border">
                      <p className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                        Version {row.version_number}
                      </p>
                      <p className="px-3 py-3 text-sm whitespace-pre-line">
                        {version?.body ??
                          "The text of this version is not available to show here."}
                      </p>
                    </div>

                    <AcknowledgeForm
                      versionId={row.version_id}
                      policyTitle={row.policy_title}
                      versionNumber={row.version_number}
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </section>

      {/* Already acknowledged */}
      <Card>
        <CardHeader>
          <CardTitle>Already acknowledged</CardTitle>
          <CardDescription>
            Each record points at the exact version you read, and stays on your
            record.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {acknowledgementRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You have not acknowledged a policy yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Policy</TableHead>
                    <TableHead className="w-20">Version</TableHead>
                    <TableHead>In force from</TableHead>
                    <TableHead>Acknowledged</TableHead>
                    <TableHead>How</TableHead>
                    <TableHead>Note</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {acknowledgementRows.map((row) => {
                    const version = acknowledgedVersionById.get(row.version_id);
                    const policy = version
                      ? policyById.get(version.policy_id)
                      : undefined;
                    return (
                      <TableRow key={row.id}>
                        <TableCell className="font-medium">
                          {policy ? (
                            <>
                              <span className="font-mono text-xs text-muted-foreground">
                                {policy.code}
                              </span>{" "}
                              {policy.title}
                            </>
                          ) : (
                            "A policy"
                          )}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {version?.version_number ?? "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(version?.effective_from)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDateTime(row.acknowledged_at)}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {acknowledgementMethodLabel(row.method)}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {row.note ?? "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
