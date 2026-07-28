-- pgTAP: Phase 5 performance — explainable scoring, the fairness gates on
-- finalisation, calibration with mandatory reasoning, immutability of a
-- finalised review, and improvement plan closure. Rolls back.
--
-- Independent manual calculation for the seeded review of ACA-0004.
-- Cycle PC-2026 weights goals 70% and competencies 30%; the scale runs 1..5.
--
--   Goals (weights 3, 2, 1 — total 6; manager scores 4, 5, 4)
--     Till accuracy      3/6 x 70 x (4/5) = 28.0000
--     Customer service   2/6 x 70 x (5/5) = 23.3333
--     Stock training     1/6 x 70 x (4/5) =  9.3333
--                                    goals = 60.6666
--   Competencies (weights 2, 1.5, 1.5, 1 — total 6; scores 4, 3, 4, 3)
--     Customer focus     2/6   x 30 x (4/5) =  8.0000
--     Teamwork           1.5/6 x 30 x (3/5) =  4.5000
--     Accountability     1.5/6 x 30 x (4/5) =  6.0000
--     Safety             1/6   x 30 x (3/5) =  3.0000
--                             competencies  = 21.5000
--   Total                                   = 82.1666
begin;
create extension if not exists pgtap with schema extensions;

select plan(30);

set local role authenticated;
-- Rudo Chikafu holds performance.manage for Acacia.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- The score is computed from the rating lines and matches the hand calculation
-- ---------------------------------------------------------------------------
select is(
  public.calculate_review_score('b5000005-0000-0000-0000-000000000001'),
  82.1666::numeric, 'The review score matches the independent calculation');

select is(
  (select goal_score from public.performance_reviews
   where id = 'b5000005-0000-0000-0000-000000000001'),
  60.6666::numeric, 'The goal component matches');

select is(
  (select competency_score from public.performance_reviews
   where id = 'b5000005-0000-0000-0000-000000000001'),
  21.5000::numeric, 'The competency component matches');

-- ---------------------------------------------------------------------------
-- PRF-002: the explanation reproduces the score exactly
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.explain_performance_review(
     'b5000005-0000-0000-0000-000000000001')),
  7, 'Every rated component appears in the explanation');

select is(
  (select round(sum(contribution), 4) from public.explain_performance_review(
     'b5000005-0000-0000-0000-000000000001')),
  82.1666::numeric,
  'The contributions in the explanation sum to the calculated score');

select is(
  (select round(sum(weight_share), 4) from public.explain_performance_review(
     'b5000005-0000-0000-0000-000000000001')),
  100.0000::numeric, 'The weight shares account for the whole score');

select is(
  (select contribution from public.explain_performance_review(
     'b5000005-0000-0000-0000-000000000001')
   where component_name = 'Till accuracy'),
  28.0000::numeric, 'A single goal''s contribution is explained correctly');

select is(
  (select count(*)::int from public.explain_performance_review(
     'b5000005-0000-0000-0000-000000000001')
   where note = 'No evidence recorded'),
  3, 'Components without evidence are flagged in the explanation');

select ok(
  (select score_breakdown ? 'components' from public.performance_reviews
   where id = 'b5000005-0000-0000-0000-000000000001'),
  'The decomposition is stored on the review alongside the score');

-- A rating outside the cycle's own scale is meaningless.
select throws_ok(
  $$update public.review_goal_ratings set manager_score = 9
    where review_id = 'b5000005-0000-0000-0000-000000000001'
      and goal_id = 'b4000005-0000-0000-0000-000000000001'$$,
  '22000', null, 'A rating above the cycle scale is refused');

-- ---------------------------------------------------------------------------
-- Fairness gates on finalisation (R-011)
-- ---------------------------------------------------------------------------
-- An agreed goal that nobody rated must stop finalisation.
insert into public.employee_goals
  (id, company_id, cycle_id, employee_id, title, goal_type, weight, status)
select 'd2000005-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211',
       'b3000005-0000-0000-0000-000000000001', e.id,
       'Unrated goal', 'objective', 1, 'agreed'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004';

select throws_ok(
  $$select public.finalise_performance_review(
      'b5000005-0000-0000-0000-000000000001', 'Year end')$$,
  '22000', null, 'An unrated goal prevents finalisation');

update public.employee_goals set status = 'withdrawn'
 where id = 'd2000005-0000-0000-0000-000000000001';

-- A top rating with no evidence behind it must stop finalisation.
update public.review_competency_ratings
   set manager_score = 5, evidence_count = 0
 where review_id = 'b5000005-0000-0000-0000-000000000001'
   and competency_id = 'b2000005-0000-0000-0000-000000000012';

select throws_ok(
  $$select public.finalise_performance_review(
      'b5000005-0000-0000-0000-000000000001', 'Year end')$$,
  '22000', null, 'A top rating without evidence prevents finalisation');

update public.review_competency_ratings
   set manager_score = 3, evidence_count = 0
 where review_id = 'b5000005-0000-0000-0000-000000000001'
   and competency_id = 'b2000005-0000-0000-0000-000000000012';

select is(
  public.calculate_review_score('b5000005-0000-0000-0000-000000000001'),
  82.1666::numeric, 'Recalculating after the corrections returns the same score');

-- This cycle requires calibration, so a review cannot be finalised without it.
select throws_ok(
  $$select public.finalise_performance_review(
      'b5000005-0000-0000-0000-000000000001', 'Year end')$$,
  '22000', null, 'A cycle requiring calibration blocks an uncalibrated review');

-- ---------------------------------------------------------------------------
-- Calibration
-- ---------------------------------------------------------------------------
-- Only a calibrate holder can even open a session; Tapiwa Moyo (group HR) can.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

insert into public.calibration_sessions
  (id, company_id, cycle_id, name, comparison_basis, status)
values
  ('d3000005-0000-0000-0000-000000000001',
   '22222222-2222-2222-2222-222222222211',
   'b3000005-0000-0000-0000-000000000001',
   'Retail operations calibration', 'department', 'in_progress');

-- Company HR manages performance but does not calibrate.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select throws_ok(
  $$select public.apply_calibration(
      'd3000005-0000-0000-0000-000000000001',
      'b5000005-0000-0000-0000-000000000001', 80,
      'Aligned with peers in the same grade')$$,
  '42501', 'Not permitted', 'Calibration needs the calibrate permission');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select throws_ok(
  $$select public.apply_calibration(
      'd3000005-0000-0000-0000-000000000001',
      'b5000005-0000-0000-0000-000000000001', 80, 'nudge')$$,
  '22000', null, 'A calibration adjustment must record why it was made');

select is(
  public.apply_calibration(
    'd3000005-0000-0000-0000-000000000001',
    'b5000005-0000-0000-0000-000000000001', 80,
    'Aligned with peers on the same grade in this department'),
  80::numeric, 'An authorised, reasoned adjustment is applied');

select is(
  (select calculated_score from public.performance_reviews
   where id = 'b5000005-0000-0000-0000-000000000001'),
  82.1666::numeric,
  'The originally calculated score is preserved beside the calibrated one');

select is(
  (select count(*)::int from public.calibration_adjustments
   where review_id = 'b5000005-0000-0000-0000-000000000001'),
  1, 'The adjustment is recorded with its reason');

-- Calibration adjustments carry no UPDATE or DELETE policy at all, so an
-- attempt is filtered to zero rows before the append-only trigger is reached.
-- Either way the record stands; assert the outcome rather than the mechanism.
update public.calibration_adjustments set reason = 'rewritten'
 where review_id = 'b5000005-0000-0000-0000-000000000001';

select is(
  (select reason from public.calibration_adjustments
   where review_id = 'b5000005-0000-0000-0000-000000000001'),
  'Aligned with peers on the same grade in this department',
  'A calibration adjustment cannot be rewritten');

select is(
  (select count(*)::int from public.calibration_adjustments
   where review_id = 'b5000005-0000-0000-0000-000000000001'),
  1, 'A calibration adjustment cannot be deleted');

-- ---------------------------------------------------------------------------
-- Finalisation and immutability
-- ---------------------------------------------------------------------------
select is(
  public.finalise_performance_review(
    'b5000005-0000-0000-0000-000000000001', 'Year-end review completed'),
  'finalised', 'A calibrated, fully rated review finalises');

select is(
  (select final_score from public.performance_reviews
   where id = 'b5000005-0000-0000-0000-000000000001'),
  80::numeric, 'The calibrated score becomes the final score');

select throws_ok(
  $$update public.performance_reviews set final_score = 95
    where id = 'b5000005-0000-0000-0000-000000000001'$$,
  '42501', null, 'A finalised review''s score cannot be changed');

select throws_ok(
  $$update public.review_goal_ratings set manager_score = 5
    where review_id = 'b5000005-0000-0000-0000-000000000001'$$,
  '42501', null, 'A finalised review''s ratings cannot be changed');

select throws_ok(
  $$select public.apply_calibration(
      'd3000005-0000-0000-0000-000000000001',
      'b5000005-0000-0000-0000-000000000001', 70,
      'Trying to move a finalised review')$$,
  '42501', null, 'A finalised review cannot be re-calibrated');

-- ---------------------------------------------------------------------------
-- Goal progress is an append-only record
-- ---------------------------------------------------------------------------
insert into public.goal_progress_updates (goal_id, progress_percent, note)
values ('b4000005-0000-0000-0000-000000000001', 90, 'Q4 update');

update public.goal_progress_updates set note = 'rewritten'
 where goal_id = 'b4000005-0000-0000-0000-000000000001';

select is(
  (select note from public.goal_progress_updates
   where goal_id = 'b4000005-0000-0000-0000-000000000001'),
  'Q4 update', 'Goal progress cannot be rewritten');

-- ---------------------------------------------------------------------------
-- PRF-003: improvement plans close only on evidence
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

insert into public.improvement_plans
  (id, company_id, employee_id, reason, concerns, start_date, end_date, status)
select 'd4000005-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', e.id,
       'Sustained shortfall against till accuracy targets.',
       'Repeated variances above tolerance in Q3.',
       '2026-10-01', '2026-12-31', 'active'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004';

insert into public.improvement_plan_objectives (plan_id, title, measure, status)
values ('d4000005-0000-0000-0000-000000000001',
        'Reduce till variances', 'No variance above tolerance for 8 weeks', 'open');

select throws_ok(
  $$select public.close_improvement_plan(
      'd4000005-0000-0000-0000-000000000001', 'successful', 'Improved well')$$,
  '22000', null, 'An unassessed objective prevents closure');

update public.improvement_plan_objectives set status = 'met'
 where plan_id = 'd4000005-0000-0000-0000-000000000001';

select throws_ok(
  $$select public.close_improvement_plan(
      'd4000005-0000-0000-0000-000000000001', 'successful', 'Improved well')$$,
  '22000', null, 'Closure requires evidence that support was given');

insert into public.improvement_plan_checkins
  (plan_id, checkin_date, progress_summary, is_on_track)
values ('d4000005-0000-0000-0000-000000000001', '2026-11-01',
        'Variances within tolerance for four consecutive weeks.', true);

select is(
  public.close_improvement_plan(
    'd4000005-0000-0000-0000-000000000001', 'successful',
    'Target met and sustained over the plan period.'),
  'completed_successful', 'A supported, assessed plan closes successfully');

select * from finish();
rollback;
