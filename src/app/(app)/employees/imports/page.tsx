import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import {
  IMPORT_TEMPLATES,
  isImportKind,
  readTotals,
  resumeStepForJob,
} from "@/domains/imports/templates";
import { Button } from "@/components/ui/button";
import {
  StatusBadge,
  type StatusTone,
} from "@/components/ui/status-badge";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { CancelJobButton, DownloadErrorsButton } from "./job-actions";

export const metadata: Metadata = { title: "Employee imports" };

/**
 * An import job's lifecycle, in tones.
 *
 * `uploaded` and `mapped` are unfinished work — the job is sitting there
 * waiting for somebody to carry on with it, which is exactly what the
 * Continue button is for. `validated` is not done either: the rows passed
 * their checks but nothing has been written yet.
 */
const STATUS_TONES: Record<string, StatusTone> = {
  uploaded: "warn",
  mapped: "warn",
  validated: "info",
  failed: "critical",
  imported: "good",
  cancelled: "neutral",
};

export default async function ImportsPage() {
  const ctx = await requirePermission(PERMISSIONS.EMPLOYEES_IMPORT);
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

  const { data: jobs, error } = await supabase
    .from("employee_import_jobs")
    .select("*")
    .eq("company_id", activeCompany.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return (
      <div>
        <PageHeader
          title="Employee imports"
          description={`Bulk imports for ${activeCompany.name}.`}
        />
        <EmptyState
          title="Could not load import jobs"
          description="Something went wrong while loading the import history. Refresh the page to try again."
        />
      </div>
    );
  }

  const rows = (jobs ?? []).map((job) => {
    const totals = readTotals(job.totals);
    const resumable = ["uploaded", "mapped", "validated", "failed"].includes(job.status);
    return {
      job,
      totals,
      kindLabel: isImportKind(job.kind) ? IMPORT_TEMPLATES[job.kind].label : job.kind,
      continueHref: resumable
        ? `/employees/imports/new?job=${job.id}&step=${resumeStepForJob(job.status, totals)}`
        : null,
      showErrors:
        totals.invalid > 0 && ["validated", "failed"].includes(job.status),
      cancellable: !["imported", "cancelled"].includes(job.status),
    };
  });

  return (
    <div>
      <PageHeader
        title="Employee imports"
        description={`Bulk imports for ${activeCompany.name}. Upload → map columns → validate → commit; files never import while they contain invalid rows.`}
      >
        <Button asChild>
          <Link href="/employees/imports/new">
            <Plus className="size-4" aria-hidden />
            New import
          </Link>
        </Button>
      </PageHeader>

      <DataTable
        columns={[
          {
            key: "file",
            header: "File",
            hideLabelInCard: true,
            cell: (r) => (
              <span
                className="block max-w-[240px] truncate font-medium"
                title={r.job.file_name}
              >
                {r.job.file_name}
              </span>
            ),
          },
          { key: "kind", header: "Kind", cell: (r) => r.kindLabel },
          {
            key: "status",
            header: "Status",
            cell: (r) => (
              <StatusBadge
                status={r.job.status}
                tone={STATUS_TONES[r.job.status] ?? "neutral"}
              />
            ),
          },
          {
            key: "rows",
            header: "Rows",
            cell: (r) => (
              <span className="text-muted-foreground">
                {r.totals.rows} rows
                {r.totals.valid > 0 ? ` · ${r.totals.valid} valid` : ""}
                {r.totals.invalid > 0 ? ` · ${r.totals.invalid} invalid` : ""}
                {r.totals.imported > 0 ? ` · ${r.totals.imported} imported` : ""}
              </span>
            ),
          },
          {
            key: "created",
            header: "Created",
            hideOnMobile: true,
            cell: (r) => (
              <span className="text-muted-foreground">
                {new Date(r.job.created_at).toLocaleString("en-GB")}
              </span>
            ),
          },
          {
            key: "actions",
            header: "Actions",
            align: "right",
            hideLabelInCard: true,
            cell: (r) => (
              <div className="flex flex-wrap justify-end gap-2">
                {r.continueHref ? (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={r.continueHref}>
                      Continue
                      <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  </Button>
                ) : null}
                {r.showErrors ? (
                  <DownloadErrorsButton
                    jobId={r.job.id}
                    fileName={`${r.job.file_name.replace(/\.[^.]+$/, "")}-errors.csv`}
                  />
                ) : null}
                {r.cancellable ? (
                  <CancelJobButton jobId={r.job.id} fileName={r.job.file_name} />
                ) : null}
              </div>
            ),
          },
        ]}
        rows={rows}
        rowKey={(r) => r.job.id}
        params={{
          page: 1,
          pageSize: Math.max(rows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/employees/imports"
        total={rows.length}
        caption="Employee import jobs"
        emptyTitle="No imports yet"
        emptyDescription="Start a new import to bulk-load employees, qualifications, skills, or dependants from CSV or Excel."
        emptyAction={
          <Button asChild>
            <Link href="/employees/imports/new">
              <Plus className="size-4" aria-hidden />
              New import
            </Link>
          </Button>
        }
      />
    </div>
  );
}
