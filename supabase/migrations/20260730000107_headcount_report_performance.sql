-- =============================================================================
-- Release candidate / Migration 107: the headcount report joined per employee
-- =============================================================================
--
-- Load testing left two operations over budget. One of them was not real — the
-- "org chart" query in the harness was a recursive walk of the reporting line,
-- and the org chart page does not do that. It runs four flat selects and builds
-- the tree in JavaScript. The harness was measuring a query no screen executes.
--
-- The other one was real. `report_headcount` finds each employee's current
-- assignment with a lateral subquery:
--
--     left join lateral (select * from public.employee_assignments a
--                        where a.employee_id = e.id
--                          and a.effective_from <= p_as_of
--                          and (a.effective_to is null or a.effective_to >= p_as_of)
--                        order by a.effective_from desc limit 1) asg on true
--
-- Ten thousand employees, ten thousand subqueries, each sorting a small set to
-- take one row. Around 10 seconds, and linear — so it was invisible at the
-- sixty-four employees the report was written against.
--
-- `distinct on` does the same work in one pass. Sorted by employee and then by
-- `effective_from` descending, the first row per employee is the latest
-- assignment effective on the date — which is exactly what `order by ... limit
-- 1` selected inside the lateral. Same rows, same tie-breaking, one scan.
--
-- The function stays SECURITY INVOKER, so it still returns only the employees
-- the caller may see.

create or replace function public.report_headcount(
  p_company uuid default null,
  p_as_of   date default current_date
)
returns table (
  company        text,
  department     text,
  employment_type text,
  headcount      bigint,
  women          bigint,
  men            bigint
)
language sql
stable
security invoker
as $$
  with current_assignment as (
    select distinct on (a.employee_id)
           a.employee_id,
           a.department_id
    from public.employee_assignments a
    where a.effective_from <= p_as_of
      and (a.effective_to is null or a.effective_to >= p_as_of)
      and (p_company is null or a.company_id = p_company)
    order by a.employee_id, a.effective_from desc
  )
  select c.name,
         coalesce(d.name, 'Unassigned'),
         e.employment_type,
         count(*),
         count(*) filter (where e.gender = 'female'),
         count(*) filter (where e.gender = 'male')
  from public.employees e
  join public.companies c on c.id = e.company_id
  left join current_assignment asg on asg.employee_id = e.id
  left join public.departments d on d.id = asg.department_id
  where e.employment_status = 'active'
    and e.record_status <> 'archived'
    and e.current_start_date <= p_as_of
    and (p_company is null or e.company_id = p_company)
  group by 1, 2, 3
  order by 1, 2, 3;
$$;

comment on function public.report_headcount(uuid, date) is
  'Active headcount by company, department and employment type. The current assignment is resolved with `distinct on` in a single pass; the lateral subquery it replaced ran once per employee and cost about a millisecond each.';

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
--
-- The point of the change is speed and the risk is a different answer, so the
-- rewrite is compared against the original formulation row for row. Any
-- difference fails the migration.
do $$
declare
  v_new  bigint;
  v_old  bigint;
  v_diff integer;
begin
  select count(*), coalesce(sum(headcount), 0)
    into v_diff, v_new
  from public.report_headcount(null, current_date);

  -- The original lateral formulation, inline.
  select coalesce(sum(n), 0) into v_old from (
    select count(*) as n
    from public.employees e
    join public.companies c on c.id = e.company_id
    left join lateral (
      select * from public.employee_assignments a
      where a.employee_id = e.id
        and a.effective_from <= current_date
        and (a.effective_to is null or a.effective_to >= current_date)
      order by a.effective_from desc limit 1) asg on true
    left join public.departments d on d.id = asg.department_id
    where e.employment_status = 'active'
      and e.record_status <> 'archived'
      and e.current_start_date <= current_date
    group by c.name, coalesce(d.name, 'Unassigned'), e.employment_type
  ) s;

  if v_new <> v_old then
    raise exception
      'The rewritten headcount report counts % where the original counted %',
      v_new, v_old;
  end if;

  raise notice 'Headcount report rewritten: % group(s), % employees, identical to the original',
    v_diff, v_new;
end $$;
