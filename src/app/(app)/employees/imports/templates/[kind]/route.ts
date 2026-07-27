import { IMPORT_TEMPLATES, isImportKind } from "@/domains/imports/templates";

/** Quote a CSV value only when it needs quoting. */
function csvValue(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/**
 * GET /employees/imports/templates/[kind]
 * Downloads the CSV template for an import kind: the header row plus one
 * fictional example row. Unknown kinds (including the enum-only kinds
 * `history` and `document_register`) return 404.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ kind: string }> },
) {
  const { kind } = await params;
  if (!isImportKind(kind)) {
    return new Response("Unknown import template", { status: 404 });
  }

  const template = IMPORT_TEMPLATES[kind];
  const header = template.fields.map((field) => csvValue(field.key)).join(",");
  const example = template.example.map(csvValue).join(",");
  const csv = `${header}\r\n${example}\r\n`;

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-import-template.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
