/**
 * Backup and restore drill — the logical path.
 *
 * Answers the only question that matters on the day: **can this system be
 * rebuilt from what we hold, how long does it take, and is the result
 * complete?**
 *
 * What it does
 *   1. exports every application row from the source database
 *   2. builds an empty database and replays all migrations into it
 *   3. loads the export back in, deferring constraints so order does not matter
 *   4. reconciles the restored copy against the source, table by table
 *   5. reports the elapsed time of each phase
 *
 * What it does *not* do, and why
 *
 * It does not restore a Supabase physical backup. Those are project-level
 * artefacts restored through Supabase's own control plane; doing it overwrites
 * a live project, which is not something a script should decide to do. That
 * half of the drill needs a person, a scratch project and the dashboard — and
 * it is the half that measures true RTO, because it includes finding whoever
 * holds the credentials.
 *
 * This half measures whether the data is *restorable and complete*, which is
 * the part nobody had ever checked, and it exercises the fallback route if
 * Supabase's own restore is unavailable.
 *
 *   node scripts/backup-restore-drill.mjs
 *   node scripts/backup-restore-drill.mjs --keep   # leave the copy for inspection
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { PLATFORM_BASELINE } from "./lib/platform-baseline.mjs";

const KEEP = process.argv.includes("--keep");
const DRILL_DB = "ihrms_restore_drill";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const dbUrl = env
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_DATABASE_URL="))
  ?.slice("SUPABASE_DATABASE_URL=".length)
  .trim();
if (!dbUrl) {
  console.error("SUPABASE_DATABASE_URL missing in .env.local");
  process.exit(1);
}

const ssl = { rejectUnauthorized: false };
const connect = async (database) => {
  const u = new URL(dbUrl);
  if (database) u.pathname = "/" + database;
  const c = new pg.Client({ connectionString: u.toString(), ssl });
  // Dropping a database server-side makes Supabase reset unrelated sessions.
  // Without a handler that arrives as an unhandled 'error' event and takes the
  // whole process down mid-drill.
  c.on("error", (err) => {
    if (!QUIET_ERRORS) console.error(`  (connection error: ${err.code ?? err.message})`);
  });
  await c.connect();
  return c;
};
let QUIET_ERRORS = false;

/** A short-lived admin session, because holding one across a DROP is unsafe. */
const asAdmin = async (fn) => {
  const c = await connect(null);
  try {
    return await fn(c);
  } finally {
    await c.end().catch(() => {});
  }
};

/** Same baseline the migration rehearsal uses — see that script for why. */

/**
 * Supabase's pooler keeps an idle session per database and reconnects a moment
 * after being terminated, so terminate-then-drop races it and loses.
 *
 * `WITH (FORCE)` makes the server do both in one statement, which the race
 * cannot get between. It needs PostgreSQL 13+; this project is on 17.
 */
const dropDrillDb = async (client) => {
  for (let attempt = 1; attempt <= 8; attempt++) {
    try {
      await client.query(`drop database if exists ${DRILL_DB} with (force)`);
      return;
    } catch (err) {
      if (err.code !== "55006" || attempt === 8) throw err;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
};

const since = (t) => `${((performance.now() - t) / 1000).toFixed(1)}s`;
const phases = {};
let failures = 0;
const note = (ok, label, detail) => {
  if (!ok) failures++;
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

// A crashed run leaves the copy behind, and the next run then trips over it.
if (process.argv.includes("--cleanup")) {
  QUIET_ERRORS = true;
  await asAdmin(async (c) => {
    const { rows } = await c.query(
      "select datname from pg_database where datname = $1",
      [DRILL_DB],
    );
    if (!rows.length) return console.log(`${DRILL_DB} is not present`);
    await dropDrillDb(c);
    console.log(`dropped ${DRILL_DB}`);
  });
  process.exit(0);
}

// -------------------------------------------------------------- export ----
console.log("\n# 1. Export from source");
let t = performance.now();
const source = await connect(null);

const { rows: tables } = await source.query(`
  select c.relname as table
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
  order by c.relname
`);

/**
 * table -> array of row objects. Small dataset; held in memory deliberately.
 *
 * Read in batches of twenty-five tables per round trip rather than one query
 * each. Two hundred and eighty-five sequential queries over a remote TLS
 * connection took seventy-seven seconds and had a reset partway through on the
 * second attempt; a dozen round trips do not.
 */
const data = new Map();
let exported = 0;
const BATCH = 8;

// The connection string points at Supabase's *session pooler*, not the
// database directly. The pooler drops a session mid-stream often enough that a
// three-hundred-query export cannot assume one connection survives it, so each
// batch reconnects on a reset and retries rather than losing the whole run.
let conn = source;
const batchQuery = async (sql) => {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await conn.query(sql);
    } catch (err) {
      const transient = ["ECONNRESET", "EPIPE", "57P01", "08006"].includes(
        err.code,
      );
      if (!transient || attempt === 4) throw err;
      await conn.end().catch(() => {});
      await new Promise((r) => setTimeout(r, 500 * attempt));
      conn = await connect(null);
    }
  }
};

for (let i = 0; i < tables.length; i += BATCH) {
  const slice = tables.slice(i, i + BATCH);
  const sql = slice
    .map(
      ({ table }) =>
        `select '${table}' as t, coalesce(json_agg(x), '[]'::json) as rows
         from public."${table}" x`,
    )
    .join(" union all ");
  const { rows } = await batchQuery(sql);
  for (const { t: table, rows: json } of rows) {
    if (json.length) data.set(table, json);
    exported += json.length;
  }
}
const sourceCounts = new Map([...data].map(([k, v]) => [k, v.length]));

/**
 * Column metadata the load needs.
 *
 * Generated columns cannot be written — the database computes them, and
 * offering a value is an error rather than a no-op. `json`/`jsonb` values have
 * to be handed back as text, because node-postgres will otherwise stringify a
 * JavaScript object with `toString` and send `[object Object]`.
 */
const { rows: columnMeta } = await batchQuery(`
  select table_name, column_name, data_type, is_generated, identity_generation
  from information_schema.columns
  where table_schema = 'public'
`);
const generated = new Set(
  columnMeta
    .filter((c) => c.is_generated === "ALWAYS" || c.identity_generation === "ALWAYS")
    .map((c) => `${c.table_name}.${c.column_name}`),
);
const jsonCols = new Set(
  columnMeta
    .filter((c) => c.data_type === "json" || c.data_type === "jsonb")
    .map((c) => `${c.table_name}.${c.column_name}`),
);

// Functions owned by an extension are excluded. The live database has citext
// installed into `public`; the rebuild puts it in `extensions`. Counting those
// reported 79 functions "not reproduced by the migrations", which read as
// schema drift and was nothing of the sort.
const OBJECT_COUNTS = `
  select
    (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='public' and c.relkind='r') as tables,
    (select count(*) from pg_policies where schemaname='public') as policies,
    (select count(*) from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public','app')
         and not exists (
           select 1 from pg_depend d
           where d.objid = p.oid and d.deptype = 'e')) as functions,
    -- Event triggers are database-scoped and belong to no schema, so nothing
    -- above sees them. R-040 was caught only because its *function* was also
    -- missing; had the function existed and the trigger not, this drill would
    -- have reported a clean restore of a database with no RLS guard on new
    -- tables. Supabase's own platform triggers are owned by supabase_admin and
    -- are not the migration set's to reproduce.
    (select count(*) from pg_event_trigger e
       where pg_get_userbyid(e.evtowner) <> 'supabase_admin'
         and not exists (
           select 1 from pg_depend d
           where d.objid = e.oid and d.deptype = 'e')) as event_triggers
`;
const { rows: srcObjects } = await batchQuery(OBJECT_COUNTS);
await conn.end().catch(() => {});

phases.export = since(t);
console.log(
  `  ${tables.length} tables, ${data.size} non-empty, ${exported} rows in ${phases.export}`,
);

// ------------------------------------------------------------- rebuild ----
console.log("\n# 2. Rebuild an empty database from migrations");
t = performance.now();
QUIET_ERRORS = true;
await asAdmin((c) => dropDrillDb(c));
await asAdmin((c) => c.query(`create database ${DRILL_DB}`));
QUIET_ERRORS = false;

const drill = await connect(DRILL_DB);
try {
  await drill.query(PLATFORM_BASELINE);
  const dir = "supabase/migrations";
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    await drill.query(readFileSync(join(dir, file), "utf8"));
  }
  phases.rebuild = since(t);
  console.log(`  ${files.length} migrations replayed in ${phases.rebuild}`);

  // ---------------------------------------------------------------- load ----
  console.log("\n# 3. Load the export back in");
  t = performance.now();

  // One transaction with every constraint deferred: the export is in table
  // name order, which is not dependency order, and nothing here should be
  // ordered by hand when the database can hold the check to the end.
  await drill.query("begin");
  await drill.query("set constraints all deferred");
  await drill.query("set session_replication_role = replica");

  // A savepoint per table. Without one, the first failing insert aborts the
  // whole transaction and every table after it fails with 25P02 — which
  // reports one broken table as two hundred, and hides which one it was.
  // One multi-row insert per table, not one per row. Three and a half thousand
  // individual round trips over a remote pooler took long enough that the
  // measurement would have been of network latency rather than of the restore.
  //
  // A savepoint per table so the first failure does not abort the transaction
  // and report one broken table as two hundred.
  // Empty every target in one statement, before loading anything.
  //
  // Doing it per table with CASCADE was wrong twice over: cascade follows
  // foreign keys, so truncating one table wiped rows already loaded into
  // others, and the run ended with a third of the tables at zero. One
  // TRUNCATE naming them all resolves the graph once.
  //
  // A freshly migrated database is not empty — several migrations seed
  // reference data — so the target has to be cleared or the restore leaves the
  // union of the two.
  const allTables = tables.map(({ table }) => `public."${table}"`).join(", ");
  await drill.query(`truncate ${allTables} cascade`);

  let loaded = 0;
  const loadFailures = [];
  for (const [table, rows] of data) {
    const cols = Object.keys(rows[0]).filter(
      (c) => !generated.has(`${table}.${c}`),
    );
    const quoted = cols.map((c) => `"${c}"`).join(", ");

    // Postgres caps a statement at 65535 parameters; chunk to stay under it.
    const perChunk = Math.max(1, Math.floor(60000 / cols.length));

    await drill.query("savepoint tbl");
    try {
      // Empty the target first. Several migrations seed reference data —
      // permissions, roles, AI tool definitions, commissioning catalogues —
      // so a freshly migrated database is not empty, and loading on top of it
      // produced duplicate keys and doubled counts (role_permissions came to
      // 1332 against a source of 666).
      //
      // A restore has to leave the target *matching* the source, not holding
      // the union of the source and whatever the schema shipped with.
      for (let i = 0; i < rows.length; i += perChunk) {
        const chunk = rows.slice(i, i + perChunk);
        const params = [];
        const tuples = chunk.map((row) => {
          const holders = cols.map((c) => {
            const v = row[c];
            // node-postgres stringifies an object with `toString`, which sends
            // `[object Object]` for a json column and fails the insert. Hand
            // it text and let the database parse it.
            // Every non-null json value, not just objects. A json column
            // holding the string "USD" comes back as a JavaScript string, and
            // sending it raw makes Postgres reject `USD` as invalid json —
            // it wants `"USD"`. Encoding covers scalars and objects alike.
            params.push(
              jsonCols.has(`${table}.${c}`) && v !== null
                ? JSON.stringify(v)
                : v,
            );
            return `$${params.length}`;
          });
          return `(${holders.join(", ")})`;
        });
        await drill.query(
          `insert into public."${table}" (${quoted}) values ${tuples.join(", ")}`,
          params,
        );
        loaded += chunk.length;
      }
      await drill.query("release savepoint tbl");
    } catch (err) {
      await drill.query("rollback to savepoint tbl");
      loadFailures.push(`${table}: ${err.message.split("\n")[0]}`);
    }
  }
  await drill.query("set session_replication_role = origin");
  await drill.query("commit");

  phases.load = since(t);
  console.log(`  ${loaded} rows in ${phases.load}`);
  note(loadFailures.length === 0, "every table loaded", loadFailures.slice(0, 3).join(" | "));

  // ----------------------------------------------------------- reconcile ----
  console.log("\n# 4. Reconcile against the source");
  t = performance.now();

  // Counted in batches, for the same reason the export is read in batches:
  // a hundred and eighty-one sequential round trips is long enough that the
  // pooler drops the session partway through and the drill dies after having
  // done all the work.
  const mismatches = [];
  const names = [...sourceCounts.keys()];
  for (let i = 0; i < names.length; i += BATCH) {
    const slice = names.slice(i, i + BATCH);
    const sql = slice
      .map(
        (table) =>
          `select '${table}' as t, count(*)::int as n from public."${table}"`,
      )
      .join(" union all ");
    const { rows } = await drill.query(sql);
    for (const { t: table, n } of rows) {
      const expected = sourceCounts.get(table);
      if (n !== expected) mismatches.push(`${table}: ${n} vs ${expected}`);
    }
  }
  note(
    mismatches.length === 0,
    `row counts match on all ${sourceCounts.size} populated tables`,
    mismatches.slice(0, 5).join(" | "),
  );

  const { rows: dstObjects } = await drill.query(OBJECT_COUNTS);
  for (const key of ["tables", "policies", "functions", "event_triggers"]) {
    note(
      Number(srcObjects[0][key]) === Number(dstObjects[0][key]),
      `${key} match`,
      `${dstObjects[0][key]} restored vs ${srcObjects[0][key]} in source`,
    );
  }

  // A count mismatch on functions is worth naming, because it means either
  // drift — something created in the live database and never written into a
  // migration — or an extension the rebuild does not install. Those need
  // different fixes, so the drill says which functions are missing rather than
  // leaving somebody to diff two catalogues by hand.
  if (Number(srcObjects[0].functions) !== Number(dstObjects[0].functions)) {
    const listSql = `
      select n.nspname || '.' || p.proname as fn
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public','app')
        and not exists (
          select 1 from pg_depend d
          where d.objid = p.oid and d.deptype = 'e')
      order by 1`;
    const restored = new Set((await drill.query(listSql)).rows.map((r) => r.fn));
    const fresh = await connect(null);
    const inSource = (await fresh.query(listSql)).rows.map((r) => r.fn);
    await fresh.end().catch(() => {});
    const missing = inSource.filter((f) => !restored.has(f));
    console.log(`        ${missing.length} not reproduced by the migrations:`);
    for (const f of missing.slice(0, 12)) console.log(`          ${f}`);
    if (missing.length > 12) console.log(`          … and ${missing.length - 12} more`);
  }

  // Naming the event triggers costs one query and turns "1 vs 2" into
  // something actionable, the same way the function list does above.
  if (Number(srcObjects[0].event_triggers) !== Number(dstObjects[0].event_triggers)) {
    const listSql = `
      select e.evtname from pg_event_trigger e
      where pg_get_userbyid(e.evtowner) <> 'supabase_admin'
        and not exists (
          select 1 from pg_depend d where d.objid = e.oid and d.deptype = 'e')
      order by 1`;
    const restored = new Set((await drill.query(listSql)).rows.map((r) => r.evtname));
    const fresh = await connect(null);
    const inSource = (await fresh.query(listSql)).rows.map((r) => r.evtname);
    await fresh.end().catch(() => {});
    const missing = inSource.filter((e) => !restored.has(e));
    console.log(`        ${missing.length} not reproduced by the migrations:`);
    for (const e of missing) console.log(`          ${e}`);
  }

  // Row-level security is the whole confidentiality model. A restore that
  // brings the rows back without the policies is a data breach, not a
  // recovery.
  const { rows: rls } = await drill.query(`
    select count(*)::int as n from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  `);
  note(rls[0].n === 0, "row level security is on for every restored table",
    rls[0].n ? `${rls[0].n} without it` : "");

  phases.reconcile = since(t);
} finally {
  await drill.end();
  if (!KEEP) {
    QUIET_ERRORS = true;
    await asAdmin((c) => dropDrillDb(c)).catch(() => {});
  }
}

console.log("\n# Timings");
for (const [k, v] of Object.entries(phases)) console.log(`  ${k.padEnd(10)} ${v}`);
const total = Object.values(phases).reduce((s, v) => s + parseFloat(v), 0);
console.log(`  ${"total".padEnd(10)} ${total.toFixed(1)}s`);

console.log(
  failures === 0
    ? "\nrestore drill passed — the export is complete and restorable"
    : `\n${failures} failed`,
);
process.exit(failures === 0 ? 0 : 1);
