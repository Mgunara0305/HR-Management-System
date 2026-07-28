-- pgTAP: Phase 5 recruitment — headcount approval and separation of duties,
-- vacancy guards, interview scoring arithmetic, offer lifecycle, and the
-- conversion of an accepted candidate into an employee. Rolls back.
--
-- Independent manual calculation for the seeded scorecard:
--   criteria weights 2, 2, 1.5, 1 with max score 5 each
--   scores           4, 5, 4,   4
--   sum(score x weight)    = 8 + 10 + 6 + 4      = 28
--   sum(weight x max)      = 10 + 10 + 7.5 + 5   = 32.5
--   weighted percentage    = 28 / 32.5 x 100     = 86.1538
begin;
create extension if not exists pgtap with schema extensions;

select plan(25);

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Interview scoring is computed by the database from the scored lines
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select is(
  (select weighted_score from public.interview_scorecards
   where id = 'be000005-0000-0000-0000-000000000001'),
  86.1538::numeric, 'Scorecard weighted score matches the manual calculation');

select is(
  (select overall_score from public.interviews
   where id = 'bc000005-0000-0000-0000-000000000001'),
  86.15::numeric, 'Interview score is the average of its scorecards');

-- A score outside the criterion's own range is a data error.
select throws_ok(
  $$insert into public.interview_scores (scorecard_id, criterion_id, score)
    values ('be000005-0000-0000-0000-000000000001',
            'b7000005-0000-0000-0000-000000000001', 9)$$,
  '22000', null, 'A score above the criterion maximum is refused');

-- Changing a line re-computes the stored figure, so it cannot drift.
update public.interview_scores set score = 5
 where scorecard_id = 'be000005-0000-0000-0000-000000000001'
   and criterion_id = 'b7000005-0000-0000-0000-000000000001';

select is(
  (select weighted_score from public.interview_scorecards
   where id = 'be000005-0000-0000-0000-000000000001'),
  -- (5x2 + 5x2 + 4x1.5 + 4x1) / 32.5 x 100 = 30/32.5 x 100
  92.3077::numeric, 'Editing a score re-computes the weighted total');

-- ---------------------------------------------------------------------------
-- Workforce requests: headcount approval and separation of duties
-- ---------------------------------------------------------------------------
insert into public.workforce_requests
  (id, company_id, reference, job_title, headcount, justification, status,
   requested_by, submitted_at)
values
  ('d1000005-0000-0000-0000-000000000001',
   '22222222-2222-2222-2222-222222222211', 'WR-TEST-001', 'Stock Controller',
   1, 'Cover for the new warehouse bay.', 'submitted',
   '11111111-1111-1111-1111-111111111103', now());

-- Company HR may raise a request but not grant the headcount.
select throws_ok(
  $$select public.decide_workforce_request(
      'd1000005-0000-0000-0000-000000000001', 'approve')$$,
  '42501', 'Not permitted',
  'Company HR cannot approve headcount');

-- Group HR can, and this request was raised by someone else.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select is(
  public.decide_workforce_request('d1000005-0000-0000-0000-000000000001', 'approve'),
  'approved', 'Group HR approves a request raised by someone else');

-- The requester cannot approve their own, even holding the permission.
insert into public.workforce_requests
  (id, company_id, reference, job_title, headcount, justification, status,
   requested_by, submitted_at)
values
  ('d1000005-0000-0000-0000-000000000002',
   '22222222-2222-2222-2222-222222222211', 'WR-TEST-002', 'Buyer',
   1, 'Own request, to prove self-approval is refused.', 'submitted',
   '11111111-1111-1111-1111-111111111102', now());

select throws_ok(
  $$select public.decide_workforce_request(
      'd1000005-0000-0000-0000-000000000002', 'approve')$$,
  '42501', 'The person who raised a workforce request cannot approve it',
  'The requester cannot approve their own headcount');

select throws_ok(
  $$select public.decide_workforce_request(
      'd1000005-0000-0000-0000-000000000002', 'reject', 'no')$$,
  '22000', null, 'A rejection must record a reason');

-- ---------------------------------------------------------------------------
-- Vacancies may only open against approved, unexhausted headcount
-- ---------------------------------------------------------------------------
select throws_ok(
  $$insert into public.vacancies
      (company_id, workforce_request_id, title, headcount, status)
    values ('22222222-2222-2222-2222-222222222211',
            'd1000005-0000-0000-0000-000000000002', 'Buyer', 1, 'open')$$,
  '22000', null, 'A vacancy cannot open against an unapproved request');

-- The seeded request approved 2 and its vacancy already uses both.
select throws_ok(
  $$insert into public.vacancies
      (company_id, workforce_request_id, title, headcount, status)
    values ('22222222-2222-2222-2222-222222222211',
            'b8000005-0000-0000-0000-000000000001', 'Extra cashier', 1, 'open')$$,
  '22000', null, 'Vacancies cannot exceed the approved headcount');

select lives_ok(
  $$insert into public.vacancies
      (company_id, workforce_request_id, title, headcount, status)
    values ('22222222-2222-2222-2222-222222222211',
            'd1000005-0000-0000-0000-000000000001', 'Stock Controller', 1, 'open')$$,
  'A vacancy opens against approved headcount');

-- ---------------------------------------------------------------------------
-- Application movement is recorded automatically and cannot be rewritten
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

update public.applications
   set stage_id = 'b6000005-0000-0000-0000-000000000005'
 where id = 'bb000005-0000-0000-0000-000000000001';

select is(
  (select count(*)::int from public.application_stage_history
   where application_id = 'bb000005-0000-0000-0000-000000000001'),
  1, 'Moving an application records its movement automatically');

select throws_ok(
  $$update public.application_stage_history set note = 'rewritten'
    where application_id = 'bb000005-0000-0000-0000-000000000001'$$,
  'P0001', 'This table is append-only', 'Stage history cannot be edited');

-- One application per candidate per vacancy.
select throws_ok(
  $$insert into public.applications (company_id, vacancy_id, candidate_id)
    values ('22222222-2222-2222-2222-222222222211',
            'b9000005-0000-0000-0000-000000000001',
            'ba000005-0000-0000-0000-000000000001')$$,
  '23505', null, 'A candidate cannot apply to the same vacancy twice');

-- ---------------------------------------------------------------------------
-- Offers
-- ---------------------------------------------------------------------------
update public.job_offers set prepared_by = '11111111-1111-1111-1111-111111111102'
 where id = 'bf000005-0000-0000-0000-000000000001';

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select throws_ok(
  $$select public.decide_job_offer('bf000005-0000-0000-0000-000000000001', 'approve')$$,
  '42501', 'The person who prepared an offer cannot approve it',
  'The preparer cannot approve their own offer');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

select is(
  public.decide_job_offer('bf000005-0000-0000-0000-000000000001', 'approve'),
  'approved', 'A different authorised person approves the offer');

select is(
  public.decide_job_offer('bf000005-0000-0000-0000-000000000001', 'issue'),
  'issued', 'An approved offer is issued');

select is(
  (select status from public.applications
   where id = 'bb000005-0000-0000-0000-000000000002'),
  'offered', 'Issuing an offer moves the application to offered');

-- Terms freeze once the candidate has been told what they are.
select throws_ok(
  $$update public.job_offers set basic_salary = 900
    where id = 'bf000005-0000-0000-0000-000000000001'$$,
  '42501', null, 'An issued offer''s salary cannot be edited');

-- ---------------------------------------------------------------------------
-- REC-002: conversion to an employee record
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select public.convert_candidate_to_employee(
      'bb000005-0000-0000-0000-000000000001')$$,
  '22000', 'Only a candidate with an accepted offer can be converted',
  'Conversion requires an accepted offer');

select is(
  public.decide_job_offer('bf000005-0000-0000-0000-000000000001', 'accept'),
  'accepted', 'The candidate accepts the offer');

select isnt(
  public.convert_candidate_to_employee('bb000005-0000-0000-0000-000000000002'),
  null, 'An accepted candidate converts to an employee record');

select is(
  (select status from public.applications
   where id = 'bb000005-0000-0000-0000-000000000002'),
  'hired', 'The application becomes hired');

select is(
  (select filled_count from public.vacancies
   where id = 'b9000005-0000-0000-0000-000000000001'),
  1, 'The vacancy records one place filled');

select ok(
  (select employee_id is not null from public.candidates
   where id = 'ba000005-0000-0000-0000-000000000002'),
  'The candidate record is linked to the new employee rather than duplicated');

select * from finish();
rollback;
