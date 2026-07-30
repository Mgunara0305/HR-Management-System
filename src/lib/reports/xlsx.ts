import "server-only";

import ExcelJS from "exceljs";

import type { ReportRenderInput } from "./types";

/**
 * XLSX rendering.
 *
 * The point of offering Excel alongside CSV is that a spreadsheet can carry
 * types. A CSV cannot: everything in it is text, and the receiving application
 * guesses. That guessing is where reports go wrong — an employee number
 * `0012345` loses its leading zeros, a national ID `63-1234567-A-12` becomes a
 * date, and a period `2026-07` becomes July 2026 in whatever the reader's
 * locale happens to be.
 *
 * So this writer declares the type of every cell rather than letting Excel
 * infer one.
 *
 * On formula injection: unlike CSV, a string written into a worksheet cell is
 * stored as a shared string with a cell type of `s`. Excel does not evaluate
 * it. A cell only holds a formula if it is written as one, which this module
 * never does. The apostrophe-prefixing that CSV needs is therefore not applied
 * here — adding it would corrupt legitimate values to defend against something
 * the format already prevents.
 */

/** ISO 8601 dates and timestamps, which is what PostgREST sends back. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

/**
 * Columns whose values must stay text even though they look numeric.
 *
 * Matched on the column name because the value alone cannot tell you: `0012345`
 * arrives from Postgres as the string "0012345", and the moment anything treats
 * it as a number the leading zeros are gone and the employee cannot be found in
 * the payroll system it was exported for.
 */
const TEXT_COLUMNS =
  /(^|_)(employee_number|national_id|passport|account_number|bank_account|phone|mobile|reference|code|number|id)$/i;

interface TypedCell {
  value: string | number | boolean | Date | null;
  numFmt?: string;
}

function typeCell(column: string, raw: unknown): TypedCell {
  if (raw === null || raw === undefined) return { value: null };

  if (typeof raw === "boolean") return { value: raw };

  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { value: String(raw) };
    // An identifier that happens to be numeric is still an identifier.
    if (TEXT_COLUMNS.test(column)) return { value: String(raw) };
    return {
      value: raw,
      numFmt: Number.isInteger(raw) ? "#,##0" : "#,##0.00",
    };
  }

  if (raw instanceof Date) {
    return { value: raw, numFmt: "yyyy-mm-dd hh:mm" };
  }

  if (typeof raw === "object") {
    return { value: JSON.stringify(raw) };
  }

  const s = String(raw);
  if (TEXT_COLUMNS.test(column)) return { value: s };

  if (ISO_DATE.test(s)) {
    // Parsed as UTC deliberately. `new Date("2026-07-29")` is already UTC, but
    // being explicit documents that a date column carries no time zone and must
    // not shift by a day for a reader east or west of the server.
    const [y, m, d] = s.split("-").map(Number);
    return { value: new Date(Date.UTC(y, m - 1, d)), numFmt: "yyyy-mm-dd" };
  }
  if (ISO_TIMESTAMP.test(s)) {
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      return { value: parsed, numFmt: "yyyy-mm-dd hh:mm" };
    }
  }

  return { value: s };
}

export async function renderXlsx(input: ReportRenderInput): Promise<Buffer> {
  const { report, columns, rows, parameters, generatedAt, generatedFor } =
    input;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "IHRMS";
  workbook.created = generatedAt;

  // ---------------------------------------------------------------------
  // Sheet 1: the data
  // ---------------------------------------------------------------------
  const sheet = workbook.addWorksheet(report.name.slice(0, 31) || "Report", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = columns.map((c) => ({
    header: c.replaceAll("_", " ").replace(/^./, (ch) => ch.toUpperCase()),
    key: c,
    width: Math.min(Math.max(c.length + 4, 12), 40),
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1D4ED8" },
  };
  headerRow.alignment = { vertical: "middle" };
  headerRow.height = 20;

  for (const row of rows) {
    const added = sheet.addRow(
      Object.fromEntries(
        columns.map((c) => [c, typeCell(c, row[c]).value]),
      ) as Record<string, ExcelJS.CellValue>,
    );
    for (const c of columns) {
      const fmt = typeCell(c, row[c]).numFmt;
      if (fmt) added.getCell(c).numFmt = fmt;
    }
  }

  if (rows.length > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };
  }

  // ---------------------------------------------------------------------
  // Sheet 2: what this report means
  // ---------------------------------------------------------------------
  //
  // The catalogue carries a definition for every report, and a spreadsheet
  // that travels by email loses that context immediately unless it is carried
  // inside the file. A figure without its definition is how two departments end
  // up arguing about whose headcount is right.
  const about = workbook.addWorksheet("About this report");
  about.columns = [
    { header: "Field", key: "field", width: 26 },
    { header: "Value", key: "value", width: 100 },
  ];
  about.getRow(1).font = { bold: true };

  const facts: [string, string][] = [
    ["Report", report.name],
    ["Code", report.code],
    ["Description", report.description ?? ""],
    ["Data category", report.dataCategory ?? ""],
    ["Rows", String(rows.length)],
    ["Generated at", generatedAt.toISOString()],
    ["Generated for", generatedFor],
    [
      "Parameters",
      Object.entries(parameters ?? {})
        .map(([k, v]) => `${k}=${String(v)}`)
        .join("; ") || "none",
    ],
    [
      "Scope",
      "Rows reflect what the named person was entitled to read at the time of generation. Another person running the same report may legitimately see a different set.",
    ],
  ];
  for (const [field, value] of facts) {
    about.addRow({ field, value });
  }
  about.getColumn("value").alignment = { wrapText: true, vertical: "top" };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
