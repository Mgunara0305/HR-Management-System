-- pgTAP: Phase 5 training and succession — skill gap analysis against role
-- requirements, session capacity, training results feeding the skills matrix,
-- and the recorded-judgement model for retention. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(17);

set local role authenticated;
-- Rudo Chikafu holds training.manage for Acacia.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- TRN-001: a gap is the difference between two recorded facts
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.analyse_skill_gaps(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0004'))),
  4, 'Every requirement of the role appears in the gap analysis');

select is(
  (select gap from public.analyse_skill_gaps(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0004'))
   where skill_name = 'Stock handling'),
  2::numeric, 'A shortfall is the required level minus the recorded level');

select is(
  (select status from public.analyse_skill_gaps(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0004'))
   where skill_name = 'Till operation'),
  'met', 'A skill at the required level reports as met');

select is(
  (select status from public.analyse_skill_gaps(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0004'))
   where skill_name = 'First aid'),
  'missing', 'A requirement with no record at all reports as missing');

-- An expired certificate is not the same as a missing skill.
update public.employee_skills
   set expires_on = current_date - 1
 where skill_id = 'c3000005-0000-0000-0000-000000000001'
   and employee_id = (select id from public.employees
                       where company_id = '22222222-2222-2222-2222-222222222211'
                         and employee_number = 'ACA-0004');

select is(
  (select status from public.analyse_skill_gaps(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0004'))
   where skill_name = 'Till operation'),
  'expired', 'A lapsed certificate reports as expired, not as met');

-- ---------------------------------------------------------------------------
-- The Phase 2 talent tab and Phase 5 training share one skills model
-- ---------------------------------------------------------------------------
select has_column('public', 'employee_skills', 'years_experience',
  'The Phase 2 years_experience column survives the reconciliation');

select has_column('public', 'employee_skills', 'current_level',
  'Proficiency is recorded as current_level on the skill''s scale');

select ok(
  (select count(*) from public.skills where company_id is null) >= 10,
  'The group-wide Phase 2 skills catalogue is intact');

-- company_id is filled from the employee when a caller omits it, so the
-- Phase 2 call sites keep working.
insert into public.employee_skills (employee_id, skill_id, current_level)
select e.id, 'c3000005-0000-0000-0000-000000000003', 2
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002';

select is(
  (select es.company_id from public.employee_skills es
   join public.employees e on e.id = es.employee_id
   where e.employee_number = 'ACA-0002'
     and es.skill_id = 'c3000005-0000-0000-0000-000000000003'),
  '22222222-2222-2222-2222-222222222211'::uuid,
  'The company is derived from the employee when not supplied');

-- ---------------------------------------------------------------------------
-- Sessions
-- ---------------------------------------------------------------------------
-- The seeded session has two places and one confirmed enrolment.
select lives_ok(
  $$insert into public.training_enrolments (session_id, employee_id, status)
    select 'c7000005-0000-0000-0000-000000000001', e.id, 'confirmed'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0002'$$,
  'The second place on the session can be taken');

select throws_ok(
  $$insert into public.training_enrolments (session_id, employee_id, status)
    select 'c7000005-0000-0000-0000-000000000001', e.id, 'confirmed'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0003'$$,
  '22000', null, 'A full session refuses a third confirmed enrolment');

select lives_ok(
  $$insert into public.training_enrolments (session_id, employee_id, status)
    select 'c7000005-0000-0000-0000-000000000001', e.id, 'waitlisted'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0003'$$,
  'A full session still accepts a waitlisted enrolment');

-- ---------------------------------------------------------------------------
-- A passing result feeds the skills matrix without re-keying
-- ---------------------------------------------------------------------------
update public.training_enrolments
   set status = 'attended', result = 'pass', completed_on = '2026-09-15',
       certificate_number = 'STK-2026-001', certificate_expires_on = '2028-09-15'
 where session_id = 'c7000005-0000-0000-0000-000000000001'
   and employee_id = (select id from public.employees
                       where company_id = '22222222-2222-2222-2222-222222222211'
                         and employee_number = 'ACA-0004');

select is(
  (select current_level from public.employee_skills es
   join public.employees e on e.id = es.employee_id
   where e.employee_number = 'ACA-0004'
     and es.skill_id = 'c3000005-0000-0000-0000-000000000002'),
  3::numeric, 'Passing the course raises the employee''s recorded skill level');

select is(
  (select status from public.analyse_skill_gaps(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0004'))
   where skill_name = 'Stock handling'),
  'met', 'The gap closes once the training is recorded');

select is(
  (select certificate_number from public.employee_skills es
   join public.employees e on e.id = es.employee_id
   where e.employee_number = 'ACA-0004'
     and es.skill_id = 'c3000005-0000-0000-0000-000000000002'),
  'STK-2026-001', 'The certificate is carried onto the skill record');

-- ---------------------------------------------------------------------------
-- SUC-001: succession and retention are recorded judgements, with reasoning
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select throws_ok(
  $$insert into public.retention_assessments
      (company_id, employee_id, risk_level, reasoning)
    select '22222222-2222-2222-2222-222222222211', e.id, 'high', 'risky'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0003'$$,
  '23514', null, 'A retention assessment must record its reasoning');

select throws_ok(
  $$insert into public.succession_candidates (critical_role_id, employee_id, readiness)
    select 'c8000005-0000-0000-0000-000000000001', e.id, 'ready_now'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0002'$$,
  '23505', null, 'The same person cannot be nominated twice for one role');

select * from finish();
rollback;
