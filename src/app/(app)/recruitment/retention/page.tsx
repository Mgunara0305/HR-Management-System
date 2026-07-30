import type { Metadata } from "next";

import { getAccessContext, requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";

import { RetentionControls } from "./retention-controls";

export const metadata: Metadata = { title: "Candidate retention" };

/**
 * The preview screen for candidate data retention.
 *
 * This page shows who would be destroyed and, for everybody who would not, the
 * reason. The exempt list is as important as the eligible one: it is the only
 * place anybody can check that the rules are working before they run.
 *
 * Names are shown as an initial and a surname. A screen listing the people
 * about to be deleted does not need to restate their full name and national ID
 * for somebody to screenshot.
 */
export default async function RetentionPage() {
  await requirePermission(PERMISSIONS.RECRUITMENT_MANAGE);

  const company = await getActiveCompany(await getAccessContext());
  const supabase = await getServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: policy }, { data: preview }, { data: runs }] =
    await Promise.all([
      company?.id
        ? supabase
            .from("retention_policies")
            .select(
              "retain_months, action, legal_basis, approved_by_name, approved_by_role, approved_on, policy_reference, is_active",
            )
            .eq("company_id", company.id)
            .eq("record_class", "candidate")
            .maybeSingle()
        : Promise.resolve({ data: null }),
      company?.id
        ? supabase.rpc("preview_candidate_retention", { p_company: company.id })
        : Promise.resolve({ data: null }),
      supabase
        .from("retention_runs")
        .select(
          "id, status, as_of, requested_by, requested_by_name, requested_at, approved_by_name, approved_at, eligible_count, exempt_count, anonymised_count, purged_count, skipped_at_execution",
        )
        .order("requested_at", { ascending: false })
        .limit(10),
    ]);

  const rows = (preview ?? []) as {
    candidate_id: string;
    candidate: string;
    eligible: boolean;
    reason: string;
    last_activity: string;
  }[];
  const eligible = rows.filter((r) => r.eligible);
  const exempt = rows.filter((r) => !r.eligible);
  const pending = (runs ?? []).find((r) => r.status === "pending_approval");

  return (
    <>
      <PageHeader
        title="Candidate retention"
        description="Personal data about people who never worked here. Kept only as long as the policy says, then anonymised or removed — by two people and a scheduled job, never by one click."
      />

      {!policy?.is_active ? (
        <Alert variant="destructive" className="mb-6">
          <AlertTitle>No retention policy for this company</AlertTitle>
          <AlertDescription>
            Nothing can be deleted until a policy is agreed and recorded, with a
            stated legal basis and a named approver. The absence of a rule is not
            permission to destroy personal data.
          </AlertDescription>
        </Alert>
      ) : (
        <div className="bg-muted/40 mb-6 rounded-lg border p-4 text-sm">
          <p className="font-medium">
            Records are kept for {policy.retain_months} months after the last
            decision, then{" "}
            {policy.action === "purge" ? "removed entirely" : "anonymised"}.
          </p>
          <p className="text-muted-foreground mt-1">{policy.legal_basis}</p>
          <p className="text-muted-foreground mt-2 text-xs">
            Approved by {policy.approved_by_name} ({policy.approved_by_role}) on{" "}
            {policy.approved_on} · {policy.policy_reference}
          </p>
        </div>
      )}

      <RetentionControls
        hasPolicy={Boolean(policy?.is_active)}
        eligibleCount={eligible.length}
        pendingRun={
          pending
            ? {
                id: pending.id,
                requestedByName: pending.requested_by_name ?? "unknown",
                requestedByYou: pending.requested_by === user?.id,
                eligibleCount: pending.eligible_count,
                asOf: pending.as_of,
              }
            : null
        }
      />

      <section className="mt-8">
        <h2 className="mb-1 text-lg font-semibold">
          Would be {policy?.action === "purge" ? "removed" : "anonymised"} (
          {eligible.length})
        </h2>
        <p className="text-muted-foreground mb-3 text-sm">
          Nothing on this list is touched until a second person approves it and
          the scheduled job runs. Every entry is re-checked at that point.
        </p>
        {eligible.length === 0 ? (
          <EmptyState
            title="Nothing is due"
            description="No candidate record has passed its retention period."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Candidate</TableHead>
                  <TableHead>Last activity</TableHead>
                  <TableHead>Why</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {eligible.map((r) => (
                  <TableRow key={r.candidate_id}>
                    <TableCell className="font-medium">{r.candidate}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {r.last_activity}
                    </TableCell>
                    <TableCell className="text-sm">{r.reason}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-1 text-lg font-semibold">Kept ({exempt.length})</h2>
        <p className="text-muted-foreground mb-3 text-sm">
          The reason matters as much as the list. This is where you check the
          rules are working before anything runs.
        </p>
        {exempt.length === 0 ? (
          <EmptyState title="Nothing is exempt" description="Every record is due." />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Candidate</TableHead>
                  <TableHead>Reason it is kept</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {exempt.map((r) => (
                  <TableRow key={r.candidate_id}>
                    <TableCell className="font-medium">{r.candidate}</TableCell>
                    <TableCell className="text-sm">{r.reason}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {(runs ?? []).length > 0 ? (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Previous runs</h2>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>As at</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Requested by</TableHead>
                  <TableHead>Approved by</TableHead>
                  <TableHead className="text-right">Eligible</TableHead>
                  <TableHead className="text-right">Done</TableHead>
                  <TableHead className="text-right">Skipped</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(runs ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.as_of}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          r.status === "completed"
                            ? "default"
                            : r.status === "pending_approval"
                              ? "secondary"
                              : "outline"
                        }
                      >
                        {r.status.replaceAll("_", " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.requested_by_name ?? "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.approved_by_name ?? "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.eligible_count}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.anonymised_count + r.purged_count}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {/* Records approved for deletion that became exempt
                          before it happened. Every one is a deletion that
                          would have been wrong. */}
                      {r.skipped_at_execution}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}
    </>
  );
}
