-- =============================================================================
-- Phase 9 / Migration 82: close the privileges the platform grants by default
-- =============================================================================
--
-- Found by the Phase 9 security audit (pgTAP suite 28), which asks questions
-- about the whole database rather than about one feature.
--
-- Two findings, both systemic rather than in any one migration.
--
-- 1. `anon` and `authenticated` held TRUNCATE, TRIGGER and REFERENCES on 133
--    tables. Supabase grants these by default to both roles on everything in
--    `public`; migrations that revoked and re-granted DML closed the read and
--    write paths but left these three behind, and migrations that never
--    revoked at all left all of them.
--
--    TRUNCATE is the one that matters, because **row level security does not
--    restrict TRUNCATE**. Every policy in this system could be perfectly
--    written and a role holding TRUNCATE could still empty the table. It is
--    not reachable through PostgREST today, which is why nothing has gone
--    wrong, but "not currently reachable" is not a security control.
--
-- 2. 132 tables had row level security enabled but not FORCED. Without FORCE
--    the table owner is exempt from every policy. `postgres` holds BYPASSRLS
--    on this platform so it is exempt regardless, which is precisely why the
--    gap was invisible — but the setting is what a reviewer reads to decide
--    whether the table is protected, and half the tables were saying something
--    weaker than the other half.
--
-- Both are applied to every table in `public` by iteration rather than by a
-- list, so a table added later is covered by re-running this shape rather than
-- by somebody remembering.

-- ---------------------------------------------------------------------------
-- Remove the privileges no application role should ever hold
-- ---------------------------------------------------------------------------
do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','v','m','p')
  loop
    execute format(
      'revoke truncate, trigger, references on public.%I from anon, authenticated',
      t.relname);
  end loop;
end $$;

-- `anon` is the role an unauthenticated request arrives as. It reaches the
-- system through exactly two functions — submitting a whistleblowing report
-- and reopening one with its reference and code — and through no table at all.
do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','v','m','p')
  loop
    execute format('revoke all on public.%I from anon', t.relname);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Force row level security everywhere
-- ---------------------------------------------------------------------------
-- Safe because `postgres` holds BYPASSRLS on this platform, so migrations and
-- seeds continue to work; what changes is that the table now states its own
-- protection instead of relying on who happens to be connecting.
do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relforcerowsecurity
  loop
    execute format('alter table public.%I force row level security', t.relname);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Views must read as the caller
-- ---------------------------------------------------------------------------
-- A view without `security_invoker` runs with its owner's rights, so it reads
-- straight past every policy on the tables underneath it. One view exists here
-- and it is already correct; this makes that a rule rather than a coincidence,
-- because the failure mode is a view that silently exposes an entire table.
do $$
declare v record;
begin
  for v in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'v'
      and coalesce((select option_value from pg_options_to_table(c.reloptions)
                    where option_name = 'security_invoker'), 'false') <> 'true'
  loop
    execute format('alter view public.%I set (security_invoker = true)', v.relname);
    raise notice 'Set security_invoker on view %', v.relname;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Prove it, here, so the migration fails rather than reporting success on a
-- database where it did not take effect
-- ---------------------------------------------------------------------------
do $$
declare
  v_truncate integer;
  v_anon     integer;
  v_unforced integer;
begin
  select count(*) into v_truncate
  from information_schema.role_table_grants
  where table_schema = 'public'
    and grantee in ('anon','authenticated')
    and privilege_type in ('TRUNCATE','TRIGGER','REFERENCES');

  select count(*) into v_anon
  from information_schema.role_table_grants
  where table_schema = 'public' and grantee = 'anon';

  select count(*) into v_unforced
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relforcerowsecurity;

  if v_truncate > 0 then
    raise exception 'TRUNCATE/TRIGGER/REFERENCES still granted in % places', v_truncate;
  end if;
  if v_anon > 0 then
    raise exception 'anon still holds % table privilege(s)', v_anon;
  end if;
  if v_unforced > 0 then
    raise exception '% table(s) still do not force row level security', v_unforced;
  end if;

  if exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'v'
      and coalesce((select option_value from pg_options_to_table(c.reloptions)
                    where option_name = 'security_invoker'), 'false') <> 'true'
  ) then
    raise exception 'A view in public does not read as the caller';
  end if;
end $$;
