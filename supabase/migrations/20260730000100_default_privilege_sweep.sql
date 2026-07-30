-- =============================================================================
-- Release candidate / Migration 100: default privileges keep coming back
-- =============================================================================
--
-- Migration 82 revoked TRUNCATE, TRIGGER and REFERENCES from `anon` and
-- `authenticated` across every table in `public`, and asserted that they were
-- gone. It has held ever since — for the tables that existed when it ran.
--
-- Supabase configures default privileges that grant ALL on newly created
-- tables in `public` to `anon` and `authenticated`. So the hardening is not a
-- state the database stays in; it is a state it drifts out of every time a
-- migration adds a table. `report_export_jobs`, added three migrations ago,
-- arrived with `anon` holding TRUNCATE on it. RLS does not restrain TRUNCATE:
-- a policy that permits selecting no rows does nothing to stop the table being
-- emptied.
--
-- This migration re-applies the hardening across everything and then asserts
-- it, so the drift is corrected wherever it has occurred rather than only on
-- the table that happened to be noticed. It is written to be safe to re-run,
-- and the pgTAP suite asserts the same property independently — that is what
-- caught this one.
--
-- The default privileges themselves are left alone deliberately. Altering them
-- changes behaviour for the Supabase tooling that expects them, and a sweep
-- that runs with every migration set is the more predictable control.

do $$
declare
  r record;
  v_fixed integer := 0;
begin
  for r in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')      -- ordinary and partitioned tables
  loop
    execute format(
      'revoke truncate, trigger, references on public.%I from anon, authenticated',
      r.relname);
    v_fixed := v_fixed + 1;
  end loop;
  raise notice 'Swept % tables for default-privilege drift', v_fixed;
end $$;

-- Views too. A view created without `security_invoker` runs as its owner and
-- would hand back rows the caller's policies would have withheld; migration 82
-- forced that setting on every view then present.
do $$
declare
  r record;
  v_leaky text := '';
begin
  for r in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'v'
      and not coalesce(
        (select option_value = 'true'
         from pg_options_to_table(c.reloptions)
         where option_name = 'security_invoker'), false)
  loop
    execute format('alter view public.%I set (security_invoker = true)', r.relname);
    v_leaky := v_leaky || r.relname || ', ';
  end loop;
  if v_leaky <> '' then
    raise notice 'Views switched to security_invoker: %', rtrim(v_leaky, ', ');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
do $$
declare
  v_bad text;
begin
  select string_agg(distinct table_name || ' (' || grantee || ': ' || privilege_type || ')', ', ')
    into v_bad
  from information_schema.role_table_grants
  where table_schema = 'public'
    and grantee in ('anon', 'authenticated')
    and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES');

  if v_bad is not null then
    raise exception 'Client roles still hold structural privileges: %', v_bad;
  end if;

  -- RLS must be on and forced everywhere, for the same reason: a table added
  -- after migration 82 does not inherit its guarantees.
  select string_agg(c.relname, ', ') into v_bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and (not c.relrowsecurity or not c.relforcerowsecurity);

  if v_bad is not null then
    raise exception 'Tables without forced row level security: %', v_bad;
  end if;
end $$;
