import "server-only";

import { getAdminSupabase } from "@/lib/database/admin";
import { log } from "@/lib/logging";

import {
  ARTEFACT_TTL_SECONDS,
  artefactPath,
  deleteArtefacts,
  putArtefact,
} from "./artefacts";
import { renderReport } from "./render";
import { MAX_EXPORT_ROWS, type ExportFormat } from "./types";

/**
 * The export worker.
 *
 * One property carries the whole design: **the worker never reads report rows
 * itself**. It connects as the service role, which bypasses row level security
 * entirely, so anything it selected directly would be the whole group's data.
 * Instead it asks `app.run_report_as` to run the catalogue's function under the
 * requester's identity, and receives back exactly the rows that person was
 * entitled to.
 *
 * A payroll register rendered by the scheduler and delivered to a branch
 * manager is a company-wide leak that looks like a feature working correctly.
 * This is the line that prevents it.
 */

interface ExportJobRow {
  id: string;
  company_id: string | null;
  report_id: string | null;
  report_code: string;
  format: string;
  parameters: Record<string, unknown> | null;
  requested_by: string;
  attempts: number;
  max_attempts: number;
  schedule_id: string | null;
}

export interface ExportWorkerResult {
  claimed: number;
  succeeded: number;
  failed: number;
  retrying: number;
}

export async function processExportJobs(
  limit = 5,
): Promise<ExportWorkerResult> {
  const admin = getAdminSupabase();
  const result: ExportWorkerResult = {
    claimed: 0,
    succeeded: 0,
    failed: 0,
    retrying: 0,
  };

  const { data: claimed, error: claimError } = await admin.rpc(
    "claim_export_jobs",
    { p_limit: limit },
  );
  if (claimError) throw new Error(claimError.message);

  const jobs = (claimed ?? []) as unknown as ExportJobRow[];
  result.claimed = jobs.length;

  for (const job of jobs) {
    try {
      await renderOne(job);
      result.succeeded += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown";
      // Redacted by the logger, but the report code and job id are safe and
      // are what somebody debugging this actually needs.
      log.error("export.job_failed", {
        job: job.id,
        report: job.report_code,
        attempt: job.attempts,
        error: message,
      });
      const { data: status } = await admin.rpc("fail_export_job", {
        p_job: job.id,
        p_error: message,
      });
      if (status === "failed") {
        result.failed += 1;
        await notifyFailure(job);
      } else {
        result.retrying += 1;
      }
    }
  }

  return result;
}

async function renderOne(job: ExportJobRow): Promise<void> {
  const admin = getAdminSupabase();

  const { data: report, error: reportError } = await admin
    .from("report_definitions")
    .select("code, name, description, data_category")
    .eq("code", job.report_code)
    .maybeSingle();
  if (reportError) throw new Error(reportError.message);
  if (!report) throw new Error(`Report ${job.report_code} is no longer in the catalogue`);

  // The rows come back scoped to `requested_by`, never to the worker. The
  // function re-checks that they still hold the report's permission, so a
  // schedule outliving somebody's role renders nothing rather than something.
  const { data: rows, error: runError } = await admin.rpc("run_report_as", {
    p_user: job.requested_by,
    p_report_code: job.report_code,
    // Nullable uuid in SQL; the generated argument type omits the null.
    p_company: job.company_id as string,
    p_parameters: (job.parameters ?? {}) as never,
  });
  if (runError) throw new Error(runError.message);

  const records = (rows ?? []) as Record<string, unknown>[];
  if (records.length > MAX_EXPORT_ROWS) {
    throw new Error(
      `Too many rows: ${records.length} exceeds the ${MAX_EXPORT_ROWS} limit`,
    );
  }
  const columns = records.length > 0 ? Object.keys(records[0]) : [];

  const [{ data: profile }, { data: company }] = await Promise.all([
    admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", job.requested_by)
      .maybeSingle(),
    job.company_id
      ? admin.from("companies").select("name").eq("id", job.company_id).maybeSingle()
      : Promise.resolve({ data: null as { name: string } | null }),
  ]);

  const generatedAt = new Date();
  const rendered = await renderReport(job.format as ExportFormat, {
    report: {
      code: report.code,
      name: report.name,
      description: report.description,
      dataCategory: report.data_category,
    },
    columns,
    rows: records,
    parameters: job.parameters ?? {},
    generatedAt,
    generatedFor: profile?.full_name ?? profile?.email ?? job.requested_by,
    companyName: company?.name ?? null,
  });

  const path = artefactPath(job.id, job.format as ExportFormat);
  await putArtefact(path, rendered.body, job.format as ExportFormat);

  const { error: completeError } = await admin.rpc("complete_export_job", {
    p_job: job.id,
    p_storage_path: path,
    p_row_count: records.length,
    p_byte_size: rendered.body.byteLength,
    p_ttl_seconds: ARTEFACT_TTL_SECONDS,
  });
  if (completeError) {
    // The bytes are already written; leaving them would orphan an artefact
    // that no record points at, which is precisely the thing an expiry sweep
    // cannot clean up.
    await deleteArtefacts([path]);
    throw new Error(completeError.message);
  }

  await admin.rpc("notify_export_ready", {
    p_job: job.id,
    p_failed: false,
  });
}

async function notifyFailure(job: ExportJobRow): Promise<void> {
  try {
    const admin = getAdminSupabase();
    await admin.rpc("notify_export_ready", { p_job: job.id, p_failed: true });
  } catch (error) {
    log.error("export.notify_failed", {
      job: job.id,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

/**
 * Deletes the bytes behind expired artefacts.
 *
 * The row is marked expired first and the object removed second, so a crash
 * between the two leaves an orphaned file rather than a live download the
 * register believes is gone. Wrong in the safe direction.
 */
export async function sweepExpiredArtefacts(
  limit = 500,
): Promise<{ expired: number; deleted: number }> {
  const admin = getAdminSupabase();
  const { data, error } = await admin.rpc("expire_export_artefacts", {
    p_limit: limit,
  });
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as { id: string; storage_path: string }[];
  const paths = rows.map((r) => r.storage_path).filter(Boolean);
  const deleted = await deleteArtefacts(paths);

  if (rows.length > 0) {
    log.info("export.swept", { expired: rows.length, deleted });
  }
  return { expired: rows.length, deleted };
}
