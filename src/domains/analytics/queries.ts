import "server-only";

import { getServerSupabase } from "@/lib/database/server";
import { AppError } from "@/lib/errors";
import type { ReportParameters } from "./report-params";

export {
  sanitiseParameters,
  toCsv,
  ALLOWED_PARAMETERS,
  type ReportParameters,
} from "./report-params";

/**
 * Governed reporting (Phase 8).
 *
 * A report is never assembled here. The catalogue names a database function,
 * this layer calls it by name, and the function is SECURITY INVOKER — so the
 * rows that come back are the rows the signed-in user was already entitled to.
 * Two people running the same report legitimately get different results.
 *
 * Nothing in this file interpolates a value into SQL, and nothing accepts SQL
 * from the caller. The only thing a request chooses is which catalogue entry
 * to run and which declared parameters to pass.
 */

export interface ReportDefinition {
  id: string;
  code: string;
  name: string;
  description: string;
  category: string;
  dataCategory: string;
  requiredPermission: string;
  sourceFunction: string;
  supportsCsv: boolean;
  supportsExcel: boolean;
}

export interface MetricDefinition {
  code: string;
  name: string;
  definition: string;
  method: string;
  unit: string;
  dataCategory: string;
  minimumPopulation: number | null;
  higherIsBetter: boolean | null;
  caveat: string | null;
}

export interface ReportResult {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
}

/** Above this the screen stops rendering and tells you to export instead. */
export const REPORT_ROW_CAP = 500;

export async function listReports(): Promise<ReportDefinition[]> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("report_definitions")
    .select(
      "id, code, name, description, category, data_category, required_permission, source_function, supports_csv, supports_excel",
    )
    .eq("is_archived", false)
    .order("category")
    .order("name");
  if (error) throw new AppError("INTERNAL_ERROR", error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    category: r.category,
    dataCategory: r.data_category,
    requiredPermission: r.required_permission,
    sourceFunction: r.source_function,
    supportsCsv: r.supports_csv,
    supportsExcel: r.supports_excel,
  }));
}

export async function getReport(code: string): Promise<ReportDefinition | null> {
  const reports = await listReports();
  return reports.find((r) => r.code === code) ?? null;
}

export async function listMetrics(): Promise<MetricDefinition[]> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("metric_definitions")
    .select(
      "code, name, definition, method, unit, data_category, minimum_population, higher_is_better, caveat",
    )
    .eq("is_archived", false)
    .order("name");
  if (error) throw new AppError("INTERNAL_ERROR", error.message);
  return (data ?? []).map((m) => ({
    code: m.code,
    name: m.name,
    definition: m.definition,
    method: m.method,
    unit: m.unit,
    dataCategory: m.data_category,
    minimumPopulation: m.minimum_population,
    higherIsBetter: m.higher_is_better,
    caveat: m.caveat,
  }));
}

/**
 * Runs a catalogue report. The function name comes from the catalogue row, not
 * from the request, so an unknown or crafted name cannot be executed — an
 * unrecognised code simply has no catalogue entry.
 */
export async function runReport(
  code: string,
  parameters: ReportParameters = {},
  options: { limit?: number | null } = {},
): Promise<{ report: ReportDefinition; result: ReportResult }> {
  const report = await getReport(code);
  if (!report) {
    throw new AppError("NOT_FOUND", "That report does not exist.");
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc(
    report.sourceFunction as never,
    parameters as never,
  );
  if (error) throw new AppError("INTERNAL_ERROR", error.message);

  const rows = (data ?? []) as Record<string, unknown>[];
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  // `null` means every row, which is what an export needs. The screen passes
  // the cap. Previously the cap was applied unconditionally here while the
  // export recorded the *full* count in the audit log — so a 5,000-row export
  // wrote 500 rows and logged 5,000, and the file silently disagreed with the
  // record of it.
  const limit = options.limit === undefined ? REPORT_ROW_CAP : options.limit;

  return {
    report,
    result: {
      columns,
      rows: limit === null ? rows : rows.slice(0, limit),
      rowCount: rows.length,
      truncated: limit !== null && rows.length > limit,
    },
  };
}

export interface SearchHit {
  entityType: string;
  entityId: string;
  title: string;
  subtitle: string;
  context: string;
  href: string;
}

/**
 * Global search. Runs through the same policies as every other read, so a
 * record the searcher cannot open does not appear and is not counted — a
 * result tally on its own would already disclose that a record exists.
 */
export async function globalSearch(
  query: string,
  limit = 20,
): Promise<SearchHit[]> {
  const term = query.trim();
  if (term.length < 2) return [];

  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("global_search", {
    p_query: term,
    p_limit: limit,
  });
  if (error) throw new AppError("INTERNAL_ERROR", error.message);

  return (data ?? []).map((r) => ({
    entityType: r.entity_type,
    entityId: r.entity_id,
    title: r.title,
    subtitle: r.subtitle,
    context: r.context,
    href: r.href,
  }));
}
