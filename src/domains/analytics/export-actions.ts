"use server";

import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import {
  getAccessContext,
  requirePermission,
  requirePermissionInCompany,
} from "@/lib/permissions";
import type { PermissionKey } from "@/lib/permissions/keys";
import { AppError, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { parseOrThrow } from "@/lib/validation";
import {
  ARTEFACT_TTL_SECONDS,
  artefactPath,
  putArtefact,
  signArtefact,
} from "@/lib/reports/artefacts";
import { renderReport } from "@/lib/reports/render";
import {
  EXPORT_FORMATS,
  INLINE_ROW_LIMIT,
  MAX_EXPORT_ROWS,
  type ExportFormat,
} from "@/lib/reports/types";
import { getAdminSupabase } from "@/lib/database/admin";
import { log } from "@/lib/logging";

import { getReport, runReport } from "./queries";
import { sanitiseParameters, type ReportParameters } from "./report-params";

/**
 * Report exports.
 *
 * The order of operations here is the security design, so it is worth stating
 * plainly:
 *
 *   1. the caller's permission for this report in this company is checked
 *      **before a single row is read**;
 *   2. the report is then run through the caller's own client, so row level
 *      security decides what comes back — the export cannot contain anything
 *      they could not already see on screen;
 *   3. the file is written to a private bucket under an opaque path;
 *   4. the export is recorded in the append-only log with its row count, size
 *      and expiry;
 *   5. only then is a one-minute signed URL minted.
 *
 * A small report is rendered in the request. A large one is queued, and the
 * worker re-runs it as the requester. Both end with an artefact, an audit
 * record and an expiry, so there is one answer to "what left the system" rather
 * than one per code path.
 */

const exportSchema = z.object({
  code: z.string().min(1).max(64),
  format: z.enum(EXPORT_FORMATS),
  parameters: z.record(z.string(), z.string().max(64)).optional(),
});

export interface ExportOutcome {
  /** Present when the file is ready now. */
  jobId: string;
  status: "ready" | "queued";
  rowCount: number | null;
  fileName: string | null;
  downloadUrl: string | null;
  /** Set when the export was queued, explaining why. */
  message: string | null;
}

export async function exportReportAction(
  input: unknown,
): Promise<ActionResult<ExportOutcome>> {
  try {
    const { code, format, parameters } = parseOrThrow(exportSchema, input);
    const params: ReportParameters = sanitiseParameters(parameters ?? {});

    const access = await getAccessContext();
    const company = await getActiveCompany(access);
    if (company?.id && params.p_company === undefined) {
      params.p_company = company.id;
    }
    const companyId = (params.p_company as string | undefined) ?? null;

    // ---- 1. Permission, before any data is retrieved -------------------
    const report = await getReport(code);
    if (!report) throw new AppError("NOT_FOUND", "That report does not exist.");
    // The catalogue stores the key as text. It is a real permission key — the
    // catalogue's own foreign key to `permissions` guarantees that — but the
    // generated row type cannot express it.
    const permission = report.requiredPermission as PermissionKey;
    // With a company in scope the check is company-specific; without one it is
    // the global check. Falling back to no check at all when the company is
    // absent is how an unscoped export slips out.
    if (companyId) {
      await requirePermissionInCompany(permission, companyId);
    } else {
      await requirePermission(permission);
    }

    const supabase = await getServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new AppError("UNAUTHENTICATED", "Not signed in.");

    // ---- 2. Queue the job, which re-checks the permission in SQL -------
    const { data: jobId, error: queueError } = await supabase.rpc(
      "request_report_export",
      {
        p_report_code: code,
        // The SQL parameter is a nullable uuid; the generated type cannot say so.
        p_company: companyId as string,
        p_format: format,
        p_parameters: params as never,
      },
    );
    if (queueError || !jobId) {
      throw new AppError(
        "FORBIDDEN",
        "The export could not be queued, so it was not produced.",
      );
    }

    // ---- 3. Read, under the caller's own row level security -------------
    const { result } = await runReport(code, params, { limit: null });

    if (result.rowCount > MAX_EXPORT_ROWS) {
      await failJob(jobId, `Too many rows: ${result.rowCount}`);
      throw new AppError(
        "VALIDATION_ERROR",
        `That report returned ${result.rowCount.toLocaleString()} rows, above the ${MAX_EXPORT_ROWS.toLocaleString()} limit for a single export. Narrow it with a date range or a company and try again.`,
      );
    }

    // A large export is left for the worker: rendering it here would hold the
    // request open past the point where the browser gives up, and the user
    // would be left unable to tell a slow export from a broken one.
    if (result.rowCount > INLINE_ROW_LIMIT) {
      return ok({
        jobId,
        status: "queued",
        rowCount: result.rowCount,
        fileName: null,
        downloadUrl: null,
        message: `${result.rowCount.toLocaleString()} rows is too many to build while you wait. It is being prepared and you will be notified when it is ready.`,
      });
    }

    // ---- 4. Render, store, record ---------------------------------------
    const generatedAt = new Date();
    const rendered = await renderReport(format as ExportFormat, {
      report: {
        code: report.code,
        name: report.name,
        description: report.description,
        dataCategory: report.dataCategory,
      },
      columns: result.columns,
      rows: result.rows,
      parameters: params,
      generatedAt,
      generatedFor: user.email ?? user.id,
      companyName: company?.name ?? null,
    });

    const path = artefactPath(jobId, format as ExportFormat);
    await putArtefact(path, rendered.body, format as ExportFormat);

    const admin = getAdminSupabase();
    const { error: completeError } = await admin.rpc("complete_export_job", {
      p_job: jobId,
      p_storage_path: path,
      p_row_count: result.rowCount,
      p_byte_size: rendered.body.byteLength,
      p_ttl_seconds: ARTEFACT_TTL_SECONDS,
    });
    if (completeError) {
      throw new AppError(
        "INTERNAL_ERROR",
        "The export was produced but could not be recorded, so it has not been released.",
      );
    }

    // ---- 5. A link that lasts a minute ----------------------------------
    const downloadUrl = await signArtefact(path, rendered.fileName);

    log.info("export.produced", {
      report: report.code,
      format,
      rows: result.rowCount,
      bytes: rendered.body.byteLength,
    });

    return ok({
      jobId,
      status: "ready",
      rowCount: result.rowCount,
      fileName: rendered.fileName,
      downloadUrl,
      message: null,
    });
  } catch (error) {
    return toActionResult(error);
  }
}

async function failJob(jobId: string, reason: string): Promise<void> {
  try {
    const admin = getAdminSupabase();
    await admin.rpc("fail_export_job", { p_job: jobId, p_error: reason });
  } catch (error) {
    log.error("export.fail_job_failed", {
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

/**
 * A fresh link for an export the caller owns.
 *
 * Ownership is decided by the database, not by knowing the path: the job row is
 * read through the caller's client, and the policy on `report_export_jobs`
 * restricts that to their own. A path from somebody else's export returns
 * nothing to sign.
 */
const downloadSchema = z.object({ jobId: z.guid() });

export async function getExportDownloadAction(
  input: unknown,
): Promise<ActionResult<{ downloadUrl: string; fileName: string }>> {
  try {
    const { jobId } = parseOrThrow(downloadSchema, input);
    const supabase = await getServerSupabase();

    const { data: job, error } = await supabase
      .from("report_export_jobs")
      .select("id, report_code, format, status, storage_path, expires_at")
      .eq("id", jobId)
      .maybeSingle();
    if (error) throw new AppError("INTERNAL_ERROR", error.message);
    if (!job) throw new AppError("NOT_FOUND", "That export does not exist.");

    if (job.status !== "succeeded" || !job.storage_path) {
      throw new AppError(
        "CONFLICT",
        job.status === "failed"
          ? "That export failed and has no file."
          : "That export is not ready yet.",
      );
    }
    if (job.expires_at && new Date(job.expires_at) < new Date()) {
      throw new AppError(
        "NOT_FOUND",
        "That export has expired. Exports are deleted after a day; please run it again.",
      );
    }

    const fileName = `${job.report_code}.${job.format}`;
    const downloadUrl = await signArtefact(job.storage_path, fileName);

    await supabase.rpc("record_export_download", { p_job: jobId });

    return ok({ downloadUrl, fileName });
  } catch (error) {
    return toActionResult(error);
  }
}
