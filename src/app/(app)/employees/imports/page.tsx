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
import { CancelJobButton, DownloadErrorsButton } from "./job-actions";

export const metadata: Metadata = { title: "Employee imports" };

const STATUS_BADGES: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  uploaded: "secondary",
  mapped: "secondary",
  validated: "default",
  failed: "destructive",
  imported: "default",
  cancelled: "outline",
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

      {rows.length === 0 ? (
        <EmptyState
          title="No imports yet"
          description="Start a new import to bulk-load employees, qualifications, skills, or dependants from CSV or Excel."
        >
          <Button asChild>
            <Link href="/employees/imports/new">
              <Plus className="size-4" aria-hidden />
              New import
            </Link>
          </Button>
        </EmptyState>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>File</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Rows</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ job, totals, kindLabel, continueHref, showErrors, cancellable }) => (
                  <TableRow key={job.id}>
                    <TableCell className="max-w-[240px] truncate font-medium" title={job.file_name}>
                      {job.file_name}
                    </TableCell>
                    <TableCell>{kindLabel}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_BADGES[job.status] ?? "secondary"}>
                        {job.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {totals.rows} rows
                      {totals.valid > 0 ? ` · ${totals.valid} valid` : ""}
                      {totals.invalid > 0 ? ` · ${totals.invalid} invalid` : ""}
                      {totals.imported > 0 ? ` · ${totals.imported} imported` : ""}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(job.created_at).toLocaleString("en-GB")}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        {continueHref ? (
                          <Button asChild size="sm" variant="secondary">
                            <Link href={continueHref}>
                              Continue
                              <ArrowRight className="size-4" aria-hidden />
                            </Link>
                          </Button>
                        ) : null}
                        {showErrors ? (
                          <DownloadErrorsButton
                            jobId={job.id}
                            fileName={`${job.file_name.replace(/\.[^.]+$/, "")}-errors.csv`}
                          />
                        ) : null}
                        {cancellable ? (
                          <CancelJobButton jobId={job.id} fileName={job.file_name} />
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="grid gap-2 md:hidden">
            {rows.map(({ job, totals, kindLabel, continueHref, showErrors, cancellable }) => (
              <div key={job.id} className="rounded-lg border p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-medium" title={job.file_name}>
                    {job.file_name}
                  </p>
                  <Badge variant={STATUS_BADGES[job.status] ?? "secondary"}>
                    {job.status}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {kindLabel} · {totals.rows} rows
                  {totals.invalid > 0 ? ` · ${totals.invalid} invalid` : ""}
                  {totals.imported > 0 ? ` · ${totals.imported} imported` : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(job.created_at).toLocaleString("en-GB")}
                </p>
                {continueHref || showErrors || cancellable ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {continueHref ? (
                      <Button asChild size="sm" variant="secondary">
                        <Link href={continueHref}>
                          Continue
                          <ArrowRight className="size-4" aria-hidden />
                        </Link>
                      </Button>
                    ) : null}
                    {showErrors ? (
                      <DownloadErrorsButton
                        jobId={job.id}
                        fileName={`${job.file_name.replace(/\.[^.]+$/, "")}-errors.csv`}
                      />
                    ) : null}
                    {cancellable ? (
                      <CancelJobButton jobId={job.id} fileName={job.file_name} />
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
