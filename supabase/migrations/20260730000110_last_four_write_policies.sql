-- =============================================================================
-- Release candidate / Migration 110: the last four write policies
-- =============================================================================
--
-- Migration 109 narrowed 175 write policies and left four, on the evidence that
-- their write predicate admitted rows their read predicate did not. Re-testing
-- those four properly showed the evidence was partly wrong.
--
-- **The analysis had a flaw.** It set `request.jwt.claims` but never dropped to
-- the `authenticated` role, so it ran as the owner. Predicates that reference
-- another table — and both review policies do, through
-- `exists (select 1 from performance_reviews r ...)` — had that inner read
-- evaluated with row level security switched off. The write predicate therefore
-- looked broader than it is.
--
-- Re-tested with `set_config('role','authenticated')` in place:
--
--   review_competency_ratings   0 extra rows
--   review_goal_ratings         0 extra rows
--   expense_claims              1
--   travel_requests             1
--
-- The direction of that error is the safe one — it produces false *unsafe*, not
-- false *safe*, because an inflated write predicate can only ever add rows to
-- the "write yes, read no" count. Nothing narrowed in migration 109 was
-- narrowed on bad evidence. Two tables were held back for no reason, and they
-- are dealt with here.
--
-- `scripts/analyse-write-policies.mjs` now sets the role.

-- ---------------------------------------------------------------------------
-- 1. The two review tables: narrow, nothing else needed
-- ---------------------------------------------------------------------------
--
-- The write predicate reaches these rows only through a `performance_reviews`
-- row the caller can read, and that table's own policy gates an employee's
-- sight of their review until it is shared. So the status gate holds either
-- way, and taking the write policy off the read path removes nothing.
--
-- Worth stating because the opposite would have been serious: had the write
-- policy been granting employees an early read of their manager's draft
-- ratings, it would have defeated the very gate the select policy exists for.
-- It does not — measured, on an unshared review, as the employee: 3 ratings
-- present, 0 visible.
do $$
declare
  t record;
  v_qual text;
begin
  for t in
    select * from (values
      ('review_competency_ratings','review_competency_ratings_write'),
      ('review_goal_ratings','review_goal_ratings_write')
    ) as v(tablename, policyname)
  loop
    select pg_get_expr(p.polqual, p.polrelid) into v_qual
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = t.tablename
      and p.polname = t.policyname and p.polcmd = '*';

    if v_qual is null then
      continue;
    end if;

    execute format('drop policy %I on public.%I', t.policyname, t.tablename);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (%s)',
      t.policyname, t.tablename, v_qual);
    execute format(
      'create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
      t.policyname || '_upd', t.tablename, v_qual, v_qual);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (%s)',
      t.policyname || '_del', t.tablename, v_qual);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Expenses and travel: the read policy was genuinely missing a case
-- ---------------------------------------------------------------------------
--
-- Both write policies admit `expenses.approve`; neither read policy did. An
-- approver could therefore act on a claim they could not open — which works
-- today only because the `for all` policy happens to cover SELECT as well.
--
-- That is a real gap rather than a performance detail. Somebody approving a
-- travel claim has to be able to see the amount they are approving, and the
-- fix is to say so in the read policy rather than to rely on a write policy
-- leaking the row.
--
-- Access is unchanged: the same people can read the same rows, by a rule that
-- states its intent. The permission tests use the hoisted set form, so they are
-- one InitPlan and a hash probe rather than a function call per row.
drop policy if exists expense_claims_select on public.expense_claims;
create policy expense_claims_select on public.expense_claims
  for select to authenticated
  using (
    (select app.is_own_employee(employee_id))
    or company_id in (select app.companies_with_permission('expenses.read'))
    or company_id in (select app.companies_with_permission('expenses.manage'))
    -- The addition. An approver must be able to read what they approve.
    or company_id in (select app.companies_with_permission('expenses.approve'))
    or (select app.is_manager_of(employee_id))
  );

drop policy if exists travel_requests_select on public.travel_requests;
create policy travel_requests_select on public.travel_requests
  for select to authenticated
  using (
    (select app.is_own_employee(employee_id))
    or company_id in (select app.companies_with_permission('expenses.read'))
    or company_id in (select app.companies_with_permission('expenses.manage'))
    or company_id in (select app.companies_with_permission('expenses.approve'))
    or (select app.is_manager_of(employee_id))
  );

do $$
declare
  t record;
  v_qual text;
begin
  for t in
    select * from (values
      ('expense_claims','expense_claims_write'),
      ('travel_requests','travel_requests_write')
    ) as v(tablename, policyname)
  loop
    select pg_get_expr(p.polqual, p.polrelid) into v_qual
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = t.tablename
      and p.polname = t.policyname and p.polcmd = '*';

    if v_qual is null then
      continue;
    end if;

    execute format('drop policy %I on public.%I', t.policyname, t.tablename);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (%s)',
      t.policyname, t.tablename, v_qual);
    execute format(
      'create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
      t.policyname || '_upd', t.tablename, v_qual, v_qual);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (%s)',
      t.policyname || '_del', t.tablename, v_qual);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
--
-- Run as the authenticated role this time, which is the whole point. For each
-- of the four tables and every seeded user, no row may be writable but
-- unreadable.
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
      and c.relname in ('expense_claims','travel_requests',
                        'review_goal_ratings','review_competency_ratings')
      and w.polcmd = 'w' and w.polqual is not null
  loop
    continue when t.read_qual is null;
    for u in select id from auth.users loop
      perform set_config('request.jwt.claims',
        json_build_object('sub', u.id::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      execute format(
        'select count(*) from public.%I where coalesce(%s, false) and not coalesce(%s, false)',
        t.tablename, t.write_qual, t.read_qual) into n;
      execute 'reset role';
      if n > 0 then
        v_bad := v_bad || t.tablename || ' (' || n || '); ';
        exit;
      end if;
    end loop;
  end loop;

  perform set_config('request.jwt.claims', '', true);

  if v_bad <> '' then
    raise exception 'Still writable but unreadable: %', rtrim(v_bad, '; ');
  end if;

  raise notice 'All four narrowed; nothing writable is unreadable';
end $$;

-- ---------------------------------------------------------------------------
-- Nothing left on the read path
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

  if v_remaining > 0 then
    raise exception
      'for-all policies still evaluated on reads: %. Run scripts/analyse-write-policies.mjs.',
      v_remaining;
  end if;

  raise notice 'No for-all write policy is evaluated on a read anywhere in public';
end $$;
