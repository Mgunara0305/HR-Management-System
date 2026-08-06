import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { PageHeader } from "@/components/shell/page-header";
import { DataTable } from "@/components/data/data-table";
import { StatusBadge } from "@/components/ui/status-badge";

import { DownloadAgain } from "./download-again";

export const metadata: Metadata = { title: "Your exports" };

/**
 * The exports a person has asked for.
 *
 * Their own, and only their own. The policy on `report_export_jobs` restricts
 * selection to `requested_by = auth.uid()`, so this page needs no filtering of
 * its own and an administrator does not get a view of everybody's — a job row
 * carries the report code and its parameters, and for something like a
 * disciplinary report that is disclosive before any file is opened.
 *
 * Expiry is shown rather than hidden. An export that quietly disappears is
 * worse than one that said when it would go.
 */
export default async function ExportsPage() {
  await requirePermission(PERMISSIONS.REPORTS_READ);

  const supabase = await getServerSupabase();
  const { data: jobs } = await supabase
    .from("report_export_jobs")
    .select(
      "id, report_code, format, status, row_count, byte_size, requested_at, expires_at, error, download_count, schedule_id",
    )
    .order("requested_at", { ascending: false })
    .limit(50);

  const rows = jobs ?? [];

  const size = (bytes: number | null) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  };

  const when = (iso: string | null) =>
    iso ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") : "—";

  // An absolute time rather than a countdown. A countdown needs the current
  // clock, which a server component must not read during render, and it is the
  // less useful of the two anyway: somebody deciding whether to re-download
  // wants the deadline, not an approximation of how long is left.
  const expiry = (job: (typeof rows)[number]) => {
    if (job.status === "expired") return "Deleted";
    if (!job.expires_at) return "—";
    return when(job.expires_at);
  };

  /**
   * The shared tones, with this page's own wording kept.
   *
   * One override matters. `expired` is critical in the shared mapping, which
   * is right for a contract or a licence — something has lapsed that should
   * not have. An export artefact expires by design after a day; that is the
   * retention rule working, not a failure, and colouring it red would teach
   * people to ignore red.
   */
  const statusBadge = (job: (typeof rows)[number]) => {
    const label = { succeeded: "Ready", running: "Building" }[
      job.status as string
    ];
    return (
      <StatusBadge
        status={job.status}
        label={label}
        tone={job.status === "expired" ? "neutral" : undefined}
      />
    );
  };

  return (
    <>
      <PageHeader
        title="Your exports"
        description="Files you have asked for. Each one contains what you could read at the moment it was produced, and is deleted a day later — nobody else can see this list."
      />

      <DataTable
        columns={[
          {
            key: "report",
            header: "Report",
            hideLabelInCard: true,
            cell: (job) => (
              <div className="font-medium">
                {job.report_code.replaceAll("_", " ")}
                {job.schedule_id ? (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    scheduled
                  </span>
                ) : null}
                {job.error ? (
                  <p className="mt-1 max-w-md text-xs font-normal text-destructive">
                    {job.error}
                  </p>
                ) : null}
              </div>
            ),
          },
          {
            key: "format",
            header: "Format",
            cell: (job) => <span className="uppercase">{job.format}</span>,
          },
          { key: "status", header: "Status", cell: statusBadge },
          {
            key: "rows",
            header: "Rows",
            align: "right",
            hideOnMobile: true,
            cell: (job) => (
              <span className="tabular-nums">
                {job.row_count?.toLocaleString() ?? "—"}
              </span>
            ),
          },
          {
            key: "size",
            header: "Size",
            align: "right",
            cell: (job) => (
              <span className="tabular-nums">{size(job.byte_size)}</span>
            ),
          },
          {
            key: "requested",
            header: "Requested",
            hideOnMobile: true,
            cell: (job) => (
              <span className="text-sm text-muted-foreground">
                {when(job.requested_at)}
              </span>
            ),
          },
          {
            key: "expiry",
            header: "Deleted in",
            cell: (job) => (
              <span className="text-sm text-muted-foreground">
                {expiry(job)}
              </span>
            ),
          },
          {
            key: "download",
            header: "Download",
            align: "right",
            hideLabelInCard: true,
            cell: (job) =>
              job.status === "succeeded" ? (
                <DownloadAgain
                  jobId={job.id}
                  downloadCount={job.download_count}
                />
              ) : (
                <span className="text-sm text-muted-foreground">—</span>
              ),
          },
        ]}
        rows={rows}
        rowKey={(job) => job.id}
        // Already limited by the query; artefacts are deleted after a day, so
        // this list stays short by construction rather than by paging.
        params={{
          page: 1,
          pageSize: Math.max(rows.length, 1),
          query: "",
          sort: null,
          direction: "asc",
        }}
        searchParams={undefined}
        pathname="/reports/exports"
        total={rows.length}
        caption="Your report exports"
        emptyTitle="No exports yet"
        emptyDescription="Run a report and choose Export. Large ones are built in the background and appear here when they are ready."
      />
    </>
  );
}
