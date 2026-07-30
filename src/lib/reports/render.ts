import "server-only";

import { toCsv } from "./csv";
import { renderPdf } from "./pdf";
import { renderXlsx } from "./xlsx";
import {
  FORMAT_EXTENSION,
  FORMAT_MIME,
  type ExportFormat,
  type ReportRenderInput,
} from "./types";

export { FORMAT_EXTENSION, FORMAT_MIME };

export interface RenderedReport {
  body: Buffer;
  mime: string;
  fileName: string;
}

/** Safe for a Content-Disposition header and for every filesystem we target. */
function fileName(
  code: string,
  format: ExportFormat,
  generatedAt: Date,
): string {
  const stamp = generatedAt.toISOString().slice(0, 19).replaceAll(":", "");
  const base = code.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 80) || "report";
  return `${base}-${stamp}.${FORMAT_EXTENSION[format]}`;
}

export async function renderReport(
  format: ExportFormat,
  input: ReportRenderInput,
): Promise<RenderedReport> {
  const name = fileName(input.report.code, format, input.generatedAt);

  switch (format) {
    case "csv":
      return {
        body: Buffer.from(toCsv(input.columns, input.rows), "utf8"),
        mime: FORMAT_MIME.csv,
        fileName: name,
      };
    case "xlsx":
      return {
        body: await renderXlsx(input),
        mime: FORMAT_MIME.xlsx,
        fileName: name,
      };
    case "pdf":
      return {
        body: await renderPdf(input),
        mime: FORMAT_MIME.pdf,
        fileName: name,
      };
  }
}
