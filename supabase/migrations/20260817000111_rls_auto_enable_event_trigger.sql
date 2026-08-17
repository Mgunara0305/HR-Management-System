-- =============================================================================
-- Release candidate / Migration 111: the RLS guard that lived only in the
-- development database
-- =============================================================================
--
-- `public.rls_auto_enable` is a `SECURITY DEFINER` event-trigger function bound
-- to `ensure_rls` on `ddl_command_end`. It enables row level security on every
-- table created in `public`, so a table that ships without an explicit
-- `alter table ... enable row level security` is still not readable by anyone.
--
-- It existed in the development database and in no migration.
--
-- That is the whole defect. Every check in this project runs against the
-- development database — pgTAP, the security review, the RLS suites, the
-- policy counts — and in that database the trigger is present, so all of them
-- passed. A database rebuilt from this repository did not have it, and the
-- next table created without an explicit enable would have been readable by
-- anyone holding the anon key. Nothing here could have detected that, because
-- nothing here ever looked at a rebuilt database.
--
-- The restore drill of 2026-08-17 did look, and reported 242 functions against
-- 243. That one-function difference was this. Recorded as R-040.
--
-- Migration 82 forced RLS on all *existing* tables and closed R-033. This is
-- the standing guard for future ones, which is a different thing: 82 was a
-- sweep, this is a ratchet.
--
-- ## Why it is placed at the end rather than the beginning
--
-- Creating the trigger earlier would change how migrations 1–110 behave, by
-- enabling RLS at `create table` time rather than where each migration says
-- to. That is a silent rewrite of a hundred migrations to fix a drift, and the
-- point of a migration set is that replaying it reproduces what happened. At
-- 111 it guards every table created from here on, which is the entire job.
--
-- ## Idempotency
--
-- This has to apply cleanly to a database that already has it — the
-- development database does. `create or replace` covers the function;
-- `create event trigger` has no `if not exists`, so the trigger is guarded.
--
-- The body is a byte-for-byte reproduction of what is live, deliberately.
-- Improving it here would mean the rebuilt database still differed from the
-- running one, only in a way nobody had written down.

create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path to 'pg_catalog'
as $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

-- A function returning `event_trigger` cannot be called from SQL at all, so
-- this grants nothing in practice. It is here to match the live access control
-- list exactly — `{postgres=X/postgres}` — so that a rebuilt database and the
-- running one compare equal, which is the only reason this migration exists.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_event_trigger where evtname = 'ensure_rls') then
    execute $ddl$
      create event trigger ensure_rls
        on ddl_command_end
        when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
        execute function public.rls_auto_enable()
    $ddl$;
    raise notice 'rls_auto_enable: created event trigger ensure_rls';
  else
    raise notice 'rls_auto_enable: event trigger ensure_rls already present';
  end if;
end
$$;
