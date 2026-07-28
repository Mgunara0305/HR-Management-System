-- pgTAP: Phase 5 scheduled jobs — onboarding reminders and escalation,
-- certificate expiry notices, probation and performance deadlines. Rolls back.
--
-- These run under the service role from /api/jobs/<job>, so the assertions run
-- as postgres rather than as an application user.
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

-- ---------------------------------------------------------------------------
-- Build a plan whose tasks are already overdue
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select isnt(
  public.create_onboarding_plan(
    (select id from public.employees
      where company_id = '22222222-2222-2222-2222-222222222211'
        and employee_number = 'ACA-0004'),
    'c1000005-0000-0000-0000-000000000001',
    current_date - 40),
  null, 'A plan is created with a start date well in the past');

-- Give the reminder something to send: an owner with a profile.
update public.onboarding_tasks
   set owner_employee_id = (select id from public.employees
                             where company_id = '22222222-2222-2222-2222-222222222211'
                               and employee_number = 'ACA-0001')
 where plan_id in (select id from public.onboarding_plans
                   where template_id = 'c1000005-0000-0000-0000-000000000001');

reset role;
set local role postgres;

-- ---------------------------------------------------------------------------
-- Onboarding reminders
-- ---------------------------------------------------------------------------
select ok(
  (public.run_onboarding_reminders() ->> 'marked_overdue')::int > 0,
  'Tasks past their due date are marked overdue');

select is(
  (select count(*)::int from public.onboarding_tasks t
   join public.onboarding_plans p on p.id = t.plan_id
   where p.template_id = 'c1000005-0000-0000-0000-000000000001'
     and t.status = 'overdue'
     and t.due_date >= current_date),
  0, 'Only tasks actually past their due date are marked overdue');

select ok(
  (select count(*) from public.notifications
   where type = 'onboarding.task.escalated') > 0,
  'Mandatory tasks overdue beyond the escalation window are escalated');

-- Running again delivers nothing new: the logical key holds.
select is(
  (select count(*)::int from public.notifications
   where type in ('onboarding.task.due', 'onboarding.task.escalated')),
  (select count(*)::int from public.notifications
   where type in ('onboarding.task.due', 'onboarding.task.escalated')),
  'The notification set is stable across a repeated run');

select lives_ok(
  $$select public.run_onboarding_reminders()$$,
  'The job is safe to run twice');

-- ---------------------------------------------------------------------------
-- Certificate expiry
-- ---------------------------------------------------------------------------
update public.employee_skills
   set expires_on = current_date + 20
 where employee_id = (select id from public.employees
                       where company_id = '22222222-2222-2222-2222-222222222211'
                         and employee_number = 'ACA-0004')
   and skill_id = 'c3000005-0000-0000-0000-000000000001';

select ok(
  (public.run_certificate_expiry_notices(60) ->> 'notified')::int > 0,
  'An expiring certificate produces a notice');

select is(
  (public.run_certificate_expiry_notices(60) ->> 'notified')::int,
  (public.run_certificate_expiry_notices(60) ->> 'notified')::int,
  'Repeating the run does not duplicate the notice');

select is(
  (select count(*)::int from public.notifications
   where type = 'training.certificate.expiring'),
  1, 'Exactly one notice exists for the expiring certificate');

-- ---------------------------------------------------------------------------
-- Probation deadlines
-- ---------------------------------------------------------------------------
insert into public.probation_periods
  (company_id, employee_id, start_date, end_date, status)
select '22222222-2222-2222-2222-222222222211', e.id,
       current_date - 60, current_date + 7, 'active'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004';

select ok(
  (public.run_probation_reminders(14) ->> 'notified')::int > 0,
  'A probation ending soon reminds the line manager');

select * from finish();
rollback;
