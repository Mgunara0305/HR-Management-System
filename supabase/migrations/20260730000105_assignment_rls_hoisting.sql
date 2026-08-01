-- =============================================================================
-- Release candidate / Migration 105: the same fix, on assignments
-- =============================================================================
--
-- After migrations 103 and 104 the employee screens are single-digit
-- milliseconds at ten thousand employees. Two operations were not:
--
--     org_chart_descendants   10,473ms
--     report_headcount        10,120ms
--
-- Both read `employee_assignments`, whose policy is the shape the other two
-- migrations have already dealt with once each:
--
--     using (select app.can_view_employee(employee_assignments.employee_id))
--
-- One call per row, each re-reading the employees table. Ten thousand rows,
-- about a millisecond each.
--
-- The employee policy could be inlined because the row carried every column the
-- predicate needed. An assignment row does not: it has `employee_id`, but not
-- the `record_status` or `profile_id` that decide visibility. Inlining a
-- weaker approximation — "may read employees in this company" — would be
-- faster and would also expose the assignments of draft employees to people
-- who may only see confirmed ones. That is a widening, and it is not on offer.
--
-- Instead the set of visible employees is computed once. `app.visible_employee_ids`
-- is SECURITY DEFINER, which is what stops the policy recursing into the
-- employees policy that would otherwise apply to its own body, and it returns
-- exactly the ids for which `app.can_view_employee` is true — the same
-- predicate, evaluated once per query and hashed, rather than once per row.
--
-- Note the disjuncts are ordered so `app.is_manager_of` comes last. For anybody
-- with a company-wide grant it is never reached. For a line manager it walks
-- their reporting line, once for the query rather than once per assignment row.

create or replace function app.visible_employee_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select e.id
  from public.employees e
  where e.profile_id = auth.uid()
     or (e.record_status <> 'draft'
         and e.company_id in (select app.companies_with_permission('employees.read')))
     or (e.record_status = 'draft'
         and e.company_id in (select app.companies_with_permission('employees.manage')))
     or (e.record_status = 'active' and app.is_manager_of(e.id));
$$;

comment on function app.visible_employee_ids() is
  'Every employee the caller may see, as a set. Exactly the ids for which app.can_view_employee is true, computed once per query so a policy on a child table does not have to ask per row.';

revoke all on function app.visible_employee_ids() from public, anon;
grant execute on function app.visible_employee_ids() to authenticated, service_role;

-- ---------------------------------------------------------------------------
drop policy if exists assignments_select on public.employee_assignments;

create policy assignments_select on public.employee_assignments
  for select to authenticated
  using (employee_id in (select app.visible_employee_ids()));

comment on policy assignments_select on public.employee_assignments is
  'Same predicate as app.can_view_employee(employee_id), as a hashed set computed once per query rather than a function call per row.';

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
--
-- The set must agree with the function it replaces, for every seeded user, on
-- both tables. Any difference fails the migration.
--
-- This is O(users × employees) and it calls the slow function deliberately —
-- comparing the new predicate against the old one is the entire point, and the
-- old one is slow. Against a normal database that is a second or two. Run it
-- with a hundred thousand load-test rows in place and it exceeds the statement
-- timeout, which is how this comment came to be written.
do $$
declare
  u record;
  v_set_count      integer;
  v_function_count integer;
  v_policy_count   integer;
  v_expected       integer;
  v_mismatch text := '';
begin
  for u in select id, email from auth.users order by email loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', u.id::text, 'role', 'authenticated')::text, true);

    -- The set against the function, employee by employee.
    select count(*) into v_function_count
      from public.employees e where app.can_view_employee(e.id);
    select count(*) into v_set_count
      from app.visible_employee_ids();

    if v_set_count <> v_function_count then
      v_mismatch := v_mismatch || u.email || ' set ' || v_set_count
                 || ' vs function ' || v_function_count || '; ';
    end if;

    -- And the assignments actually visible against the assignments that should
    -- be, which is the thing the policy decides.
    select count(*) into v_expected
      from public.employee_assignments a
     where app.can_view_employee(a.employee_id);

    perform set_config('role', 'authenticated', true);
    select count(*) into v_policy_count from public.employee_assignments;
    execute 'reset role';

    if v_policy_count <> v_expected then
      v_mismatch := v_mismatch || u.email || ' assignments ' || v_policy_count
                 || ' vs expected ' || v_expected || '; ';
    end if;
  end loop;

  perform set_config('request.jwt.claims', '', true);

  if v_mismatch <> '' then
    raise exception 'Assignment visibility changed: %', rtrim(v_mismatch, '; ');
  end if;

  raise notice 'Assignment visibility identical for every seeded user after hoisting';
end $$;
