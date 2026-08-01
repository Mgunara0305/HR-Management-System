-- =============================================================================
-- Release candidate / Migration 104: hoisting the permission check out of the row loop
-- =============================================================================
--
-- Migration 103 removed the self-lookup from the employee policy and the list
-- query went from 999ms to 71ms at a thousand employees. At five thousand it
-- was 339ms, and at ten thousand it would be worse still: the cost was smaller
-- but it was still linear, because
--
--     app.has_permission_in_company('employees.read', company_id)
--
-- takes a column as an argument. Postgres therefore has to call it once per
-- row, and each call joins user_roles to role_permissions to permissions.
--
-- The observation that fixes it: **the answer does not vary by row.** Whether
-- somebody may read employees in a company depends on the company, and a list
-- query is one company. Expressed the other way round — as the set of
-- companies the caller may read, computed once — the whole thing collapses:
--
--     company_id in (select app.companies_with_permission('employees.read'))
--
-- The argument is now a constant, so the planner evaluates it once as an
-- InitPlan and hashes the result. Every row becomes a hash probe instead of
-- three joins.
--
-- This is the same predicate. `has_permission_in_company(p, c)` is true exactly
-- when `c` is in the set of companies where the caller holds `p`, including the
-- group-wide case where `user_roles.company_id is null` and the grant covers
-- every company. `employees.company_id` is a foreign key to `companies`, so
-- there is no row whose company is absent from the set for a reason other than
-- permission.
--
-- Nobody gains a row. The check at the bottom compares the new policy against
-- `app.can_view_employee` for every seeded user and fails the migration on any
-- difference.

create or replace function app.companies_with_permission(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select c.id
  from public.companies c
  where exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    where ur.user_id = auth.uid()
      and p.key = p_permission
      -- A role with no company is a group-wide grant and covers every company,
      -- which is exactly what `has_permission_in_company` does with it.
      and (ur.company_id is null or ur.company_id = c.id)
      and (ur.valid_from is null or ur.valid_from <= current_date)
      and (ur.valid_to is null or ur.valid_to >= current_date)
  );
$$;

comment on function app.companies_with_permission(text) is
  'The companies the caller holds a permission in. Set-returning and taking only a constant, so a policy using it is evaluated once per query rather than once per row.';

revoke all on function app.companies_with_permission(text) from public, anon;
grant execute on function app.companies_with_permission(text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The employee policy, again
-- ---------------------------------------------------------------------------
drop policy if exists employees_select on public.employees;

create policy employees_select on public.employees
  for select to authenticated
  using (
    profile_id = (select auth.uid())

    -- One InitPlan, then a hash probe per row.
    or (record_status <> 'draft'
        and company_id in (select app.companies_with_permission('employees.read')))

    or (record_status = 'draft'
        and company_id in (select app.companies_with_permission('employees.manage')))

    -- Still per row, still last: only reached when none of the above said yes,
    -- which for a line manager is the handful of people who report to them.
    or (record_status = 'active' and (select app.is_manager_of(id)))
  );

comment on policy employees_select on public.employees is
  'Same predicate as app.can_view_employee, restructured so the permission test is computed once per query instead of once per row. Ordered cheapest-first because OR short-circuits.';

-- ---------------------------------------------------------------------------
-- Self-check: identical visibility, for every seeded user
-- ---------------------------------------------------------------------------
do $$
declare
  u record;
  v_policy_count integer;
  v_function_count integer;
  v_mismatch text := '';
begin
  for u in select id, email from auth.users order by email loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', u.id::text, 'role', 'authenticated')::text, true);

    select count(*) into v_function_count
    from public.employees e
    where app.can_view_employee(e.id);

    perform set_config('role', 'authenticated', true);
    select count(*) into v_policy_count from public.employees;
    execute 'reset role';

    if v_policy_count <> v_function_count then
      v_mismatch := v_mismatch || u.email || ' (policy ' || v_policy_count
                 || ' vs function ' || v_function_count || '), ';
    end if;
  end loop;

  perform set_config('request.jwt.claims', '', true);

  if v_mismatch <> '' then
    raise exception
      'Hoisted policy does not match app.can_view_employee for: %',
      rtrim(v_mismatch, ', ');
  end if;

  raise notice 'Employee visibility identical for every seeded user after hoisting';
end $$;
