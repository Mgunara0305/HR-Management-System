/**
 * Migration rehearsal (Phase 9).
 *
 * Replays every migration, in order, into a brand-new database on the same
 * instance — then reconciles the result against the development database and
 * drops the rehearsal database again.
 *
 * This is the only test that answers "can this schema actually be built from
 * nothing?". The development database was built incrementally over nine
 * phases, with corrective migrations applied on top of state that already
 * existed. A migration that silently depends on that history — one that is not
 * re-runnable, or that assumes a row an earlier migration happened to leave
 * behind — works there and fails on the first real deployment.
 *
 * The rehearsal database is first given the objects Supabase provisions before
 * any project migration runs: the `auth` and `storage` schemas, the platform
 * roles, and the extensions. Those are not ours to create in production, so
 * pretending otherwise would make the rehearsal easier than the real thing.
 *
 * Usage: node scripts/rehearse-migrations.mjs [--keep]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const KEEP = process.argv.includes("--keep");
const REHEARSAL_DB = "ihrms_rehearsal";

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
  await c.connect();
  return c;
};

/**
 * What Supabase provisions before any project migration runs. Kept minimal and
 * deliberately faithful: only the objects the migrations actually reference.
 */
const PLATFORM_BASELINE = `
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists extensions;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Roles are cluster-wide on a real instance; created here only if absent so
-- the rehearsal works on a plain PostgreSQL server too.
do $bootstrap$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$bootstrap$;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  encrypted_password text,
  raw_user_meta_data jsonb,
  created_at timestamptz not null default now()
);

create or replace function auth.uid() returns uuid
language sql stable as $fn$
  select nullif(
    current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid;
$fn$;

create or replace function auth.role() returns text
language sql stable as $fn$
  select nullif(
    current_setting('request.jwt.claims', true)::jsonb ->> 'role', '');
$fn$;

create or replace function auth.jwt() returns jsonb
language sql stable as $fn$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$fn$;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  created_at timestamptz not null default now(),
  metadata jsonb
);

grant usage on schema public, auth, storage, extensions
  to anon, authenticated, service_role;
`;


/**
 * Dropping the rehearsal database is not a one-shot operation: Supabase's
 * connection pooler keeps an idle session per database and reconnects a moment
 * after being terminated, so a single terminate-then-drop races it. Retry a
 * few times rather than leaving the database behind.
 */
const dropRehearsalDb = async (client) => {
  for (let attempt = 1; attempt <= 6; attempt++) {
    await client.query(
      `select pg_terminate_backend(pid) from pg_stat_activity
       where datname = $1 and pid <> pg_backend_pid()`,
      [REHEARSAL_DB],
    );
    try {
      await client.query(`drop database if exists ${REHEARSAL_DB}`);
      return true;
    } catch (err) {
      if (err.code !== "55006" || attempt === 6) throw err;
      await new Promise((r) => setTimeout(r, 250 * attempt));
    }
  }
  return false;
};

// ---------------------------------------------------------------------------
const admin = await connect(null);
console.log(`# Creating ${REHEARSAL_DB}`);
await dropRehearsalDb(admin);
await admin.query(`create database ${REHEARSAL_DB}`);
await admin.end();

let failures = 0;
let applied = 0;
const rehearsal = await connect(REHEARSAL_DB);

try {
  console.log("# Applying the Supabase platform baseline");
  await rehearsal.query(PLATFORM_BASELINE);

  const dir = "supabase/migrations";
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  console.log(`# Replaying ${files.length} migrations\n`);

  for (const file of files) {
    const sql = readFileSync(join(dir, file), "utf8");
    try {
      await rehearsal.query(sql);
      applied++;
      console.log(`ok   ${file}`);
    } catch (err) {
      failures++;
      console.log(`FAIL ${file}\n     ${err.message}`);
      // Keep going: one failure per migration is far more useful than
      // stopping at the first, because they are usually the same mistake
      // repeated and fixing them one round-trip at a time is slow.
    }
  }

  // -------------------------------------------------------------------------
  // Reconciliation against the development database
  // -------------------------------------------------------------------------
  console.log("\n# Reconciling against the development database");
  const dev = await connect(null);

  const INVENTORY = {
    tables: `select table_name from information_schema.tables
             where table_schema='public' and table_type='BASE TABLE'`,
    columns: `select table_name||'.'||column_name from information_schema.columns
              where table_schema='public'`,
    policies: `select schemaname||'.'||tablename||'.'||policyname
               from pg_policies where schemaname='public'`,
    // Extension-owned functions are excluded: which schema citext lands in is
    // a property of how the platform provisions the project, not of our
    // migrations, and comparing them would report noise as drift.
    functions: `select p.proname||'('||pg_get_function_arguments(p.oid)||')'
                from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                where n.nspname in ('public','app')
                  and not exists (select 1 from pg_depend d
                                  where d.objid = p.oid and d.deptype = 'e')`,
    triggers: `select c.relname||'.'||t.tgname from pg_trigger t
               join pg_class c on c.oid=t.tgrelid
               join pg_namespace n on n.oid=c.relnamespace
               where n.nspname='public' and not t.tgisinternal`,
    rls: `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
          where n.nspname='public' and c.relkind='r' and c.relrowsecurity`,
    permissions: `select key from public.permissions`,
    roles: `select key from public.roles`,
    role_permissions: `select r.key||':'||p.key from public.role_permissions rp
                       join public.roles r on r.id=rp.role_id
                       join public.permissions p on p.id=rp.permission_id`,
  };

/**
 * Objects Supabase provisions into the project database that no migration of
 * ours creates. Listed explicitly rather than filtered by a pattern, so adding
 * one is a deliberate act.
 *
 * `rls_auto_enable` is a platform safety net that enables row level security on
 * newly created public tables. It exists in the project database but is *not*
 * attached as an event trigger — which the rehearsal confirms from the other
 * direction: the rehearsal database reaches the same 263 RLS-enabled tables
 * without this function existing at all, so our migrations are doing that work
 * themselves rather than relying on the platform to cover for them.
 */
  const PLATFORM_OBJECTS = new Set(["rls_auto_enable()"]);

  let drift = 0;
  for (const [label, query] of Object.entries(INVENTORY)) {
    let devRows, rehRows;
    try {
      devRows = new Set((await dev.query(query)).rows.map((r) => Object.values(r)[0]));
      rehRows = new Set((await rehearsal.query(query)).rows.map((r) => Object.values(r)[0]));
    } catch (err) {
      console.log(`  ${label}: could not compare — ${err.message}`);
      drift++;
      continue;
    }

    const missing = [...devRows].filter(
      (x) => !rehRows.has(x) && !PLATFORM_OBJECTS.has(x),
    );
    const extra = [...rehRows].filter((x) => !devRows.has(x));

    if (missing.length === 0 && extra.length === 0) {
      console.log(`  ${label}: identical (${devRows.size})`);
    } else {
      drift++;
      console.log(
        `  ${label}: DRIFT — dev ${devRows.size}, rehearsal ${rehRows.size}`,
      );
      if (missing.length)
        console.log(`     missing from rehearsal: ${missing.join(", ")}`);
      if (extra.length)
        console.log(`     only in rehearsal:      ${extra.join(", ")}`);
    }
  }

  await dev.end();

  console.log(
    `\n# ${applied} applied, ${failures} failed, ${drift} inventories drifted`,
  );
  process.exitCode = failures === 0 && drift === 0 ? 0 : 1;
} finally {
  await rehearsal.end();
  if (!KEEP) {
    const cleanup = await connect(null);
    try {
      await dropRehearsalDb(cleanup);
      console.log(`# Dropped ${REHEARSAL_DB}`);
    } catch (err) {
      console.log(`# Could not drop ${REHEARSAL_DB}: ${err.message}`);
    }
    await cleanup.end();
  } else {
    console.log(`# Kept ${REHEARSAL_DB} for inspection`);
  }
}
