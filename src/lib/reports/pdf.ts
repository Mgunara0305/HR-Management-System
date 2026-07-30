import "server-only";

import PDFDocument from "pdfkit";

import type { ReportRenderInput } from "./types";

/**
 * PDF rendering.
 *
 * A PDF is the format people print, sign and file, so it is the one that has
 * to say what it is on every page. A loose sheet from the middle of a payroll
 * register with no header is indistinguishable from any other list of names and
 * numbers — which is exactly the sheet that gets left on a printer.
 *
 * Every page therefore carries the report name, the company, the page number
 * with a total, when it was generated, and who for. The last of those is not
 * decoration: the rows are scoped to that person's permissions, and a document
 * passed on without that attribution reads as an organisation-wide statement
 * when it is nothing of the sort.
 *
 * Rendered with the built-in Helvetica metrics rather than an embedded font.
 * That keeps the file small and needs no font assets on the server, at the cost
 * of characters outside WinAnsi. Names in this deployment are Latin-script; if
 * that stops being true this is the place that has to change, and it should
 * change deliberately rather than by silently dropping glyphs.
 */

const BRAND = "#1D4ED8";
const INK = "#111827";
const MUTED = "#6B7280";
const RULE = "#E5E7EB";
const BAND = "#F9FAFB";

const PAGE_MARGIN = 32;
const HEADER_HEIGHT = 54;
const FOOTER_HEIGHT = 28;
const ROW_PADDING = 5;
const FONT_SIZE = 7.5;
const HEADER_FONT_SIZE = 7.5;

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 16).replace("T", " ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * Column widths proportional to the widest content in each column, sampled
 * rather than measured across every row — a hundred thousand measurements to
 * decide a column width is not a good trade.
 */
function columnWidths(
  doc: PDFKit.PDFDocument,
  columns: string[],
  rows: Record<string, unknown>[],
  available: number,
): number[] {
  const sample = rows.slice(0, 200);
  doc.fontSize(FONT_SIZE);

  const natural = columns.map((c) => {
    doc.font("Helvetica-Bold");
    let widest = doc.widthOfString(c.replaceAll("_", " "));
    doc.font("Helvetica");
    for (const row of sample) {
      const w = doc.widthOfString(text(row[c]).slice(0, 60));
      if (w > widest) widest = w;
    }
    return Math.max(widest + ROW_PADDING * 2, 34);
  });

  const total = natural.reduce((a, b) => a + b, 0);
  if (total <= available) {
    // Distribute the slack so the table fills the page rather than hugging the
    // left margin, which reads as a rendering fault.
    const slack = (available - total) / columns.length;
    return natural.map((w) => w + slack);
  }

  // Too wide: scale down, but keep a floor so a narrow column stays readable
  // instead of collapsing to a sliver of ellipses.
  const floor = 34;
  const scalable = natural.map((w) => Math.max(w, floor));
  const scale = available / scalable.reduce((a, b) => a + b, 0);
  return scalable.map((w) => Math.max(w * scale, floor * scale));
}

/** Cut a string to fit a width, with an ellipsis when it had to be cut. */
function fit(doc: PDFKit.PDFDocument, value: string, width: number): string {
  const usable = width - ROW_PADDING * 2;
  if (doc.widthOfString(value) <= usable) return value;
  let lo = 0;
  let hi = value.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (doc.widthOfString(value.slice(0, mid) + "…") <= usable) lo = mid;
    else hi = mid - 1;
  }
  return value.slice(0, lo) + "…";
}

export async function renderPdf(input: ReportRenderInput): Promise<Buffer> {
  const {
    report,
    columns,
    rows,
    parameters,
    generatedAt,
    generatedFor,
    companyName,
  } = input;

  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: PAGE_MARGIN,
    // Footers need a page total, which is only known once the last row is laid
    // out, so pages are buffered and the footers written in a second pass.
    bufferPages: true,
    info: {
      Title: `${report.name} — ${generatedAt.toISOString().slice(0, 10)}`,
      Author: "IHRMS",
      Subject: report.description ?? report.name,
      Creator: "IHRMS",
      CreationDate: generatedAt,
    },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const pageWidth = doc.page.width - PAGE_MARGIN * 2;
  const bottomLimit = doc.page.height - PAGE_MARGIN - FOOTER_HEIGHT;
  const widths = columnWidths(doc, columns, rows, pageWidth);

  const drawHeaderBand = () => {
    doc
      .rect(PAGE_MARGIN, PAGE_MARGIN, pageWidth, HEADER_HEIGHT)
      .fill(BRAND);

    doc
      .fillColor("#FFFFFF")
      .font("Helvetica-Bold")
      .fontSize(13)
      .text(report.name, PAGE_MARGIN + 12, PAGE_MARGIN + 10, {
        width: pageWidth - 24,
        lineBreak: false,
      });

    const subtitle = [
      companyName,
      report.description,
      Object.entries(parameters ?? {})
        .map(([k, v]) => `${k.replace(/^p_/, "")}: ${text(v)}`)
        .join("  ·  "),
    ]
      .filter(Boolean)
      .join("  ·  ");

    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor("#DBEAFE")
      .text(subtitle, PAGE_MARGIN + 12, PAGE_MARGIN + 30, {
        width: pageWidth - 24,
        lineBreak: false,
      });
  };

  const drawColumnHeadings = (y: number): number => {
    doc.rect(PAGE_MARGIN, y, pageWidth, 16).fill(BAND);
    doc.font("Helvetica-Bold").fontSize(HEADER_FONT_SIZE).fillColor(INK);
    let x = PAGE_MARGIN;
    columns.forEach((c, i) => {
      doc.text(
        fit(doc, c.replaceAll("_", " "), widths[i]),
        x + ROW_PADDING,
        y + 4.5,
        { width: widths[i] - ROW_PADDING * 2, lineBreak: false },
      );
      x += widths[i];
    });
    doc
      .moveTo(PAGE_MARGIN, y + 16)
      .lineTo(PAGE_MARGIN + pageWidth, y + 16)
      .lineWidth(0.6)
      .strokeColor(BRAND)
      .stroke();
    return y + 16;
  };

  drawHeaderBand();
  let y = drawColumnHeadings(PAGE_MARGIN + HEADER_HEIGHT + 8);

  if (rows.length === 0) {
    doc
      .font("Helvetica-Oblique")
      .fontSize(9)
      .fillColor(MUTED)
      .text(
        "This report returned no rows for the parameters given. That is a result, not a failure — it may mean there is nothing to report, or that the scope excluded everything.",
        PAGE_MARGIN,
        y + 14,
        { width: pageWidth },
      );
  }

  const rowHeight = FONT_SIZE + ROW_PADDING * 2;
  let striped = false;

  for (const row of rows) {
    if (y + rowHeight > bottomLimit) {
      doc.addPage();
      drawHeaderBand();
      y = drawColumnHeadings(PAGE_MARGIN + HEADER_HEIGHT + 8);
      striped = false;
    }

    if (striped) {
      doc.rect(PAGE_MARGIN, y, pageWidth, rowHeight).fill(BAND);
    }
    striped = !striped;

    doc.font("Helvetica").fontSize(FONT_SIZE).fillColor(INK);
    let x = PAGE_MARGIN;
    columns.forEach((c, i) => {
      const raw = row[c];
      const value = text(raw);
      const numeric = typeof raw === "number";
      doc.text(fit(doc, value, widths[i]), x + ROW_PADDING, y + ROW_PADDING, {
        width: widths[i] - ROW_PADDING * 2,
        align: numeric ? "right" : "left",
        lineBreak: false,
      });
      x += widths[i];
    });

    y += rowHeight;
    doc
      .moveTo(PAGE_MARGIN, y)
      .lineTo(PAGE_MARGIN + pageWidth, y)
      .lineWidth(0.25)
      .strokeColor(RULE)
      .stroke();
  }

  // -----------------------------------------------------------------------
  // Second pass: footers, now that the page count is known.
  // -----------------------------------------------------------------------
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const footerY = doc.page.height - PAGE_MARGIN - FOOTER_HEIGHT + 8;

    doc
      .moveTo(PAGE_MARGIN, footerY - 6)
      .lineTo(doc.page.width - PAGE_MARGIN, footerY - 6)
      .lineWidth(0.5)
      .strokeColor(RULE)
      .stroke();

    doc.font("Helvetica").fontSize(6.5).fillColor(MUTED);
    doc.text(
      `${report.name} · ${rows.length} row${rows.length === 1 ? "" : "s"} · generated ${generatedAt
        .toISOString()
        .slice(0, 16)
        .replace("T", " ")} UTC for ${generatedFor}`,
      PAGE_MARGIN,
      footerY,
      { width: pageWidth * 0.75, lineBreak: false },
    );
    doc.text(
      `Page ${i - range.start + 1} of ${range.count}`,
      PAGE_MARGIN + pageWidth * 0.75,
      footerY,
      { width: pageWidth * 0.25, align: "right", lineBreak: false },
    );
    doc.text(
      "Scoped to the named recipient's permissions. Confidential.",
      PAGE_MARGIN,
      footerY + 8,
      { width: pageWidth, lineBreak: false },
    );
  }

  doc.end();
  return done;
}
