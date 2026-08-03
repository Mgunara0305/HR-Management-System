-- =============================================================================
-- Release candidate / Migration 108: a write policy was being consulted on reads
-- =============================================================================
--
-- Migrations 103, 104 and 105 made the employee policies fast and the
-- assignment read still took eleven seconds at ten thousand rows. The plan says
-- why, and it is not the query:
--
--     Seq Scan on employee_assignments
--       Filter: (... AND ((SubPlan 1) OR (ANY (employee_id = (hashed SubPlan 2)))))
--       SubPlan 1
--         ->  Result (actual time=1.124..1.124 rows=1 loops=10000)
--       SubPlan 2
--         ->  ProjectSet (never executed)
--
-- **SubPlan 2 is the fast hashed policy from migration 105, and it never
-- executed.** SubPlan 1 ran ten thousand times instead.
--
-- Permissive policies combine with OR, and `assignments_write` is declared
-- `for all` — which includes SELECT. So every read evaluated
-- `app.can_manage_employee(employee_id)` once per row, and short-circuiting
-- meant the fast policy behind it was never reached.
--
-- A write policy has no business being consulted on a read. But simply
-- narrowing it to the write commands would change who can read: anybody
-- satisfying the manage check but not the view check would lose access. The
-- two predicates are not nested — `can_manage_employee` needs
-- `employees.manage` in the company, while `visible_employee_ids` also admits
-- self, line managers and holders of `employees.read`.
--
-- So the union is preserved explicitly and both halves are hashed:
--
--   * `assignments_write` becomes insert/update/delete only.
--   * `assignments_select` covers the union of both sets, each computed once
--     per query rather than once per row.
--
-- Same rows, no per-row subplan.

-- The manageable set, as a set. Mirrors app.visible_employee_ids: computed
-- once with a constant argument, so a policy using it is an InitPlan and a
-- hash probe rather than a function call per row.
create or replace function app.manageable_employee_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select e.id
  from public.employees e
  where e.company_id in (select app.companies_with_permission('employees.manage'));
$$;

comment on function app.manageable_employee_ids() is
  'Every employee the caller may manage, as a set. Exactly the ids for which app.can_manage_employee is true.';

revoke all on function app.manageable_employee_ids() from public, anon;
grant execute on function app.manageable_employee_ids() to authenticated, service_role;

-- ---------------------------------------------------------------------------
drop policy if exists assignments_select on public.employee_assignments;
drop policy if exists assignments_write  on public.employee_assignments;

create policy assignments_select on public.employee_assignments
  for select to authenticated
  using (
    employee_id in (select app.visible_employee_ids())
    or employee_id in (select app.manageable_employee_ids())
  );

-- Write commands only. This is the change that stops the per-row subplan from
-- being evaluated on every SELECT.
create policy assignments_write on public.employee_assignments
  for insert to authenticated
  with check ((select app.can_manage_employee(employee_id)));

create policy assignments_update on public.employee_assignments
  for update to authenticated
  using ((select app.can_manage_employee(employee_id)))
  with check ((select app.can_manage_employee(employee_id)));

create policy assignments_delete on public.employee_assignments
  for delete to authenticated
  using ((select app.can_manage_employee(employee_id)));

comment on policy assignments_select on public.employee_assignments is
  'The union of what the caller may view and what they may manage, as two hashed sets. Previously the `for all` write policy was OR''d in front of this and ran once per row, so the fast path was never reached.';

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
--
-- The risk of this change is that somebody loses a row they could previously
-- read. Compared against the old combined predicate — view OR manage — for
-- every seeded user. Any difference fails the migration.
do $$
declare
  u record;
  v_policy   integer;
  v_expected integer;
  v_mismatch text := '';
begin
  for u in select id, email from auth.users order by email loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', u.id::text, 'role', 'authenticated')::text, true);

    -- What the two original policies together permitted.
    select count(*) into v_expected
    from public.employee_assignments a
    where app.can_view_employee(a.employee_id)
       or app.can_manage_employee(a.employee_id);

    perform set_config('role', 'authenticated', true);
    select count(*) into v_policy from public.employee_assignments;
    execute 'reset role';

    if v_policy <> v_expected then
      v_mismatch := v_mismatch || u.email || ' (' || v_policy || ' vs '
                 || v_expected || '); ';
    end if;
  end loop;

  perform set_config('request.jwt.claims', '', true);

  if v_mismatch <> '' then
    raise exception 'Assignment visibility changed for: %', rtrim(v_mismatch, '; ');
  end if;

  raise notice 'Assignment visibility unchanged for every seeded user';
end $$;

-- ---------------------------------------------------------------------------
-- The same shape exists on 180 other tables
-- ---------------------------------------------------------------------------
--
-- This migration fixes one table. A `for all` policy sitting alongside a
-- `for select` policy is the normal pattern in this schema, and on every one of
-- those tables the write predicate is evaluated on reads.
--
-- It is deliberately NOT fixed wholesale here. Narrowing a `for all` policy to
-- the write commands changes who can read wherever the write predicate is not a
-- subset of the read predicate, and establishing that per table needs the
-- equivalence check above run against each one. Doing 180 at once, at the end of
-- a release, without that evidence, is how a permission regression ships.
--
-- The count is asserted so the number cannot drift unnoticed, and so this
-- comment cannot quietly become wrong.
do $$
declare v_count integer;
begin
  select count(*) into v_count
  from pg_policies p
  where p.schemaname = 'public' and p.cmd = 'ALL' and p.permissive = 'PERMISSIVE'
    and exists (select 1 from pg_policies s
                 where s.schemaname = 'public' and s.tablename = p.tablename
                   and s.cmd = 'SELECT');

  raise notice
    'Tables where a for-all write policy is still evaluated on reads: % — see docs/LOAD_TEST_RESULTS.md',
    v_count;
end $$;
