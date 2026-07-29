/**
 * Performance audit (Phase 9).
 *
 * Two questions, both about indexes rather than about raw speed. Raw speed on
 * a 52-employee development database tells you almost nothing; what predicts
 * behaviour at real size is whether the planner has an index to reach for.
 *
 *   1. Unindexed foreign keys. Every join and every cascading delete walks
 *      these. An unindexed FK on a table that grows — payslip lines, leave
 *      days, audit rows — turns a routine query into a sequential scan.
 *
 *   2. Unindexed row level security predicates. This one is specific to a
 *      system built this way: a policy runs on *every* row considered, so a
 *      predicate over an unindexed column is paid on every query against that
 *      table by every user, forever. It is the most expensive kind of missing
 *      index here and the least obvious, because the cost never appears in
 *      any query anybody wrote.
 *
 * Reports what it finds; it does not create indexes, because which ones are
 * worth their write cost is a judgement about real usage.
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const dbUrl = env
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_DATABASE_URL="))
  ?.slice("SUPABASE_DATABASE_URL=".length)
  .trim();

const client = new pg.Client({
  connectionString: dbUrl,
  ssl: { rejectUnauthorized: false },
});
await client.connect();

// ---------------------------------------------------------------------------
// 1. Foreign keys with no supporting index
// ---------------------------------------------------------------------------
const { rows: fks } = await client.query(`
  select
    c.conrelid::regclass::text as tbl,
    (select string_agg(a.attname, ', ' order by k.ord)
     from unnest(c.conkey) with ordinality k(attnum, ord)
     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as cols,
    c.conname
  from pg_constraint c
  join pg_class rel on rel.oid = c.conrelid
  join pg_namespace n on n.oid = rel.relnamespace
  where c.contype = 'f' and n.nspname = 'public'
    and not exists (
      select 1 from pg_index i
      where i.indrelid = c.conrelid
        and (i.indkey::smallint[])[0:array_length(c.conkey,1)-1] = c.conkey
    )
  order by 1, 2
`);

console.log(`# Foreign keys with no supporting index: ${fks.length}`);
for (const r of fks.slice(0, 40)) {
  console.log(`  ${r.tbl} (${r.cols})`);
}
if (fks.length > 40) console.log(`  … and ${fks.length - 40} more`);

// ---------------------------------------------------------------------------
// 2. Columns used by RLS policies with no index
// ---------------------------------------------------------------------------
const { rows: policies } = await client.query(`
  select c.relname as tbl,
         p.polname,
         pg_get_expr(p.polqual, p.polrelid) as qual
  from pg_policy p
  join pg_class c on c.oid = p.polrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and p.polqual is not null
`);

// The scoping columns that actually appear in these policies. A policy that
// only calls a helper function has no column of its own to index.
const SCOPE_COLUMNS = ["company_id", "employee_id", "user_id", "owner_user_id"];
const missing = new Map();

for (const { tbl, qual } of policies) {
  for (const col of SCOPE_COLUMNS) {
    if (!new RegExp(`\\b${col}\\b`).test(qual)) continue;
    const key = `${tbl}.${col}`;
    if (missing.has(key)) continue;
    missing.set(key, { tbl, col });
  }
}

const unindexedPolicyCols = [];
for (const { tbl, col } of missing.values()) {
  // The policy text is matched by name, so a policy that reaches a parent
  // table inside a subquery ("... from report_schedules s where s.company_id")
  // looks like a reference to a column this table may not even have. Confirm
  // the column exists here before calling it an unindexed predicate.
  const { rows: exists } = await client.query(
    `select 1 from information_schema.columns
     where table_schema='public' and table_name=$1 and column_name=$2`,
    [tbl, col],
  );
  if (exists.length === 0) continue;

  const { rows } = await client.query(
    `select 1
     from pg_index i
     join pg_class c on c.oid = i.indrelid
     join pg_namespace n on n.oid = c.relnamespace
     join pg_attribute a on a.attrelid = c.oid and a.attnum = (i.indkey::smallint[])[0]
     where n.nspname='public' and c.relname = $1 and a.attname = $2
     limit 1`,
    [tbl, col],
  );
  if (rows.length === 0) unindexedPolicyCols.push(`${tbl}.${col}`);
}

console.log(
  `\n# Row level security predicates with no leading index: ${unindexedPolicyCols.length}`,
);
for (const c of unindexedPolicyCols.slice(0, 40)) console.log(`  ${c}`);
if (unindexedPolicyCols.length > 40)
  console.log(`  … and ${unindexedPolicyCols.length - 40} more`);

// ---------------------------------------------------------------------------
// 3. Timings for the queries a real session actually runs
// ---------------------------------------------------------------------------
const ADMIN = "11111111-1111-1111-1111-111111111102";
const timed = [
  ["report_headcount", `select * from public.report_headcount(null, current_date)`],
  ["report_leave_balances", `select * from public.report_leave_balances(null)`],
  ["report_asset_register", `select * from public.report_asset_register(null)`],
  ["report_training_expiry", `select * from public.report_training_expiry(null, 90)`],
  ["global_search broad", `select * from public.global_search('a', 50)`],
  ["global_search name", `select * from public.global_search('Chikafu', 20)`],
  ["ai_headcount", `select * from public.ai_headcount(null, current_date)`],
  ["ai_my_summary", `select * from public.ai_my_summary()`],
  ["outstanding_assets", `select * from public.outstanding_assets(null)`],
];

console.log("\n# Timings as a signed-in group HR administrator");
await client.query("begin");
await client.query("set local role authenticated");
await client.query(
  `select set_config('request.jwt.claims', $1, true)`,
  [JSON.stringify({ sub: ADMIN, role: "authenticated" })],
);

for (const [label, sql] of timed) {
  try {
    // Warm once so the first run's planning cost is not reported as the cost.
    await client.query(sql);
    const started = process.hrtime.bigint();
    const { rowCount } = await client.query(sql);
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const flag = ms > 500 ? "  <-- slow" : "";
    console.log(`  ${label.padEnd(24)} ${ms.toFixed(1).padStart(7)} ms  ${String(rowCount).padStart(4)} rows${flag}`);
  } catch (err) {
    console.log(`  ${label.padEnd(24)} failed: ${err.message}`);
  }
}
await client.query("rollback");

// ---------------------------------------------------------------------------
// 4. Table sizes, so the findings above can be read in proportion
// ---------------------------------------------------------------------------
const { rows: sizes } = await client.query(`
  select c.relname as tbl, c.reltuples::bigint as est_rows,
         pg_size_pretty(pg_total_relation_size(c.oid)) as size
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname='public' and c.relkind='r'
  order by pg_total_relation_size(c.oid) desc
  limit 8
`);
console.log("\n# Largest tables");
for (const r of sizes) {
  console.log(`  ${r.tbl.padEnd(32)} ${String(r.est_rows).padStart(8)} rows  ${r.size}`);
}

await client.end();

console.log(
  `\n# ${fks.length} unindexed foreign keys, ${unindexedPolicyCols.length} unindexed policy predicates`,
);
