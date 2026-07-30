/**
 * Shared shapes for report rendering. No imports, no server boundary — the
 * renderers and the tests both need these, and a test should not have to pull
 * in the database layer to assert how a cell is typed.
 */

export const EXPORT_FORMATS = ["csv", "xlsx", "pdf"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const FORMAT_MIME: Record<ExportFormat, string> = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

export const FORMAT_EXTENSION: Record<ExportFormat, string> = {
  csv: "csv",
  xlsx: "xlsx",
  pdf: "pdf",
};

export interface RenderableReport {
  code: string;
  name: string;
  description?: string | null;
  dataCategory?: string | null;
}

export interface ReportRenderInput {
  report: RenderableReport;
  columns: string[];
  rows: Record<string, unknown>[];
  parameters?: Record<string, unknown> | null;
  generatedAt: Date;
  /**
   * Who the export was produced for. Printed on the PDF and written into the
   * XLSX metadata sheet, because a report carries a scope: the rows are the
   * ones *that person* could read. A file passed on without that attribution
   * looks like an organisation-wide truth when it is not.
   */
  generatedFor: string;
  /** Optional company name for the page header. */
  companyName?: string | null;
}

/**
 * Rows beyond this are rendered as a background job rather than inline.
 *
 * Chosen because it is roughly where PDF pagination and XLSX assembly stop
 * being instant on the smallest instance we intend to run, not because it is a
 * round number. Below it, a synchronous response is a better experience than a
 * notification.
 */
export const INLINE_ROW_LIMIT = 2_000;

/**
 * Hard ceiling on a single export. Past this the answer is a filtered report,
 * not a bigger file: a spreadsheet nobody can open is not a deliverable, and
 * assembling it costs memory the whole instance shares.
 */
export const MAX_EXPORT_ROWS = 250_000;
