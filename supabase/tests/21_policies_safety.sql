-- pgTAP: Phase 6 policies and health and safety — version immutability,
-- acknowledgement tracking, incident closure discipline, PPE defaults and
-- statistics. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(25);

set local role authenticated;
-- Rudo Chikafu holds policies.manage and safety.investigate for Acacia.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Policy versions
-- ---------------------------------------------------------------------------
select throws_ok(
  $$update public.policy_versions set body = 'quietly changed'
    where id = 'e2000006-0000-0000-0000-000000000001'$$,
  '42501', null, 'A published policy version cannot be edited');

select lives_ok(
  $$update public.policy_versions set summary_of_changes = 'Clarified wording'
    where id = 'e2000006-0000-0000-0000-000000000001'$$,
  'Editorial fields on a published version remain editable');

-- Publishing requires approval by someone.
insert into public.policy_versions
  (id, policy_id, version_number, body, effective_from, status)
values ('f6000006-0000-0000-0000-000000000001',
        'e1000006-0000-0000-0000-000000000001', 2,
        'Updated code of conduct with a section on social media.',
        current_date + 30, 'draft');

select throws_ok(
  $$select public.publish_policy_version('f6000006-0000-0000-0000-000000000001')$$,
  '22000', 'A policy version must be approved before it is published',
  'An unapproved version cannot be published');

update public.policy_versions
   set approved_by = '11111111-1111-1111-1111-111111111101', approved_at = now()
 where id = 'f6000006-0000-0000-0000-000000000001';

select ok(
  public.publish_policy_version('f6000006-0000-0000-0000-000000000001') > 0,
  'Publishing an approved version notifies its audience');

select is(
  (select status from public.policy_versions
   where id = 'e2000006-0000-0000-0000-000000000001'),
  'superseded', 'Publishing a new version supersedes the previous one');

select is(
  (select effective_to from public.policy_versions
   where id = 'e2000006-0000-0000-0000-000000000001'),
  (current_date + 29)::date,
  'The superseded version closes the day before the new one takes effect');

-- ---------------------------------------------------------------------------
-- Acknowledgements
-- ---------------------------------------------------------------------------
-- ACA-0002 has acknowledged nothing yet, so both safety and speak-up policies
-- plus the new code of conduct should be outstanding for them.
select ok(
  (select count(*) from public.outstanding_policy_acknowledgements(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0002'))) >= 3,
  'Unacknowledged published policies appear as outstanding');

select is(
  (select count(*)::int from public.outstanding_policy_acknowledgements(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0001'))
   where policy_code = 'CONDUCT' and version_number = 1),
  0, 'A policy already acknowledged is not outstanding');

-- An employee records their own acknowledgement.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select lives_ok(
  $$insert into public.policy_acknowledgements
      (company_id, version_id, employee_id, method)
    select '22222222-2222-2222-2222-222222222211',
           'e2000006-0000-0000-0000-000000000002', e.id, 'in_app'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0004'$$,
  'An employee can record their own acknowledgement');

select is(
  (select count(*)::int from public.outstanding_policy_acknowledgements(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0004'))
   where policy_code = 'HS'),
  0, 'Acknowledging a policy removes it from the outstanding list');

-- Acknowledgements carry no UPDATE or DELETE policy, so an attempt is filtered
-- to zero rows before the append-only trigger is reached. Assert the outcome.
update public.policy_acknowledgements
   set acknowledged_at = now() - interval '30 days'
 where version_id = 'e2000006-0000-0000-0000-000000000002';

select ok(
  (select acknowledged_at > now() - interval '1 hour'
   from public.policy_acknowledgements
   where version_id = 'e2000006-0000-0000-0000-000000000002'),
  'An acknowledgement cannot be back-dated after the fact');

delete from public.policy_acknowledgements
 where version_id = 'e2000006-0000-0000-0000-000000000002';

select is(
  (select count(*)::int from public.policy_acknowledgements
   where version_id = 'e2000006-0000-0000-0000-000000000002'),
  1, 'An acknowledgement cannot be withdrawn by deleting it');

select throws_ok(
  $$insert into public.policy_acknowledgements
      (company_id, version_id, employee_id, method)
    select '22222222-2222-2222-2222-222222222211',
           'e2000006-0000-0000-0000-000000000002', e.id, 'in_app'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0004'$$,
  '23505', null, 'The same version cannot be acknowledged twice');

-- ---------------------------------------------------------------------------
-- Health and safety
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select throws_ok(
  $$update public.hse_incidents set status = 'closed'
    where id = 'ea000006-0000-0000-0000-000000000001'$$,
  '22000', null,
  'An incident cannot be closed while corrective actions are outstanding');

update public.hse_actions
   set status = 'completed', completed_on = current_date
 where incident_id = 'ea000006-0000-0000-0000-000000000001';

select lives_ok(
  $$update public.hse_incidents set status = 'closed'
    where id = 'ea000006-0000-0000-0000-000000000001'$$,
  'An incident closes once its actions are complete');

select ok(
  (select closed_at is not null from public.hse_incidents
   where id = 'ea000006-0000-0000-0000-000000000001'),
  'Closing an incident records when it was closed');

-- PPE replacement dates come from the PPE type.
select lives_ok(
  $$insert into public.ppe_issues (company_id, employee_id, ppe_type_id, issued_on)
    select '22222222-2222-2222-2222-222222222211', e.id,
           'e9000006-0000-0000-0000-000000000002', current_date
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0002'$$,
  'PPE can be issued');

select is(
  (select p.replacement_due from public.ppe_issues p
   join public.employees e on e.id = p.employee_id
   where e.employee_number = 'ACA-0002'
     and p.ppe_type_id = 'e9000006-0000-0000-0000-000000000002'),
  (current_date + interval '24 months')::date,
  'The replacement date is taken from the PPE type');

-- ---------------------------------------------------------------------------
-- Statistics are computed, and carry their caveats
-- ---------------------------------------------------------------------------
select is(
  (select value from public.hse_statistics(
     '22222222-2222-2222-2222-222222222211', '2026-01-01', '2026-12-31')
   where measure = 'Incidents reported'),
  2::numeric, 'Both the injury and the near miss are counted');

select is(
  (select value from public.hse_statistics(
     '22222222-2222-2222-2222-222222222211', '2026-01-01', '2026-12-31')
   where measure = 'Near misses'),
  1::numeric, 'The near miss is counted separately');

select is(
  (select value from public.hse_statistics(
     '22222222-2222-2222-2222-222222222211', '2026-01-01', '2026-12-31')
   where measure = 'Lost-time injuries'),
  0::numeric, 'An injury with no days lost is not a lost-time injury');

select isnt(
  (select note from public.hse_statistics(
     '22222222-2222-2222-2222-222222222211', '2026-01-01', '2026-12-31')
   where measure = 'Near misses'),
  null, 'The near-miss figure carries its interpretation note');

select isnt(
  (select note from public.hse_statistics(
     '22222222-2222-2222-2222-222222222211', '2026-01-01', '2026-12-31')
   where measure = 'Lost-time injury frequency rate'),
  null, 'The frequency rate warns that small numbers are indicative only');

-- ---------------------------------------------------------------------------
-- The reminder job
-- ---------------------------------------------------------------------------
reset role;
set local role postgres;

insert into public.hse_actions
  (company_id, incident_id, action, owner_employee_id, due_date, status)
select '22222222-2222-2222-2222-222222222211',
       'ea000006-0000-0000-0000-000000000002',
       'Clear the fire exit and brief the shift on keeping it clear.',
       e.id, current_date - 3, 'open'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002';   -- has a linked profile to notify

select ok(
  (public.run_hse_reminders() ->> 'marked_overdue')::int > 0,
  'The reminder job marks actions past their due date as overdue');

select ok(
  (select count(*) from public.notifications
   where type = 'safety.action.overdue') > 0,
  'The owner of an overdue safety action is chased');

select * from finish();
rollback;
