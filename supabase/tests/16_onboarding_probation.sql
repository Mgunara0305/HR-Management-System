-- pgTAP: Phase 5 onboarding and probation — plan generation from a template,
-- task dependencies and their release, evidence requirements, and probation
-- decisions. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(18);

set local role authenticated;
-- Rudo Chikafu holds onboarding.manage for Acacia.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Template dependencies cannot form loops or cross templates
-- ---------------------------------------------------------------------------
select throws_ok(
  $$update public.onboarding_template_tasks
      set depends_on_task_id = id
    where id = 'c2000005-0000-0000-0000-000000000001'$$,
  '22000', 'A task cannot depend on itself', 'A task cannot depend on itself');

select throws_ok(
  $$update public.onboarding_template_tasks
      set depends_on_task_id = 'c2000005-0000-0000-0000-000000000003'
    where id = 'c2000005-0000-0000-0000-000000000001'$$,
  '22000', 'That dependency would create a loop',
  'A circular dependency is refused');

-- ---------------------------------------------------------------------------
-- Building a plan from the template
-- ---------------------------------------------------------------------------
select isnt(
  public.create_onboarding_plan(
    (select id from public.employees
      where company_id = '22222222-2222-2222-2222-222222222211'
        and employee_number = 'ACA-0004'),
    'c1000005-0000-0000-0000-000000000001',
    '2026-09-01'),
  null, 'A plan is created from the template');

select is(
  (select count(*)::int from public.onboarding_tasks t
   join public.onboarding_plans p on p.id = t.plan_id
   where p.template_id = 'c1000005-0000-0000-0000-000000000001'),
  6, 'Every template task becomes a plan task');

select is(
  (select count(*)::int from public.onboarding_tasks t
   join public.onboarding_plans p on p.id = t.plan_id
   where p.template_id = 'c1000005-0000-0000-0000-000000000001'
     and t.status = 'blocked'),
  2, 'Tasks with a predecessor start blocked');

-- Due dates come from the template's offsets against the start date.
select is(
  (select t.due_date from public.onboarding_tasks t
   join public.onboarding_plans p on p.id = t.plan_id
   where p.template_id = 'c1000005-0000-0000-0000-000000000001'
     and t.code = 'INDUCT'),
  '2026-09-06'::date, 'Due dates are derived from the template offsets');

select is(
  (select count(*)::int from public.onboarding_tasks t
   join public.onboarding_plans p on p.id = t.plan_id
   where p.template_id = 'c1000005-0000-0000-0000-000000000001'
     and t.depends_on_task_id is not null),
  2, 'Dependencies are carried across to the plan');

-- One live plan per employee.
select throws_ok(
  $$select public.create_onboarding_plan(
      (select id from public.employees
        where company_id = '22222222-2222-2222-2222-222222222211'
          and employee_number = 'ACA-0004'),
      'c1000005-0000-0000-0000-000000000001', '2026-10-01')$$,
  '22000', 'This employee already has an onboarding plan',
  'An employee cannot have two onboarding plans');

-- ---------------------------------------------------------------------------
-- Task rules
-- ---------------------------------------------------------------------------
-- CONTRACT requires evidence.
select throws_ok(
  $$update public.onboarding_tasks set status = 'completed'
    where code = 'CONTRACT'
      and plan_id in (select id from public.onboarding_plans
                      where template_id = 'c1000005-0000-0000-0000-000000000001')$$,
  '22000', 'This task requires evidence before it can be completed.',
  'A task requiring evidence cannot be completed without it');

-- PAYROLL waits on CONTRACT.
select throws_ok(
  $$update public.onboarding_tasks set status = 'completed'
    where code = 'PAYROLL'
      and plan_id in (select id from public.onboarding_plans
                      where template_id = 'c1000005-0000-0000-0000-000000000001')$$,
  '22000', null, 'A task cannot be completed before its predecessor');

select throws_ok(
  $$update public.onboarding_tasks set status = 'waived', waiver_reason = 'no'
    where code = 'BUDDY'
      and plan_id in (select id from public.onboarding_plans
                      where template_id = 'c1000005-0000-0000-0000-000000000001')$$,
  '22000', 'Waiving a task requires a reason', 'Waiving a task requires a reason');

-- Waive CONTRACT with a reason, which should release PAYROLL.
update public.onboarding_tasks
   set status = 'waived',
       waiver_reason = 'Contract signed on paper and filed by the branch manager'
 where code = 'CONTRACT'
   and plan_id in (select id from public.onboarding_plans
                   where template_id = 'c1000005-0000-0000-0000-000000000001');

select is(
  (select t.status from public.onboarding_tasks t
   join public.onboarding_plans p on p.id = t.plan_id
   where p.template_id = 'c1000005-0000-0000-0000-000000000001' and t.code = 'PAYROLL'),
  'pending', 'Settling a predecessor releases the task waiting on it');

select lives_ok(
  $$update public.onboarding_tasks set status = 'completed'
    where code = 'PAYROLL'
      and plan_id in (select id from public.onboarding_plans
                      where template_id = 'c1000005-0000-0000-0000-000000000001')$$,
  'A released task can then be completed');

-- Reopening the predecessor blocks the dependent again.
update public.onboarding_tasks set status = 'pending', waiver_reason = null
 where code = 'CONTRACT'
   and plan_id in (select id from public.onboarding_plans
                   where template_id = 'c1000005-0000-0000-0000-000000000001');

select is(
  (select t.status from public.onboarding_tasks t
   join public.onboarding_plans p on p.id = t.plan_id
   where p.template_id = 'c1000005-0000-0000-0000-000000000001' and t.code = 'SYSTEMS'),
  'blocked', 'A dependent of an unsettled predecessor stays blocked');

-- ---------------------------------------------------------------------------
-- Probation
-- ---------------------------------------------------------------------------
insert into public.probation_periods
  (id, company_id, employee_id, start_date, end_date, status)
select 'd5000005-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', e.id,
       '2026-09-01', '2026-11-30', 'active'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004';

insert into public.probation_objectives (probation_id, title, measure, status)
values ('d5000005-0000-0000-0000-000000000001', 'Reach till accuracy standard',
        'No variance above tolerance in the final month', 'open');

select throws_ok(
  $$select public.decide_probation('d5000005-0000-0000-0000-000000000001',
      'confirm', 'Performing well across the period')$$,
  '22000', null, 'An unassessed objective prevents a probation decision');

update public.probation_objectives set status = 'met'
 where probation_id = 'd5000005-0000-0000-0000-000000000001';

select throws_ok(
  $$select public.decide_probation('d5000005-0000-0000-0000-000000000001',
      'confirm', 'ok')$$,
  '22000', null, 'A probation decision must record its reasoning');

select is(
  public.decide_probation('d5000005-0000-0000-0000-000000000001',
    'confirm', 'All objectives met and sustained through the period.'),
  'confirmed', 'A reasoned decision on assessed objectives confirms probation');

select is(
  (select employment_status from public.employees e
   where e.company_id = '22222222-2222-2222-2222-222222222211'
     and e.employee_number = 'ACA-0004'),
  'active', 'Confirming probation moves the employee to active');

select * from finish();
rollback;
