import "server-only";

import { getServerSupabase } from "@/lib/database/server";

/**
 * Data for the dashboard charts. Real queries, under the caller's own row
 * level security — nothing here uses the service role, so a chart shows
 * exactly what its viewer is allowed to read and nothing more.
 *
 * Each function returns `null` on failure rather than throwing. A chart that
 * cannot load should be an empty panel inside an otherwise working dashboard,
 * not a page-level error, and these run inside their own Suspense boundaries
 * for the same reason.
 */

export type DeptHeadcount = { department: string; women: number; men: number };

/**
 * Headcount by department, split by gender.
 *
 * `report_headcount` returns one row per department *and employment type*, so
 * the types are summed back together here — the chart's question is "how big
 * is each department", not "how is each department contracted".
 *
 * Capped at the six validated hues' worth of categories; a long tail is folded
 * into "Other" rather than cycling colours or producing an unreadable axis.
 */
export async function fetchHeadcountByDepartment(
  companyId: string | null,
): Promise<DeptHeadcount[] | null> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("report_headcount", {
    p_company: companyId ?? undefined,
  });
  if (error || !data) return null;

  const byDept = new Map<string, DeptHeadcount>();
  for (const row of data) {
    const name = row.department ?? "Unassigned";
    const entry = byDept.get(name) ?? { department: name, women: 0, men: 0 };
    entry.women += Number(row.women ?? 0);
    entry.men += Number(row.men ?? 0);
    byDept.set(name, entry);
  }

  const all = [...byDept.values()].sort(
    (a, b) => b.women + b.men - (a.women + a.men),
  );
  if (all.length <= 8) return all;

  const head = all.slice(0, 7);
  const tail = all.slice(7);
  head.push({
    department: "Other",
    women: tail.reduce((n, d) => n + d.women, 0),
    men: tail.reduce((n, d) => n + d.men, 0),
  });
  return head;
}

export type MonthlyFlow = { month: string; hires: number; exits: number };

/**
 * Hires against exits, by month, over the last twelve.
 *
 * Teal for hires and rose for exits, never green and rose: that pair measured
 * ΔE 2.7 under deuteranopia, which is indistinguishable. See `palette.ts`.
 *
 * Two queries rather than one, because the dates live on different tables:
 * joining is `employees.original_hire_date`, leaving is
 * `offboarding_cases.termination_date`. They run in parallel, so it is still
 * one round trip's worth of waiting.
 *
 * Counted in memory rather than grouped in SQL. At this cardinality — one
 * company's joiners and leavers over a year — the grouping is not worth a view
 * that does not exist yet.
 */
export async function fetchHiresVsExits(
  companyId: string | null,
): Promise<MonthlyFlow[] | null> {
  const supabase = await getServerSupabase();

  const from = new Date();
  from.setUTCMonth(from.getUTCMonth() - 11, 1);
  const since = from.toISOString().slice(0, 10);

  let hiresQuery = supabase
    .from("employees")
    .select("original_hire_date")
    .gte("original_hire_date", since);
  if (companyId) hiresQuery = hiresQuery.eq("company_id", companyId);

  let exitsQuery = supabase
    .from("offboarding_cases")
    .select("termination_date")
    .gte("termination_date", since);
  if (companyId) exitsQuery = exitsQuery.eq("company_id", companyId);

  const [hiresRes, exitsRes] = await Promise.all([hiresQuery, exitsQuery]);
  if (hiresRes.error && exitsRes.error) return null;

  // Every month in range, so a quiet month is a gap in the line rather than
  // being silently skipped.
  const months: MonthlyFlow[] = [];
  const index = new Map<string, MonthlyFlow>();
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1));
    const key = d.toISOString().slice(0, 7);
    const entry = {
      month: d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }),
      hires: 0,
      exits: 0,
    };
    months.push(entry);
    index.set(key, entry);
  }

  for (const row of hiresRes.data ?? []) {
    const key = row.original_hire_date?.slice(0, 7);
    if (key && index.has(key)) index.get(key)!.hires += 1;
  }
  for (const row of exitsRes.data ?? []) {
    const key = row.termination_date?.slice(0, 7);
    if (key && index.has(key)) index.get(key)!.exits += 1;
  }

  return months;
}
