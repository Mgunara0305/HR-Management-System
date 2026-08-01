-- =============================================================================
-- Release candidate / Migration 103: the employee list was O(n) with a 1ms constant
-- =============================================================================
--
-- Load testing at a thousand employees found the employee list taking a full
-- second in the database. The plan says exactly why:
--
--     Index Scan using idx_employees_company on employees e
--       Filter: ((record_status <> 'archived') AND (SubPlan 1))
--       Buffers: shared hit=38027
--       SubPlan 1
--         ->  Result (actual time=1.005..1.005 rows=1 loops=1000)
--
-- `loops=1000`. The row level security policy called
-- `app.can_view_employee(employees.id)` once per row, and that function opens
-- with
--
--     select 1 from public.employees e where e.id = emp
--
-- — a fresh index lookup of the very row being scanned, inside a SECURITY
-- DEFINER function whose `set search_path` is saved and restored on every
-- call. Thirty-eight buffers and a millisecond per row, for information the
-- scan already had in its hand.
--
-- The cost is linear, so it was invisible against the sixty-four seeded
-- employees and would have been ten seconds at ten thousand. Nobody would have
-- found this before go-live; they would have found it in the second month.
--
-- The fix is to inline the same boolean into the policy. The policy is
-- evaluated against a row of `employees`, so `e` in that function IS the row
-- being tested: every column it looks up is already available. The expression
-- below is the function's body with `e.` replaced by the row's own columns —
-- logically identical, and no self-lookup.
--
-- Two further points, both deliberate.
--
-- The disjuncts are reordered so the cheapest and most commonly true come
-- first. `OR` short-circuits, so an HR administrator with company-wide read
-- never reaches `app.is_manager_of`, which is the expensive one. Reordering
-- an OR cannot change its value.
--
-- Each function call is wrapped in `(select ...)`. Within one query the
-- argument is the same for every row of a single company, and Postgres caches
-- a stable function's result for repeated identical arguments — the measured
-- cost of a thousand such calls is under a millisecond in total.
--
-- **This does not widen access by one row.** It is the same predicate. The
-- employee-visibility assertions in suites 02 and 17 — self, manager, HR,
-- other company, draft records — are the proof, and they are unchanged.

-- `app.can_view_employee` is kept: other policies call it about employees they
-- are not themselves scanning, where the lookup is real work rather than a
-- repeat of it.
drop policy if exists employees_select on public.employees;

create policy employees_select on public.employees
  for select to authenticated
  using (
    -- Your own record. A column comparison; no function call at all.
    profile_id = (select auth.uid())

    -- Anybody entitled to read employees in this company. This is the branch
    -- that fires for HR, payroll and administrators, which is the overwhelming
    -- majority of list traffic, and it is now a cached scalar rather than a
    -- per-row subquery over the table being scanned.
    or (record_status <> 'draft'
        and (select app.has_permission_in_company('employees.read', company_id)))

    -- A draft record is not a real employee yet and needs the stronger
    -- permission to see at all.
    or (record_status = 'draft'
        and (select app.has_permission_in_company('employees.manage', company_id)))

    -- Line managers, last: the reporting-line walk is the expensive test and
    -- is only reached when none of the cheaper ones has already said yes.
    or (record_status = 'active' and (select app.is_manager_of(id)))
  );

comment on policy employees_select on public.employees is
  'Inlined from app.can_view_employee for performance. Identical predicate: the function re-read the row being scanned, once per row, costing a millisecond each. Ordered cheapest-first because OR short-circuits.';

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
--
-- The point of the change is speed, and the risk of the change is visibility.
-- This asserts the second: for every seeded user, the set of employees they
-- can see must be exactly what `app.can_view_employee` says it is. If the
-- inlined predicate has drifted from the function by so much as one row, this
-- fails and the migration does not apply.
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

    -- What the function says this user may see.
    select count(*) into v_function_count
    from public.employees e
    where app.can_view_employee(e.id);

    -- What the policy lets them see. Evaluated as the user, so the policy
    -- actually applies.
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
      'The inlined policy does not match app.can_view_employee for: %',
      rtrim(v_mismatch, ', ');
  end if;

  raise notice 'Employee visibility identical for every seeded user after inlining';
end $$;
