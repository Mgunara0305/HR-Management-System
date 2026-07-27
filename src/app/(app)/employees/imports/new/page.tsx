import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import {
  IMPORT_TEMPLATES,
  isImportKind,
  readMapping,
  readRawRow,
  readRowErrors,
  readTotals,
  resumeStepForJob,
} from "@/domains/imports/templates";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  ImportStepper,
  StepCommit,
  StepMapColumns,
  StepUpload,
  StepValidate,
} from "./import-steps";

export const metadata: Metadata = { title: "New import" };

const STEP_NAMES = ["Upload", "Map columns", "Validate", "Commit"] as const;

export default async function NewImportPage({
  searchParams,
}: {
  searchParams: Promise<{ job?: string; step?: string }>;
}) {
  const params = await searchParams;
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

  // Resume an existing job when ?job= is present.
  const job = params.job
    ? (
        await supabase
          .from("employee_import_jobs")
          .select("*")
          .eq("id", params.job)
          .maybeSingle()
      ).data
    : null;

  if (params.job && !job) {
    return (
      <EmptyState
        title="Import job not found"
        description="It may have been removed, or you may not have import access for its company."
      >
        <Button asChild variant="outline">
          <Link href="/employees/imports">Back to imports</Link>
        </Button>
      </EmptyState>
    );
  }

  if (job && job.status === "cancelled") {
    return (
      <EmptyState
        title="This import was cancelled"
        description="Cancelled imports cannot be resumed. Start a new import to upload the file again."
      >
        <Button asChild>
          <Link href="/employees/imports/new">Start a new import</Link>
        </Button>
      </EmptyState>
    );
  }

  if (job && !isImportKind(job.kind)) {
    return (
      <EmptyState
        title="Unsupported import kind"
        description={`Imports of kind "${job.kind}" are not available in this phase.`}
      >
        <Button asChild variant="outline">
          <Link href="/employees/imports">Back to imports</Link>
        </Button>
      </EmptyState>
    );
  }

  const totals = job ? readTotals(job.totals) : null;
  const maxStep = job && totals ? resumeStepForJob(job.status, totals) : 1;

  let step = Number(params.step) || (job && totals ? resumeStepForJob(job.status, totals) : 1);
  step = Math.min(4, Math.max(1, step));
  if (!job) step = 1;
  else if (step === 1) step = 2; // upload is done once a job exists
  if (job?.status === "imported") step = 4;

  // Per-step data.
  const headers: string[] = [];
  const samples: Record<string, string[]> = {};
  if (job && step === 2) {
    const { data: firstRows } = await supabase
      .from("employee_import_rows")
      .select("raw")
      .eq("job_id", job.id)
      .lte("row_no", 8)
      .order("row_no");
    for (const row of firstRows ?? []) {
      const raw = readRawRow(row.raw);
      for (const [key, value] of Object.entries(raw)) {
        if (!headers.includes(key)) headers.push(key);
        const bucket = (samples[key] ??= []);
        const trimmed = value.trim();
        if (trimmed !== "" && bucket.length < 3 && !bucket.includes(trimmed)) {
          bucket.push(trimmed);
        }
      }
    }
  }

  let invalidRows: { row_no: number; errors: string[] }[] = [];
  if (job && step === 3) {
    const { data } = await supabase
      .from("employee_import_rows")
      .select("row_no, errors")
      .eq("job_id", job.id)
      .eq("status", "invalid")
      .order("row_no")
      .limit(20);
    invalidRows = (data ?? []).map((row) => ({
      row_no: row.row_no,
      errors: readRowErrors(row.errors),
    }));
  }

  const jobCompanyName = job
    ? (ctx.companies.find((c) => c.id === job.company_id)?.name ?? activeCompany.name)
    : activeCompany.name;
  const kind = job && isImportKind(job.kind) ? job.kind : null;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="New import"
        description={
          job && kind
            ? `Step ${step} of 4 · ${STEP_NAMES[step - 1]} · ${IMPORT_TEMPLATES[kind].label} · ${job.file_name}`
            : `Step 1 of 4 · Upload · Bulk import into ${activeCompany.name}`
        }
      >
        <Button asChild variant="ghost">
          <Link href="/employees/imports">All imports</Link>
        </Button>
      </PageHeader>

      <ImportStepper current={step} jobId={job?.id ?? null} maxStep={maxStep} />

      <div className="mt-6">
        {step === 1 || !job || !kind || !totals ? (
          <StepUpload companyId={activeCompany.id} />
        ) : step === 2 ? (
          <StepMapColumns
            jobId={job.id}
            fields={IMPORT_TEMPLATES[kind].fields}
            headers={headers}
            samples={samples}
            mapping={readMapping(job.column_mapping)}
          />
        ) : step === 3 ? (
          <StepValidate
            jobId={job.id}
            status={job.status}
            fileName={job.file_name}
            totals={totals}
            invalidRows={invalidRows}
          />
        ) : (
          <StepCommit
            jobId={job.id}
            status={job.status}
            kind={kind}
            totals={totals}
            companyName={jobCompanyName}
          />
        )}
      </div>
    </div>
  );
}
