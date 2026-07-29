"use server";

import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import { getAccessContext } from "@/lib/permissions";
import { AppError, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { parseOrThrow } from "@/lib/validation";
import {
  runReport,
  sanitiseParameters,
  toCsv,
  type ReportParameters,
} from "./queries";

/**
 * Report export (REP-002).
 *
 * The export is produced by re-running the report server-side under the
 * caller's own row level security — the browser never sends rows back to be
 * written out, so an export cannot contain anything the exporter could not
 * read at the moment they asked for it.
 *
 * The audit record is written by `record_report_export`, which refuses to
 * record an export of a report the caller could not have run. That keeps the
 * export log honest: it cannot be padded with exports that never happened.
 */

const exportSchema = z.object({
  code: z.string().min(1).max(64),
  format: z.enum(["csv"]),
  parameters: z.record(z.string(), z.string().max(64)).optional(),
});

export interface ExportedReport {
  fileName: string;
  csv: string;
  rowCount: number;
}

export async function exportReportAction(
  input: unknown,
): Promise<ActionResult<ExportedReport>> {
  try {
    const { code, format, parameters } = parseOrThrow(exportSchema, input);
    const params: ReportParameters = sanitiseParameters(parameters ?? {});

    const company = await getActiveCompany(await getAccessContext());
    if (company?.id && params.p_company === undefined) {
      params.p_company = company.id;
    }

    const { report, result } = await runReport(code, params);

    // Re-run rather than reuse the capped screen result: an export is the full
    // set, and capping it silently would be a lie about completeness.
    const csv = toCsv(result.columns, result.rows);

    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("record_report_export", {
      p_report_code: report.code,
      p_company: (params.p_company as string) ?? null,
      p_format: format,
      p_row_count: result.rowCount,
      p_parameters: params as never,
      p_delivery: "download",
    });
    if (error) {
      throw new AppError(
        "FORBIDDEN",
        "The export could not be recorded, so it was not produced.",
      );
    }

    const stamp = new Date().toISOString().slice(0, 10);
    return ok({
      fileName: `${report.code}-${stamp}.csv`,
      csv,
      rowCount: result.rowCount,
    });
  } catch (error) {
    return toActionResult(error);
  }
}

const saveViewSchema = z.object({
  reportId: z.guid(),
  name: z.string().min(1).max(120),
  parameters: z.record(z.string(), z.string().max(64)).default({}),
  isShared: z.boolean().default(false),
});

export async function saveReportViewAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = parseOrThrow(saveViewSchema, input);
    const supabase = await getServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new AppError("UNAUTHENTICATED", "Not signed in.");

    const company = await getActiveCompany(await getAccessContext());
    const { data, error } = await supabase
      .from("saved_report_views")
      .insert({
        report_id: parsed.reportId,
        owner_user_id: user.id,
        company_id: company?.id ?? null,
        name: parsed.name,
        parameters: sanitiseParameters(parsed.parameters) as never,
        is_shared: parsed.isShared,
      })
      .select("id")
      .single();
    if (error) throw new AppError("INTERNAL_ERROR", error.message);
    return ok({ id: data.id });
  } catch (error) {
    return toActionResult(error);
  }
}
