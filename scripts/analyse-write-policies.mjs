/**
 * Which `for all` write policies can be narrowed to write commands only?
 *
 * A permissive `for all` policy is evaluated on SELECT as well, OR'd with the
 * table's `for select` policy. Where the write predicate is a per-row function
 * call — which in this schema it almost always is — that cost lands on every
 * read, and short-circuiting can mean the fast select policy behind it is never
 * reached at all. Migration 108 found exactly that on `employee_assignments`,
 * where the hashed policy showed `never executed` in the plan.
 *
 * Narrowing the write policy to insert/update/delete is only safe where the
 * write predicate is a **subset** of the read predicate. If somebody can write
 * a row they cannot otherwise read, removing the write policy from SELECT takes
 * their read away.
 *
 * So this measures it rather than assuming. For every table carrying both kinds
 * of policy, and for every seeded user, it counts the rows matching the write
 * predicate but not the read predicate. Zero everywhere means narrowing changes
 * nothing.
 *
 * The output is a list of table names, which then goes into a migration by
 * name. A migration that decides dynamically what to narrow would do different
 * things on different databases, which is the opposite of what a migration is
 * for.
 *
 *   node scripts/analyse-write-policies.mjs
 *   node scripts/analyse-write-policies.mjs --json out.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const args = process.argv.slice(2);
const jsonAt = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const dbUrl = env
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_DATABASE_URL="))
  ?.slice("SUPABASE_DATABASE_URL=".length)
  .trim();

const client = new pg.Client({
  connectionString: dbUrl,
  ssl: { rejectUnauthorized: false },
  statement_timeout: 60_000,
});
await client.connect();

const { rows: pairs } = await client.query(`
  select
    a.tablename,
    a.policyname            as all_policy,
    a.qual                  as all_qual,
    a.with_check            as all_check,
    s.qual                  as select_qual
  from pg_policies a
  join lateral (
    -- A table may carry more than one SELECT policy. Permissive policies are
    -- OR'd, so the read predicate is their union — testing the write predicate
    -- against one of them in isolation produces both false unsafes and, worse,
    -- false safes. An earlier version of this script did exactly that and put
    --  in both lists at once.
    select string_agg('(' || s2.qual || ')', ' or ') as qual
    from pg_policies s2
    where s2.schemaname = a.schemaname and s2.tablename = a.tablename
      and s2.cmd = 'SELECT' and s2.qual is not null
  ) s on true
  where a.schemaname = 'public' and a.cmd = 'ALL' and a.permissive = 'PERMISSIVE'
    and s.qual is not null
  order by a.tablename
`);

const { rows: users } = await client.query(
  `select id, email from auth.users order by email`,
);

const safe = [];
const unsafe = [];
const errored = [];

console.log(
  `# ${pairs.length} table(s) with a for-all policy alongside a for-select policy\n` +
    `# tested against ${users.length} seeded users\n`,
);

for (const p of pairs) {
  // No alias: the policy expressions reference the table by its real name,
  // so aliasing it as  makes every one of them fail to resolve.
  //
  // Rows the write policy admits that the read policy does not. 
  // because a NULL predicate is not a permission — treating it as one would
  // silently mark a table safe.
  const probe = `
    select count(*)::int n from public.${p.tablename}
    where coalesce(${p.all_qual}, false)
      and not coalesce(${p.select_qual}, false)`;

  let worst = 0;
  let failure = null;

  // The user loop runs server-side. Doing it from here cost four round trips
  // per user per table — begin, set_config, probe, rollback — which against a
  // hosted database is 185 x 9 x 4 requests and about twenty-five minutes. A
  // DO block is one transaction, so `set_config(..., true)` is still scoped to
  // it and reverts on exit.
  const serverSide = `
    do $$
    declare u record; n integer; worst integer := 0;
    begin
      for u in select id from auth.users loop
        perform set_config('request.jwt.claims',
          json_build_object('sub', u.id::text, 'role', 'authenticated')::text, true);
        -- Drop to the caller's role. Without this the probe runs as the owner,
        -- and a predicate that reads another table -- as both review policies
        -- do through an EXISTS -- has that inner read evaluated with row level
        -- security off, making the write predicate look broader than it is.
        perform set_config('role', 'authenticated', true);
        execute $q$${probe}$q$ into n;
        execute 'reset role';
        if n > worst then worst := n; end if;
      end loop;
      raise notice 'WORST=%', worst;
    end $$;`;

  try {
    const notices = [];
    const capture = (msg) => notices.push(msg.message);
    client.on("notice", capture);
    await client.query(serverSide);
    client.removeListener("notice", capture);
    const hit = notices.find((m) => m.startsWith("WORST="));
    worst = hit ? Number(hit.slice(6)) : 0;
  } catch (err) {
    failure = err.message.split("\n")[0].slice(0, 110);
  }

  if (failure) {
    errored.push({ table: p.tablename, policy: p.all_policy, failure });
    console.log(`  ?      ${p.tablename.padEnd(38)} ${failure}`);
  } else if (worst === 0) {
    safe.push({ table: p.tablename, policy: p.all_policy });
  } else {
    unsafe.push({ table: p.tablename, policy: p.all_policy, extraRows: worst });
    console.log(
      `  KEEP   ${p.tablename.padEnd(38)} write policy admits ${worst} row(s) the read policy does not`,
    );
  }
}

console.log(
  `\n# safe to narrow: ${safe.length}` +
    `\n# must keep on reads: ${unsafe.length}` +
    `\n# could not be tested: ${errored.length}`,
);

if (safe.length) {
  console.log("\n# Safe list, for the migration:\n");
  console.log(
    safe.map((s) => `    ('${s.table}', '${s.policy}')`).join(",\n"),
  );
}

if (jsonAt) {
  writeFileSync(jsonAt, JSON.stringify({ safe, unsafe, errored }, null, 2));
  console.log(`\nwritten to ${jsonAt}`);
}

await client.end();
