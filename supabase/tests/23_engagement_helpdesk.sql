-- pgTAP: Phase 7 engagement and helpdesk — survey anonymity, small-group
-- suppression, SLA targets stamped at the time, and satisfaction as the
-- raiser's own act. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(23);

set local role authenticated;
-- Rudo Chikafu holds engagement.manage and helpdesk.handle for Acacia.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Anonymity is structural
-- ---------------------------------------------------------------------------
select throws_ok(
  $$insert into public.survey_responses (survey_id, employee_id)
    select '1b000007-0000-0000-0000-000000000001', e.id
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0004'$$,
  '22000', 'An anonymous survey cannot record who responded.',
  'An anonymous survey refuses a respondent id');

-- Attributes the survey did not declare are stripped rather than stored: an
-- extra one is how a group of five becomes a group of one.
insert into public.survey_responses
  (id, survey_id, department_id, grade_id, branch_id, tenure_band)
values ('22000007-0000-0000-0000-000000000001',
        '1b000007-0000-0000-0000-000000000001',
        '22222222-2222-2222-2222-222222222253',
        '22222222-2222-2222-2222-222222222291',
        '22222222-2222-2222-2222-222222222231',
        '1-2 years');

select isnt(
  (select department_id from public.survey_responses
   where id = '22000007-0000-0000-0000-000000000001'),
  null, 'A declared attribute is kept');

select is(
  (select grade_id from public.survey_responses
   where id = '22000007-0000-0000-0000-000000000001'),
  null, 'An attribute the survey did not declare is discarded');

select is(
  (select branch_id from public.survey_responses
   where id = '22000007-0000-0000-0000-000000000001'),
  null, 'Another undeclared attribute is discarded');

select isnt(
  (select tenure_band from public.survey_responses
   where id = '22000007-0000-0000-0000-000000000001'),
  null, 'The declared tenure band is kept');

-- ---------------------------------------------------------------------------
-- Small groups are suppressed
-- ---------------------------------------------------------------------------
insert into public.survey_answers (response_id, question_id, numeric_answer)
values ('22000007-0000-0000-0000-000000000001',
        '1c000007-0000-0000-0000-000000000001', 4);

select ok(
  (select is_suppressed from public.survey_results(
     '1b000007-0000-0000-0000-000000000001', 'none')
   where question like 'I understand%'),
  'A single response is suppressed against the configured minimum of five');

select is(
  (select average_score from public.survey_results(
     '1b000007-0000-0000-0000-000000000001', 'none')
   where question like 'I understand%'),
  null, 'A suppressed group yields no score at all');

select is(
  (select response_count from public.survey_results(
     '1b000007-0000-0000-0000-000000000001', 'none')
   where question like 'I understand%'),
  0, 'A suppressed group does not even reveal how many responded');

select isnt(
  (select note from public.survey_results(
     '1b000007-0000-0000-0000-000000000001', 'none')
   where question like 'I understand%'),
  null, 'The suppression is explained rather than silently blank');

-- Five responses reach the threshold.
insert into public.survey_responses (id, survey_id, tenure_band)
values ('22000007-0000-0000-0000-000000000002', '1b000007-0000-0000-0000-000000000001', '1-2 years'),
       ('22000007-0000-0000-0000-000000000003', '1b000007-0000-0000-0000-000000000001', '1-2 years'),
       ('22000007-0000-0000-0000-000000000004', '1b000007-0000-0000-0000-000000000001', '1-2 years'),
       ('22000007-0000-0000-0000-000000000005', '1b000007-0000-0000-0000-000000000001', '1-2 years');

insert into public.survey_answers (response_id, question_id, numeric_answer)
values ('22000007-0000-0000-0000-000000000002', '1c000007-0000-0000-0000-000000000001', 4),
       ('22000007-0000-0000-0000-000000000003', '1c000007-0000-0000-0000-000000000001', 5),
       ('22000007-0000-0000-0000-000000000004', '1c000007-0000-0000-0000-000000000001', 3),
       ('22000007-0000-0000-0000-000000000005', '1c000007-0000-0000-0000-000000000001', 4);

select ok(
  not (select is_suppressed from public.survey_results(
         '1b000007-0000-0000-0000-000000000001', 'none')
       where question like 'I understand%'),
  'Once the minimum is reached the result is reported');

select is(
  (select average_score from public.survey_results(
     '1b000007-0000-0000-0000-000000000001', 'none')
   where question like 'I understand%'),
  4.00::numeric, 'The reported average is the mean of the five answers');

-- Grouping by an attribute the survey never collected is refused rather than
-- silently returning an empty or misleading split.
select throws_ok(
  $$select * from public.survey_results(
      '1b000007-0000-0000-0000-000000000001', 'grade')$$,
  '22000', null,
  'Results cannot be split by an attribute the survey did not collect');

select lives_ok(
  $$select * from public.survey_results(
      '1b000007-0000-0000-0000-000000000001', 'tenure')$$,
  'Results can be split by an attribute the survey did collect');

-- ---------------------------------------------------------------------------
-- Suggestions and recognition
-- ---------------------------------------------------------------------------
select throws_ok(
  $$insert into public.suggestions
      (company_id, is_anonymous, submitted_by_employee_id, title, detail)
    select '22222222-2222-2222-2222-222222222211', true, e.id, 'x', 'y'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0004'$$,
  '22000', 'An anonymous suggestion cannot record who made it.',
  'An anonymous suggestion refuses a submitter');

select throws_ok(
  $$insert into public.recognitions
      (company_id, recognition_type_id, employee_id, nominated_by_employee_id, reason)
    select '22222222-2222-2222-2222-222222222211',
           '1d000007-0000-0000-0000-000000000001', e.id, e.id, 'Self praise'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0004'$$,
  '22000', 'An employee cannot nominate themselves',
  'Nobody nominates themselves for recognition');

select throws_ok(
  $$insert into public.recognitions
      (company_id, recognition_type_id, employee_id, reason,
       monetary_amount, status)
    select '22222222-2222-2222-2222-222222222211',
           '1d000007-0000-0000-0000-000000000002', e.id,
           'Outstanding work', 50, 'awarded'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0004'$$,
  '22000', null,
  'Recognition carrying a payment cannot be awarded without approval');

-- ---------------------------------------------------------------------------
-- Helpdesk
-- ---------------------------------------------------------------------------
select isnt(
  (select resolve_due_at from public.helpdesk_tickets
   where id = '1a000007-0000-0000-0000-000000000001'),
  null, 'A ticket is stamped with a resolution target when it is opened');

select is(
  (select resolve_due_at - opened_at from public.helpdesk_tickets
   where id = '1a000007-0000-0000-0000-000000000001'),
  interval '72 hours',
  'The target comes from the configured service level for its priority');

-- Changing the target later must not move an existing ticket's deadline.
update public.helpdesk_sla_targets
   set resolve_within_hours = 4
 where company_id = '22222222-2222-2222-2222-222222222211' and priority = 'normal';

select is(
  (select resolve_due_at - opened_at from public.helpdesk_tickets
   where id = '1a000007-0000-0000-0000-000000000001'),
  interval '72 hours',
  'A later change to the service level does not move an open ticket''s target');

select throws_ok(
  $$update public.helpdesk_tickets set status = 'resolved'
    where id = '1a000007-0000-0000-0000-000000000001'$$,
  '22000', 'Resolving a ticket requires a note saying what was done',
  'A ticket cannot be resolved without saying what was done');

-- A reply to the employee is the first response.
insert into public.helpdesk_messages (ticket_id, direction, body)
values ('1a000007-0000-0000-0000-000000000001', 'to_employee',
        'We can issue that letter — please confirm the bank''s address.');

select isnt(
  (select first_response_at from public.helpdesk_tickets
   where id = '1a000007-0000-0000-0000-000000000001'),
  null, 'Replying to the employee records the first response');

-- Only the raiser rates the answer.
update public.helpdesk_tickets
   set status = 'resolved', resolution = 'Letter issued to the employee.'
 where id = '1a000007-0000-0000-0000-000000000001';

select throws_ok(
  $$select public.rate_helpdesk_ticket(
      '1a000007-0000-0000-0000-000000000001', 5)$$,
  '42501', 'Only the person who raised a ticket can rate the answer',
  'Somebody else cannot rate the answer on the raiser''s behalf');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  public.rate_helpdesk_ticket('1a000007-0000-0000-0000-000000000001', 4,
    'Sorted quickly.'),
  4, 'The person who raised the ticket can rate the answer');

select * from finish();
rollback;
