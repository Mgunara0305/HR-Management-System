import type { Metadata } from "next";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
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

  const statusBadge = (job: (typeof rows)[number]) => {
    switch (job.status) {
      case "succeeded":
        return <Badge variant="default">Ready</Badge>;
      case "queued":
        return <Badge variant="secondary">Queued</Badge>;
      case "running":
        return <Badge variant="secondary">Building</Badge>;
      case "failed":
        return <Badge variant="destructive">Failed</Badge>;
      case "expired":
        return <Badge variant="outline">Expired</Badge>;
      default:
        return <Badge variant="outline">{job.status}</Badge>;
    }
  };

  return (
    <>
      <PageHeader
        title="Your exports"
        description="Files you have asked for. Each one contains what you could read at the moment it was produced, and is deleted a day later — nobody else can see this list."
      />

      {rows.length === 0 ? (
        <EmptyState
          title="No exports yet"
          description="Run a report and choose Export. Large ones are built in the background and appear here when they are ready."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Report</TableHead>
                <TableHead>Format</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Rows</TableHead>
                <TableHead className="text-right">Size</TableHead>
                <TableHead>Requested</TableHead>
                <TableHead>Deleted in</TableHead>
                <TableHead className="text-right">Download</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((job) => (
                <TableRow key={job.id}>
                  <TableCell className="font-medium">
                    {job.report_code.replaceAll("_", " ")}
                    {job.schedule_id ? (
                      <span className="text-muted-foreground ml-2 text-xs">
                        scheduled
                      </span>
                    ) : null}
                    {job.error ? (
                      <p className="text-destructive mt-1 max-w-md text-xs">
                        {job.error}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="uppercase">{job.format}</TableCell>
                  <TableCell>{statusBadge(job)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {job.row_count?.toLocaleString() ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {size(job.byte_size)}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {when(job.requested_at)}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {expiry(job)}
                  </TableCell>
                  <TableCell className="text-right">
                    {job.status === "succeeded" ? (
                      <DownloadAgain
                        jobId={job.id}
                        downloadCount={job.download_count}
                      />
                    ) : (
                      <span className="text-muted-foreground text-sm">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
