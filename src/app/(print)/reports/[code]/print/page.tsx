import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getAccessContext, requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import {
  getReport,
  runReport,
  sanitiseParameters,
} from "@/domains/analytics/queries";

import { PrintTrigger } from "./print-trigger";

type Params = { code: string };
type Search = Record<string, string | string[] | undefined>;

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { code } = await params;
  const report = await getReport(code);
  return { title: `${report?.name ?? "Report"} — print` };
}

/**
 * The printable view.
 *
 * Deliberately not the report page with a print stylesheet bolted on. A
 * printed report leaves the building: it gets carried into a meeting, left on
 * a desk, filed. So it carries the things a screen does not need and paper
 * does — who it was produced for, when, on what parameters, and that the rows
 * are scoped to that person rather than being the organisation's position.
 *
 * It is rendered outside the application shell for the same reason. Navigation
 * chrome on a printed page is wasted ink and, worse, implies the reader could
 * click it.
 *
 * The row cap does not apply here. Somebody printing a report wants the report,
 * not the first five hundred rows of it; a truncated print with no indication
 * that it was truncated is how a partial list ends up being treated as
 * complete.
 */
export default async function PrintableReportPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Search>;
}) {
  await requirePermission(PERMISSIONS.REPORTS_READ);

  const { code } = await params;
  const search = await searchParams;
  const report = await getReport(code);
  if (!report) notFound();

  const first = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;

  const company = await getActiveCompany(await getAccessContext());
  const parameters = sanitiseParameters({
    p_as_of: first(search.p_as_of),
    p_from: first(search.p_from),
    p_to: first(search.p_to),
    p_within_days: first(search.p_within_days),
    p_company: first(search.p_company),
  });
  if (company?.id && parameters.p_company === undefined) {
    parameters.p_company = company.id;
  }

  const { result } = await runReport(code, parameters, { limit: null });

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase
        .from("profiles")
        .select("full_name, email")
        .eq("id", user.id)
        .maybeSingle()
    : { data: null };

  const generatedFor = profile?.full_name ?? profile?.email ?? "—";
  const generatedAt = new Date();

  const shownParameters = Object.entries(parameters).filter(
    ([key]) => key !== "p_company",
  );

  return (
    <div className="print-report mx-auto max-w-[1100px] bg-white p-8 text-black">
      <PrintTrigger />

      <header className="border-b-2 border-black pb-4">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-2xl font-bold">{report.name}</h1>
          {company?.name ? (
            <p className="text-sm font-medium">{company.name}</p>
          ) : null}
        </div>
        {report.description ? (
          <p className="mt-1 text-sm">{report.description}</p>
        ) : null}

        <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-xs sm:grid-cols-4">
          <div>
            <dt className="font-semibold">Generated</dt>
            <dd>{generatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC</dd>
          </div>
          <div>
            <dt className="font-semibold">For</dt>
            <dd>{generatedFor}</dd>
          </div>
          <div>
            <dt className="font-semibold">Rows</dt>
            <dd>{result.rowCount.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="font-semibold">Parameters</dt>
            <dd>
              {shownParameters.length === 0
                ? "none"
                : shownParameters
                    .map(([k, v]) => `${k.replace(/^p_/, "")}: ${String(v)}`)
                    .join(", ")}
            </dd>
          </div>
        </dl>
      </header>

      {result.rows.length === 0 ? (
        <p className="py-12 text-center text-sm italic">
          This report returned no rows for the parameters above. That is a
          result rather than a failure — it may mean there is nothing to report,
          or that the scope excluded everything.
        </p>
      ) : (
        <table className="mt-4 w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-black">
              {result.columns.map((c) => (
                <th
                  key={c}
                  scope="col"
                  className="px-2 py-1.5 text-left font-semibold capitalize"
                >
                  {c.replaceAll("_", " ")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, i) => (
              <tr
                key={i}
                className="break-inside-avoid border-b border-neutral-300"
              >
                {result.columns.map((c) => (
                  <td
                    key={c}
                    className={`px-2 py-1 ${
                      typeof row[c] === "number" ? "text-right tabular-nums" : ""
                    }`}
                  >
                    {row[c] === null || row[c] === undefined
                      ? ""
                      : String(row[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <footer className="mt-6 border-t border-black pt-2 text-[10px] leading-relaxed">
        <p>
          <strong>Scope.</strong> These rows are the rows {generatedFor} was
          entitled to read at the time of generation. Another person running the
          same report may legitimately see a different set, so this page is not
          a statement of the organisation&apos;s position.
        </p>
        <p className="mt-1">Confidential. Handle in line with the data protection policy.</p>
      </footer>
    </div>
  );
}
