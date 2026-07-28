-- pgTAP: Phase 6 discipline — the process controls that make a disciplinary
-- record defensible: separation of roles, notice before a hearing, a hearing
-- before a sanction, immutability of what was decided, appeal independence,
-- and warning expiry. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(27);

set local role authenticated;
-- Rudo Chikafu holds discipline.investigate and discipline.decide for Acacia.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Nobody runs their own case, and the investigator does not also judge it
-- ---------------------------------------------------------------------------
select throws_ok(
  $$update public.disciplinary_cases
      set investigator_employee_id = employee_id
    where id = 'e4000006-0000-0000-0000-000000000001'$$,
  '22000', 'An employee cannot investigate their own case',
  'An employee cannot investigate their own case');

select throws_ok(
  $$update public.disciplinary_cases
      set chair_employee_id = employee_id
    where id = 'e4000006-0000-0000-0000-000000000001'$$,
  '22000', 'An employee cannot chair their own hearing',
  'An employee cannot chair their own hearing');

select throws_ok(
  $$update public.disciplinary_cases
      set chair_employee_id = investigator_employee_id
    where id = 'e4000006-0000-0000-0000-000000000001'$$,
  '22000',
  'The investigator cannot also chair the hearing that decides the case',
  'The investigator cannot also chair the hearing');

-- ---------------------------------------------------------------------------
-- A hearing cannot be held on an allegation the employee has not seen
-- ---------------------------------------------------------------------------
insert into public.disciplinary_allegations (id, case_id, allegation, sort_order)
values ('f1000006-0000-0000-0000-000000000001',
        'e4000006-0000-0000-0000-000000000001',
        'A second matter that has not yet been put to the employee.', 20);

select throws_ok(
  $$update public.disciplinary_hearings set status = 'held', employee_attended = true
    where id = 'e7000006-0000-0000-0000-000000000001'$$,
  '22000', null,
  'A hearing cannot be held while an allegation has not been put to the employee');

update public.disciplinary_allegations
   set notified_at = now(), notified_method = 'letter'
 where id = 'f1000006-0000-0000-0000-000000000001';

-- Notice of the hearing itself must be recorded.
update public.disciplinary_hearings set employee_notified_at = null
 where id = 'e7000006-0000-0000-0000-000000000001';

select throws_ok(
  $$update public.disciplinary_hearings set status = 'held', employee_attended = true
    where id = 'e7000006-0000-0000-0000-000000000001'$$,
  '22000', null, 'A hearing cannot be held without recorded notice to the employee');

update public.disciplinary_hearings set employee_notified_at = '2026-07-29 09:00+02'
 where id = 'e7000006-0000-0000-0000-000000000001';

-- Absence must be either adjourned or justified.
select throws_ok(
  $$update public.disciplinary_hearings set status = 'held', employee_attended = false
    where id = 'e7000006-0000-0000-0000-000000000001'$$,
  '22000', null,
  'A hearing cannot be held in the employee''s absence without a decision to proceed');

select throws_ok(
  $$update public.disciplinary_hearings
      set status = 'held', employee_attended = false,
          proceeded_in_absence = true, absence_justification = 'no show'
    where id = 'e7000006-0000-0000-0000-000000000001'$$,
  '22000', null, 'Proceeding in absence must be justified in writing');

select lives_ok(
  $$update public.disciplinary_hearings
      set status = 'held', employee_attended = true,
          minutes = 'The employee explained the transport difficulty and confirmed the new arrangement.'
    where id = 'e7000006-0000-0000-0000-000000000001'$$,
  'A hearing with notice, attendance and notified allegations can be held');

-- What happened at a hearing is a record, not a draft.
select throws_ok(
  $$update public.disciplinary_hearings set minutes = 'rewritten'
    where id = 'e7000006-0000-0000-0000-000000000001'$$,
  '42501', null, 'The minutes of a held hearing cannot be rewritten');

-- ---------------------------------------------------------------------------
-- Sanctions
-- ---------------------------------------------------------------------------
-- A written warning requires a hearing; this second case has none.
insert into public.disciplinary_cases
  (id, company_id, reference, employee_id, category, summary, status)
select 'f2000006-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', 'DC-TEST-002', e.id,
       'conduct', 'A case with no hearing, to prove a sanction cannot skip one.',
       'open'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0003';

select throws_ok(
  $$insert into public.disciplinary_sanctions
      (company_id, case_id, employee_id, sanction_type_id, reason)
    select '22222222-2222-2222-2222-222222222211',
           'f2000006-0000-0000-0000-000000000001', e.id,
           'e3000006-0000-0000-0000-000000000002', 'Test'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0003'$$,
  '22000', null, 'A written warning cannot be imposed without a hearing');

-- A recorded verbal warning does not require one.
select lives_ok(
  $$insert into public.disciplinary_sanctions
      (company_id, case_id, employee_id, sanction_type_id, reason)
    select '22222222-2222-2222-2222-222222222211',
           'f2000006-0000-0000-0000-000000000001', e.id,
           'e3000006-0000-0000-0000-000000000001',
           'Informal step, no hearing required by the sanction type.'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0003'$$,
  'A sanction type that requires no hearing can be imposed without one');

-- The expiry comes from the sanction type, so a warning stops counting.
select is(
  (select expires_on from public.disciplinary_sanctions
   where case_id = 'f2000006-0000-0000-0000-000000000001'),
  (current_date + interval '6 months')::date,
  'The expiry date is taken from the sanction type''s validity period');

-- The investigator cannot also decide the outcome.
select throws_ok(
  $$insert into public.disciplinary_sanctions
      (company_id, case_id, employee_id, sanction_type_id, reason,
       decided_by_employee_id, hearing_id)
    select '22222222-2222-2222-2222-222222222211',
           'e4000006-0000-0000-0000-000000000001', c.employee_id,
           'e3000006-0000-0000-0000-000000000002',
           'Written warning for the attendance record.',
           c.investigator_employee_id, 'e7000006-0000-0000-0000-000000000001'
    from public.disciplinary_cases c
    where c.id = 'e4000006-0000-0000-0000-000000000001'$$,
  '42501', 'The person who investigated the case cannot decide its outcome',
  'The investigator cannot decide the outcome of the case they investigated');

select lives_ok(
  $$insert into public.disciplinary_sanctions
      (id, company_id, case_id, employee_id, sanction_type_id, reason,
       decided_by_employee_id, hearing_id)
    select 'f3000006-0000-0000-0000-000000000001',
           '22222222-2222-2222-2222-222222222211',
           'e4000006-0000-0000-0000-000000000001', c.employee_id,
           'e3000006-0000-0000-0000-000000000002',
           'Written warning for repeated late arrival, following the hearing.',
           c.chair_employee_id, 'e7000006-0000-0000-0000-000000000001'
    from public.disciplinary_cases c
    where c.id = 'e4000006-0000-0000-0000-000000000001'$$,
  'The chair who heard the case may impose the sanction');

-- ---------------------------------------------------------------------------
-- Live sanctions exclude expired warnings
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.live_sanctions(
     (select employee_id from public.disciplinary_cases
       where id = 'e4000006-0000-0000-0000-000000000001'))),
  1, 'The new warning counts as live');

-- Back-date the whole sanction, not just its expiry: the table checks that a
-- sanction cannot expire before it took effect.
update public.disciplinary_sanctions
   set effective_from = current_date - 200,
       issued_on = current_date - 200,
       expires_on = current_date - 1
 where id = 'f3000006-0000-0000-0000-000000000001';

select is(
  (select count(*)::int from public.live_sanctions(
     (select employee_id from public.disciplinary_cases
       where id = 'e4000006-0000-0000-0000-000000000001'))),
  0, 'An expired warning stops counting towards escalation');

reset role;
set local role postgres;

select is(
  (public.expire_disciplinary_sanctions() ->> 'expired')::int,
  1, 'The expiry job marks lapsed sanctions as expired');

reset role;
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

update public.disciplinary_sanctions
   set status = 'active', expires_on = current_date + 300
 where id = 'f3000006-0000-0000-0000-000000000001';

-- ---------------------------------------------------------------------------
-- Appeals are heard by someone else
-- ---------------------------------------------------------------------------
select throws_ok(
  $$insert into public.disciplinary_appeals
      (case_id, sanction_id, grounds, chair_employee_id)
    select 'e4000006-0000-0000-0000-000000000001',
           'f3000006-0000-0000-0000-000000000001',
           'The warning is disproportionate.', s.decided_by_employee_id
    from public.disciplinary_sanctions s
    where s.id = 'f3000006-0000-0000-0000-000000000001'$$,
  '42501',
  'An appeal cannot be heard by the person who made the decision being appealed',
  'An appeal cannot be heard by the original decision-maker');

select lives_ok(
  $$insert into public.disciplinary_appeals
      (id, case_id, sanction_id, grounds, chair_employee_id)
    select 'f4000006-0000-0000-0000-000000000001',
           'e4000006-0000-0000-0000-000000000001',
           'f3000006-0000-0000-0000-000000000001',
           'The transport difficulty was raised and the pattern has stopped.',
           e.id
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0002'$$,
  'An appeal can be heard by an independent chair');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select throws_ok(
  $$select public.decide_disciplinary_appeal(
      'f4000006-0000-0000-0000-000000000001', 'upheld', 'ok')$$,
  '22000', null, 'An appeal decision must record its reasoning');

select is(
  public.decide_disciplinary_appeal(
    'f4000006-0000-0000-0000-000000000001', 'upheld',
    'The employee raised the difficulty at the time and the pattern has since stopped.'),
  'upheld', 'An appeal is decided with reasons');

select is(
  (select status from public.disciplinary_sanctions
   where id = 'f3000006-0000-0000-0000-000000000001'),
  'superseded_on_appeal',
  'Upholding an appeal supersedes the sanction rather than deleting the record');

select is(
  (select count(*)::int from public.live_sanctions(
     (select employee_id from public.disciplinary_cases
       where id = 'e4000006-0000-0000-0000-000000000001'))),
  0, 'A sanction set aside on appeal no longer counts');

-- ---------------------------------------------------------------------------
-- A determined allegation is a record of what was answered
-- ---------------------------------------------------------------------------
update public.disciplinary_allegations
   set finding = 'upheld', finding_reason = 'The attendance record is not disputed.'
 where id = 'e5000006-0000-0000-0000-000000000001';

select throws_ok(
  $$update public.disciplinary_allegations set allegation = 'something else'
    where id = 'e5000006-0000-0000-0000-000000000001'$$,
  '42501', null, 'A determined allegation cannot be reworded afterwards');

select throws_ok(
  $$update public.disciplinary_allegations set employee_response = 'rewritten'
    where id = 'e5000006-0000-0000-0000-000000000001'$$,
  '42501', null, 'The employee''s recorded response cannot be rewritten');

-- Evidence gathered during an investigation is append-only.
insert into public.investigation_evidence
  (investigation_id, evidence_type, title, detail)
values ('e6000006-0000-0000-0000-000000000001', 'system_log',
        'Clock-in export for 18 May to 29 June', 'Nine late arrivals recorded.');

-- Evidence carries no UPDATE or DELETE policy, so an attempt is filtered to
-- zero rows before the append-only trigger is reached. Either way the record
-- stands; assert the outcome rather than the mechanism.
update public.investigation_evidence set title = 'rewritten'
 where investigation_id = 'e6000006-0000-0000-0000-000000000001';

select is(
  (select title from public.investigation_evidence
   where investigation_id = 'e6000006-0000-0000-0000-000000000001'),
  'Clock-in export for 18 May to 29 June',
  'Investigation evidence cannot be altered after it is collected');

delete from public.investigation_evidence
 where investigation_id = 'e6000006-0000-0000-0000-000000000001';

select is(
  (select count(*)::int from public.investigation_evidence
   where investigation_id = 'e6000006-0000-0000-0000-000000000001'),
  1, 'Investigation evidence cannot be deleted');

select * from finish();
rollback;
