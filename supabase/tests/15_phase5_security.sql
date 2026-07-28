-- pgTAP: Phase 5 security — candidate confidentiality, review visibility only
-- after sharing, manager scope limited to reports, restricted calibration and
-- succession, and catalogue consistency for permission keys. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(27);

-- ---------------------------------------------------------------------------
-- Structural: a permission key that does not exist fails closed and silently.
-- `convert_candidate_to_employee` shipped checking `employees.create`, which
-- is not in the catalogue, so nobody could run it. This assertion catches the
-- next such typo anywhere in the database.
-- ---------------------------------------------------------------------------
set local role postgres;

select is(
  (select coalesce(string_agg(distinct m.key, ', '), '')
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   cross join lateral (
     select (regexp_matches(
       p.prosrc,
       'has_permission(?:_in_company)?\s*\(\s*''([a-z_]+\.[a-z_]+)''',
       'g'))[1] as key
   ) m
   where n.nspname in ('public', 'app')
     and not exists (select 1 from public.permissions pm where pm.key = m.key)),
  '',
  'Every permission key used inside a database function exists in the catalogue');

reset role;
set local role authenticated;

-- ---------------------------------------------------------------------------
-- Line manager (Farai): the hierarchy reaches their reports, nothing wider
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select is(
  (select count(*)::int from public.candidates),
  0, 'A manager sees no candidates — recruitment is not hierarchical');

select is(
  (select count(*)::int from public.applications),
  0, 'A manager sees no applications');

select is(
  (select count(*)::int from public.job_offers),
  0, 'A manager sees no job offers');

select ok(
  (select count(*) from public.employee_goals g
   join public.employees e on e.id = g.employee_id
   where e.employee_number = 'ACA-0004') > 0,
  'A manager sees their direct report''s goals');

select is(
  (select count(*)::int from public.calibration_sessions),
  0, 'A manager sees no calibration sessions');

select is(
  (select count(*)::int from public.succession_candidates),
  0, 'A manager sees no succession nominations');

select is(
  (select count(*)::int from public.retention_assessments),
  0, 'A manager sees no retention assessments');

select ok(
  not app.has_permission_in_company('performance.manage',
    '22222222-2222-2222-2222-222222222211'),
  'A line manager holds no company-wide performance permission');

-- ---------------------------------------------------------------------------
-- Employee (Nyasha): own record only, and a review only once shared
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.candidates),
  0, 'An employee sees no candidates');

select ok(
  (select count(*) from public.employee_goals) > 0,
  'An employee sees their own goals');

select is(
  (select count(*)::int from public.performance_reviews),
  0, 'An employee cannot see a review that has not been shared with them');

select is(
  (select count(*)::int from public.review_goal_ratings),
  0, 'An employee cannot see the rating lines of an unshared review');

select is(
  (select count(*)::int from public.calibration_adjustments),
  0, 'An employee cannot see calibration adjustments about them');

select is(
  (select count(*)::int from public.retention_assessments),
  0, 'An employee cannot see retention assessments about them');

select is(
  (select count(*)::int from public.training_budgets),
  0, 'An employee cannot see training budgets');

-- Sharing the review makes it visible to the person it is about.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

update public.performance_reviews set status = 'shared', shared_at = now()
 where id = 'b5000005-0000-0000-0000-000000000001';

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.performance_reviews),
  1, 'Once shared, the employee can read their own review');

select ok(
  (select count(*) from public.review_goal_ratings) > 0,
  'Once shared, the employee can read the ratings behind their score');

-- The score explanation must be available to the person it describes.
select ok(
  (select count(*) from public.explain_performance_review(
     'b5000005-0000-0000-0000-000000000001')) = 7,
  'A shared review''s score is explainable to the employee (PRF-002)');

-- An employee cannot mark their own work. Row level security is column-blind,
-- so this is enforced by trigger (migration 47).
select throws_ok(
  $$update public.review_goal_ratings set manager_score = 5
    where review_id = 'b5000005-0000-0000-0000-000000000001'$$,
  '42501', 'Only the reviewer or HR may record the manager assessment.',
  'An employee cannot raise their own manager rating');

select throws_ok(
  $$update public.performance_reviews set final_score = 100
    where id = 'b5000005-0000-0000-0000-000000000001'$$,
  '42501', null, 'An employee cannot change the score on their own review');

-- ---------------------------------------------------------------------------
-- Company HR: talent yes, calibration no
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select ok(
  not app.has_permission_in_company('performance.calibrate',
    '22222222-2222-2222-2222-222222222211')
  and not app.has_permission_in_company('recruitment.approve',
    '22222222-2222-2222-2222-222222222211'),
  'Company HR neither calibrates ratings nor approves headcount');

-- ---------------------------------------------------------------------------
-- IT administrator: nothing about people's talent
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111107","role":"authenticated"}';

select is(
  (select (select count(*) from public.candidates)
        + (select count(*) from public.performance_reviews)
        + (select count(*) from public.improvement_plans)
        + (select count(*) from public.succession_candidates)
        + (select count(*) from public.retention_assessments))::int,
  0, 'The IT administrator sees no candidate, review, PIP or succession data');

-- ---------------------------------------------------------------------------
-- Auditor: reads, changes nothing
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111108","role":"authenticated"}';

-- A draft vacancy passes the headcount guard, so this reaches row level
-- security and proves the auditor is refused there rather than earlier.
select throws_ok(
  $$insert into public.vacancies (company_id, title, headcount, status)
    values ('22222222-2222-2222-2222-222222222211', 'Audit vacancy', 1, 'draft')$$,
  '42501', null, 'An auditor cannot create a vacancy');

select ok(
  not app.has_permission('recruitment.manage')
  and not app.has_permission('performance.manage')
  and not app.has_permission('succession.manage'),
  'An auditor holds no talent management permissions');

-- ---------------------------------------------------------------------------
-- Anonymous: nothing
-- ---------------------------------------------------------------------------
reset role;
set local role anon;

select throws_ok(
  $$select count(*) from public.candidates$$,
  '42501', 'permission denied for table candidates',
  'Anonymous users cannot read candidate data');

select throws_ok(
  $$select count(*) from public.performance_reviews$$,
  '42501', 'permission denied for table performance_reviews',
  'Anonymous users cannot read performance reviews');

select * from finish();
rollback;
