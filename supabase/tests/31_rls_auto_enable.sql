-- pgTAP: the `ensure_rls` event trigger (R-040, migration 111).
-- Run with: node scripts/run-pgtap.mjs
--
-- This guard existed in the development database and in no migration, which
-- meant every suite in this directory passed while a rebuilt database was
-- missing it. Asserting only that the function and trigger *exist* would
-- reproduce that failure exactly — the old database had them too. So the test
-- that matters is the last one: create a table without enabling row level
-- security and check that something else did.
begin;
create extension if not exists pgtap with schema extensions;

select plan(11);

-- -------------------------------------------------------------- the function
select ok(
  exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ),
  'public.rls_auto_enable exists'
);

select is(
  (select p.prorettype::regtype::text from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rls_auto_enable'),
  'event_trigger',
  'it returns event_trigger'
);

select ok(
  (select p.prosecdef from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rls_auto_enable'),
  'it is security definer — it must alter tables it does not own'
);

-- A SECURITY DEFINER function without a pinned search_path is a privilege
-- escalation waiting for someone to create a shadowing object.
select is(
  (select p.proconfig::text from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rls_auto_enable'),
  '{search_path=pg_catalog}',
  'its search_path is pinned'
);

select ok(
  not has_function_privilege('anon', 'public.rls_auto_enable()', 'execute'),
  'anon cannot execute it'
);

select ok(
  not has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute'),
  'authenticated cannot execute it'
);

-- --------------------------------------------------------------- the trigger
select ok(
  exists (select 1 from pg_event_trigger where evtname = 'ensure_rls'),
  'the ensure_rls event trigger exists'
);

-- 'O' is enabled in origin/local sessions. A disabled trigger is the failure
-- this whole migration is about, wearing the costume of a passing existence
-- check.
select is(
  (select evtenabled from pg_event_trigger where evtname = 'ensure_rls'),
  'O'::"char",
  'it is enabled'
);

select is(
  (select evtevent from pg_event_trigger where evtname = 'ensure_rls'),
  'ddl_command_end',
  'it fires at ddl_command_end'
);

select is(
  (select p.proname from pg_event_trigger e join pg_proc p on p.oid = e.evtfoid
   where e.evtname = 'ensure_rls'),
  'rls_auto_enable',
  'it is bound to rls_auto_enable'
);

-- ------------------------------------------------------------- does it work?
--
-- The only assertion here that would have caught R-040 in a rebuilt database.
-- Deliberately no `enable row level security`: if the guard is absent this
-- table is readable by anyone holding the anon key, which is the entire risk.
create table public.tap_rls_probe (id integer primary key);

select ok(
  (select c.relrowsecurity from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'tap_rls_probe'),
  'a new public table has row level security enabled without being asked'
);

select * from finish();
rollback;
