/**
 * Writes migration 109 from the analysis output.
 *
 * The table list is generated rather than typed. The first attempt at this
 * migration was hand-written from the analysis and 64 of its 178 entries were
 * wrong — names that looked plausible and did not exist. A list of 175 table
 * names is not something to transcribe.
 */
import { readFileSync, writeFileSync } from "node:fs";

const src = process.argv[2];
if (!src) {
  console.error("usage: node scripts/gen-migration-109.mjs <analysis.json>");
  process.exit(1);
}
const { safe, unsafe } = JSON.parse(readFileSync(src, "utf8"));

// Deduped on table AND policy, not table alone. A table may carry more than
// one `for all` policy, and keying on the table dropped the second — which left
// it on the read path and tripped the guard at the bottom of the migration with
// a count one higher than expected.
const byPolicy = new Map();
for (const s of safe) byPolicy.set(`${s.table}|${s.policy}`, s);

const entries = [...byPolicy.values()].sort(
  (a, b) => a.table.localeCompare(b.table) || a.policy.localeCompare(b.policy),
);
const rows = entries
  .map((e) => `      ('${e.table}','${e.policy}')`)
  .join(",\n");
const byTable = { size: entries.length };

const keepList = unsafe
  .sort((a, b) => a.table.localeCompare(b.table))
  .map((u) => `--   ${u.table.padEnd(28)} admits ${u.extraRows} row(s) the read policy does not`)
  .join("\n");

const sql = `-- =============================================================================
-- Release candidate / Migration 109: write policies off the read path
-- =============================================================================
--
-- A permissive \`for all\` policy is evaluated on SELECT as well, OR'd with the
-- table's \`for select\` policies. In this schema the write predicate is almost
-- always a per-row SECURITY DEFINER call, so that cost landed on every read of
-- ${byTable.size + unsafe.length} tables — and because permissive policies short-circuit, a fast
-- select policy sitting behind one could never run at all. Migration 108 found
-- exactly that on \`employee_assignments\`, where the hashed policy showed
-- \`never executed\` in the query plan.
--
-- Narrowing a write policy to insert/update/delete is only safe where the write
-- predicate is a **subset** of the read predicate. Where it is not, somebody can
-- write a row they cannot otherwise read, and taking the write policy off the
-- read path removes their access.
--
-- That was measured, not assumed. \`scripts/analyse-write-policies.mjs\` counts,
-- for every table and every seeded user, the rows the write predicate admits
-- that the union of the read policies does not. **${byTable.size}** tables returned zero
-- everywhere.
--
-- The union matters. An earlier version compared against each SELECT policy
-- separately, which put \`applications\` in the safe list and the unsafe list at
-- the same time and wrongly condemned \`user_roles\` and \`user_company_scopes\`.
-- Permissive policies are OR'd; the read predicate is all of them together.
--
-- ${unsafe.length} tables genuinely widen access and are deliberately untouched:
--
${keepList}
--
-- Those keep their \`for all\` policy and their per-row cost. Each needs its read
-- policy widened to match first, which is a decision about who should see what
-- rather than a performance change, and belongs with whoever owns the module.
--
-- The list below is generated from the analysis by
-- \`scripts/gen-migration-109.mjs\`, not transcribed. The first attempt was
-- hand-written and 64 of its entries named policies that do not exist. The
-- predicate is read from the catalogue rather than restated, so the rewrite
-- cannot drift from what is deployed.

do $$
declare
  t record;
  v_qual  text;
  v_check text;
  v_done  integer := 0;
  v_skip  integer := 0;
begin
  for t in
    select * from (values
${rows}
    ) as v(tablename, policyname)
  loop
    select pg_get_expr(p.polqual, p.polrelid),
           pg_get_expr(p.polwithcheck, p.polrelid)
      into v_qual, v_check
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = t.tablename
      and p.polname = t.policyname and p.polcmd = '*';

    -- Already narrowed by an earlier run. Skipped so re-applying is a no-op.
    if v_qual is null and v_check is null then
      v_skip := v_skip + 1;
      continue;
    end if;

    -- A \`for all\` policy with no separate check uses its USING expression as
    -- the check for inserts and updates. Reproduced explicitly rather than
    -- quietly dropped.
    v_check := coalesce(v_check, v_qual);

    execute format('drop policy %I on public.%I', t.policyname, t.tablename);

    execute format(
      'create policy %I on public.%I for insert to authenticated with check (%s)',
      t.policyname, t.tablename, v_check);
    execute format(
      'create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
      t.policyname || '_upd', t.tablename, v_qual, v_check);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (%s)',
      t.policyname || '_del', t.tablename, v_qual);

    v_done := v_done + 1;
  end loop;

  raise notice 'Narrowed % write policies, skipped % already done', v_done, v_skip;

  if v_done + v_skip <> ${byTable.size} then
    raise exception
      'Expected ${byTable.size} tables, handled % — the list does not match the database',
      v_done + v_skip;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Self-check: nobody lost a row
-- ---------------------------------------------------------------------------
--
-- Every narrowed table is re-tested the way the analysis tested it: for each
-- seeded user, the rows the write predicate admits that the union of the read
-- policies does not. Zero before, and it must be zero after.
do $$
declare
  t record;
  u record;
  n integer;
  v_bad text := '';
begin
  for t in
    select c.relname as tablename,
           pg_get_expr(w.polqual, w.polrelid) as write_qual,
           (select string_agg('(' || pg_get_expr(s.polqual, s.polrelid) || ')', ' or ')
              from pg_policy s
             where s.polrelid = w.polrelid and s.polcmd = 'r'
               and s.polqual is not null) as read_qual
    from pg_policy w
    join pg_class c on c.oid = w.polrelid
    join pg_namespace ns on ns.oid = c.relnamespace
    where ns.nspname = 'public'
      and w.polcmd = 'w'
      and w.polname like '%\\_upd'
      and w.polqual is not null
  loop
    continue when t.read_qual is null;
    for u in select id from auth.users loop
      perform set_config('request.jwt.claims',
        json_build_object('sub', u.id::text, 'role', 'authenticated')::text, true);
      execute format(
        'select count(*) from public.%I where coalesce(%s, false) and not coalesce(%s, false)',
        t.tablename, t.write_qual, t.read_qual) into n;
      if n > 0 then
        v_bad := v_bad || t.tablename || ' (' || n || '); ';
        exit;
      end if;
    end loop;
  end loop;

  perform set_config('request.jwt.claims', '', true);

  if v_bad <> '' then
    raise exception 'Narrowing removed read access on: %', rtrim(v_bad, '; ');
  end if;

  raise notice 'No table lost a readable row';
end $$;

-- ---------------------------------------------------------------------------
-- What is left, and a guard against it growing
-- ---------------------------------------------------------------------------
do $$
declare v_remaining integer;
begin
  select count(*) into v_remaining
  from pg_policies p
  where p.schemaname = 'public' and p.cmd = 'ALL' and p.permissive = 'PERMISSIVE'
    and exists (select 1 from pg_policies s
                 where s.schemaname = 'public' and s.tablename = p.tablename
                   and s.cmd = 'SELECT');

  raise notice 'for-all policies still on the read path: %', v_remaining;

  if v_remaining > ${unsafe.length} then
    raise exception
      'More for-all policies on the read path than the ${unsafe.length} known to widen access: %. Run scripts/analyse-write-policies.mjs before adding another.',
      v_remaining;
  end if;
end $$;
`;

writeFileSync(
  new URL("../supabase/migrations/20260730000109_write_policies_off_read_path.sql", import.meta.url),
  sql,
);
console.log(`written: ${byTable.size} tables to narrow, ${unsafe.length} kept`);
