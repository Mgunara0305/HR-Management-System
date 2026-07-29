-- pgTAP: Phase 9 production security audit.
--
-- These are whole-database invariants rather than tests of any one feature.
-- Each one is a property that must hold across all 263 tables and 193
-- functions, and each is written so that a table or function added later is
-- covered automatically — a test that has to be updated when someone adds a
-- table is a test that will not be updated. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(17);

-- ---------------------------------------------------------------------------
-- The anonymous surface
-- ---------------------------------------------------------------------------
-- anon is the role an unauthenticated request arrives as. It should be able to
-- reach nothing whatsoever.
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public'),
  0, 'anon holds no table privilege anywhere in public');

-- Two exceptions, and only two: an anonymous whistleblowing report is
-- submitted and later reopened by somebody who is by definition not signed in.
-- Extension-owned functions (citext operators and the like) are excluded —
-- they are granted by the extension, not by us.
select is(
  (select count(*)::int
   from information_schema.role_routine_grants g
   join pg_proc p on p.proname = g.routine_name
   join pg_namespace n on n.oid = p.pronamespace and n.nspname = g.routine_schema
   where g.grantee = 'anon'
     and g.routine_schema in ('public','app')
     and p.proname not in ('submit_anonymous_report','open_anonymous_report')
     and not exists (select 1 from pg_depend d
                     where d.objid = p.oid and d.deptype = 'e')),
  0, 'anon may execute nothing beyond the two anonymous whistleblowing entry points');

select is(
  (select count(*)::int
   from pg_namespace n
   where n.nspname in ('public','app','auth','storage')
     and has_schema_privilege('anon', n.oid, 'CREATE')),
  0, 'anon may not create objects in any application schema');

-- ---------------------------------------------------------------------------
-- Row level security, everywhere, with no exceptions granted quietly
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and not c.relrowsecurity),
  0, 'Every table in public has row level security enabled');

-- Enabled is not enough. Without FORCE, the table owner bypasses every policy,
-- and migrations run as the owner.
select is(
  (select count(*)::int from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and c.relrowsecurity and not c.relforcerowsecurity),
  0, 'Every table also forces row level security, so the owner is not exempt');

-- A table with RLS on and no policy denies everything, which is safe but is
-- almost always a mistake — it means a screen somewhere is silently empty.
select is(
  (select count(*)::int from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and c.relrowsecurity
     and not exists (select 1 from pg_policy p where p.polrelid = c.oid)),
  0, 'No table has row level security enabled but no policy at all');

-- ---------------------------------------------------------------------------
-- SECURITY DEFINER functions
-- ---------------------------------------------------------------------------
-- A SECURITY DEFINER function without a pinned search_path can be hijacked by
-- a caller who creates a same-named object in a schema earlier in their path.
-- This is the classic PostgreSQL privilege-escalation route.
select is(
  (select count(*)::int from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public','app')
     and p.prosecdef
     and not exists (
       select 1 from unnest(coalesce(p.proconfig, '{}')) cfg
       where cfg like 'search\_path=%')),
  0, 'Every SECURITY DEFINER function pins its search_path');

-- The AI tools specifically must never be SECURITY DEFINER — asserted in
-- suite 26 as well, repeated here because this is the audit a reviewer reads.
select is(
  (select count(*)::int from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'ai\_%' and p.prosecdef),
  0, 'No AI tool is SECURITY DEFINER');

-- Reports likewise: a SECURITY DEFINER report would return every row to
-- everybody who could run it.
select is(
  (select count(*)::int from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'report\_%' and p.prosecdef),
  0, 'No report function is SECURITY DEFINER');

-- ---------------------------------------------------------------------------
-- Audit and immutability
-- ---------------------------------------------------------------------------
select ok(
  (select count(*) from pg_trigger t
   join pg_class c on c.oid = t.tgrelid
   where c.relname = 'audit_logs' and not t.tgisinternal) >= 1,
  'The audit log carries an immutability trigger');

-- Every table whose name says it is a log or history must be append-only.
select is(
  (select count(*)::int from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and (c.relname like '%_logs' or c.relname like '%_history'
          or c.relname = 'audit_logs' or c.relname = 'security_events')
     and not exists (
       select 1 from pg_trigger t
       where t.tgrelid = c.oid and not t.tgisinternal
         and (t.tgtype & 4) = 0)),   -- a BEFORE trigger exists
  0, 'Every log and history table has a BEFORE trigger guarding it');

-- ---------------------------------------------------------------------------
-- Privilege hygiene
-- ---------------------------------------------------------------------------
-- PUBLIC is every role, present and future. A grant to PUBLIC survives role
-- changes and is invisible in most permission reviews.
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'PUBLIC' and table_schema = 'public'),
  0, 'Nothing in public is granted to PUBLIC');

-- authenticated should reach tables only through RLS, never with elevated
-- rights such as TRUNCATE or REFERENCES.
-- TRUNCATE is the one that matters: row level security does not restrict it,
-- so a role holding it could empty a table however well the policies are
-- written.
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee in ('anon','authenticated') and table_schema = 'public'
     and privilege_type in ('TRUNCATE','TRIGGER','REFERENCES')),
  0, 'Neither anon nor authenticated holds TRUNCATE, TRIGGER or REFERENCES');

-- A view without security_invoker reads with its owner's rights, straight past
-- every policy on the tables underneath it.
select is(
  (select count(*)::int from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'v'
     and coalesce((select option_value from pg_options_to_table(c.reloptions)
                   where option_name = 'security_invoker'), 'false') <> 'true'),
  0, 'Every view reads as the caller rather than as its owner');

-- ---------------------------------------------------------------------------
-- Sensitive data placement
-- ---------------------------------------------------------------------------
-- A plaintext password or token column anywhere in the schema is a defect
-- regardless of what guards it.
select is(
  (select count(*)::int from information_schema.columns
   where table_schema = 'public'
     and (column_name in ('password','plain_password','secret','api_key',
                          'access_token','refresh_token','private_key'))),
  0, 'No plaintext password, secret or token column exists');

-- The whistleblowing access code must be stored hashed, never as given.
select ok(
  (select count(*) from information_schema.columns
   where table_schema = 'public'
     and table_name = 'whistleblowing_reports'
     and column_name like '%code%'
     and column_name like '%hash%') >= 1,
  'The whistleblowing access code is stored hashed');

-- Every permission the catalogue defines should be reachable by some role,
-- otherwise it is either dead or a feature nobody can use.
select is(
  (select count(*)::int from public.permissions p
   where not exists (select 1 from public.role_permissions rp
                     where rp.permission_id = p.id)),
  0, 'Every permission in the catalogue is granted to at least one role');

select * from finish();
rollback;
