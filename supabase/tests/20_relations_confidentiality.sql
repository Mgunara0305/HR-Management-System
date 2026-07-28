-- pgTAP: Phase 6 confidentiality — who can see a disciplinary case, a
-- grievance, a whistleblowing report and an injury. This is the suite that
-- matters most in this phase. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(41);

set local role authenticated;

-- ---------------------------------------------------------------------------
-- The employee facing the case can see it, and the evidence not given in
-- confidence
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.disciplinary_cases
   where id = 'e4000006-0000-0000-0000-000000000001'),
  1, 'An employee can see the disciplinary case brought against them');

select ok(
  (select count(*) from public.disciplinary_allegations
   where case_id = 'e4000006-0000-0000-0000-000000000001') > 0,
  'An employee can see the allegations they are answering');

select is(
  (select count(*)::int from public.disciplinary_hearings
   where case_id = 'e4000006-0000-0000-0000-000000000001'),
  1, 'An employee can see the hearing arranged for them');

-- Evidence: one open statement, one taken in confidence.
reset role;
set local role postgres;
insert into public.investigation_evidence
  (investigation_id, evidence_type, title, detail, is_confidential, confidentiality_reason)
values
  ('e6000006-0000-0000-0000-000000000001', 'system_log',
   'Clock-in export', 'Nine late arrivals.', false, null),
  ('e6000006-0000-0000-0000-000000000001', 'statement',
   'Colleague statement', 'Given on condition of confidentiality.', true,
   'The colleague asked not to be named.');
reset role;
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.investigation_evidence
   where investigation_id = 'e6000006-0000-0000-0000-000000000001'),
  1, 'An employee sees the open evidence but not a statement given in confidence');

-- An employee cannot rewrite the case against them.
update public.disciplinary_cases set summary = 'nothing happened'
 where id = 'e4000006-0000-0000-0000-000000000001';

select is(
  (select summary from public.disciplinary_cases
   where id = 'e4000006-0000-0000-0000-000000000001'),
  'Repeated late arrival at the Avondale branch over a six-week period.',
  'An employee cannot alter the case brought against them');

select is(
  (select count(*)::int from public.whistleblowing_reports),
  0, 'An employee sees no whistleblowing reports');

-- ---------------------------------------------------------------------------
-- The line manager: no access by hierarchy, deliberately
--
-- Farai Gumbo is ACA-0003 and raised the seeded grievance himself, so point it
-- at his direct report instead. The control being tested is that a manager
-- cannot read a grievance raised by someone who reports to them.
-- ---------------------------------------------------------------------------
reset role;
set local role postgres;
update public.grievances
   set raised_by_employee_id = (select id from public.employees
                                 where company_id = '22222222-2222-2222-2222-222222222211'
                                   and employee_number = 'ACA-0004')
 where id = 'e8000006-0000-0000-0000-000000000001';
reset role;
set local role authenticated;

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select is(
  (select count(*)::int from public.disciplinary_cases),
  0, 'A line manager sees no disciplinary case for their report');

select is(
  (select count(*)::int from public.disciplinary_allegations),
  0, 'A line manager sees no allegations');

select is(
  (select count(*)::int from public.disciplinary_sanctions),
  0, 'A line manager sees no sanctions');

select is(
  (select count(*)::int from public.grievances),
  0, 'A line manager cannot read a grievance raised by their own report');

select is(
  (select count(*)::int from public.whistleblowing_reports),
  0, 'A line manager sees no whistleblowing reports');

select is(
  (select count(*)::int from public.hse_injuries),
  0, 'A line manager sees no injury records without the medical permission');

-- Safety information is deliberately open, because hiding hazards helps nobody.
select ok(
  (select count(*) from public.hse_incidents) > 0,
  'A line manager can see safety incidents');

select ok(
  (select count(*) from public.hse_actions) > 0,
  'A line manager can see outstanding safety actions');

-- ---------------------------------------------------------------------------
-- The person a grievance is about has no access to it
-- ---------------------------------------------------------------------------
-- Put the grievance back with ACA-0003 raising it, about ACA-0004.
reset role;
set local role postgres;
update public.grievances
   set raised_by_employee_id = (select id from public.employees
                                 where company_id = '22222222-2222-2222-2222-222222222211'
                                   and employee_number = 'ACA-0003'),
       about_employee_id = (select id from public.employees
                             where company_id = '22222222-2222-2222-2222-222222222211'
                               and employee_number = 'ACA-0004'),
       handler_employee_id = (select id from public.employees
                               where company_id = '22222222-2222-2222-2222-222222222211'
                                 and employee_number = 'ACA-0001')
 where id = 'e8000006-0000-0000-0000-000000000001';
reset role;
set local role authenticated;

-- Nyasha (ACA-0004) is now the subject of the grievance.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.grievances
   where id = 'e8000006-0000-0000-0000-000000000001'),
  0, 'The person a grievance is about cannot see it');

select is(
  (select count(*)::int from public.grievance_meetings),
  0, 'The subject of a grievance sees none of its meetings');

-- The person who raised it can.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}';

-- Blessing Dube is the payroll manager and holds no grievance permission; the
-- grievance was raised by ACA-0003, a different person, so this proves the
-- record is not simply readable by anyone in the company.
select is(
  (select count(*)::int from public.grievances),
  0, 'An unrelated colleague cannot see a grievance');

-- ---------------------------------------------------------------------------
-- Whistleblowing: the smallest audience in the system
-- ---------------------------------------------------------------------------
reset role;
set local role postgres;
insert into public.whistleblowing_reports
  (id, company_id, reference, is_anonymous, category, summary, status)
values ('f5000006-0000-0000-0000-000000000001',
        '22222222-2222-2222-2222-222222222211', 'WB-TEST-0001', true,
        'safety', 'A guard has been removed from a machine and not replaced.',
        'received');
reset role;
set local role authenticated;

-- Company HR handles grievances but does not receive whistleblowing reports.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select ok(
  app.has_permission_in_company('grievances.handle',
    '22222222-2222-2222-2222-222222222211'),
  'Company HR handles grievances');

select ok(
  not app.has_permission_in_company('whistleblowing.handle',
    '22222222-2222-2222-2222-222222222211'),
  'Company HR does not receive whistleblowing reports');

select is(
  (select count(*)::int from public.whistleblowing_reports),
  0, 'Company HR sees no whistleblowing reports');

-- Group HR does.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select is(
  (select count(*)::int from public.whistleblowing_reports
   where id = 'f5000006-0000-0000-0000-000000000001'),
  1, 'Group HR receives whistleblowing reports');

-- Even they cannot resolve an anonymous report back to a person.
select ok(
  (select reporter_employee_id is null and reporter_contact is null
   from public.whistleblowing_reports
   where id = 'f5000006-0000-0000-0000-000000000001'),
  'An anonymous report holds nothing that identifies the reporter');

select throws_ok(
  $$update public.whistleblowing_reports
      set is_anonymous = false,
          reporter_contact = 'someone@example.com'
    where id = 'f5000006-0000-0000-0000-000000000001'$$,
  '42501', 'An anonymous report cannot be de-anonymised.',
  'Even the handler cannot de-anonymise a report');

select throws_ok(
  $$insert into public.whistleblowing_reports
      (company_id, reference, is_anonymous, reporter_contact, category, summary)
    values ('22222222-2222-2222-2222-222222222211', 'WB-TEST-0002', true,
            'x@example.com', 'fraud', 'Something')$$,
  '22000', 'An anonymous report cannot carry reporter details.',
  'An anonymous report cannot be created with reporter details');

-- ---------------------------------------------------------------------------
-- Injuries are medical data
-- ---------------------------------------------------------------------------
-- The safety officer sees the incident but not the diagnosis.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select ok(
  (select count(*) from public.hse_incidents
   where id = 'ea000006-0000-0000-0000-000000000001') = 1,
  'Company HR can see the safety incident');

select ok(
  not app.has_permission_in_company('employees.read_medical',
    '22222222-2222-2222-2222-222222222211'),
  'Company HR does not hold the medical permission by default');

select is(
  (select count(*)::int from public.hse_injuries),
  0, 'Without the medical permission the injury detail is not visible');

-- The injured person can see their own record.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.hse_injuries),
  1, 'An employee can see their own injury record');

-- ---------------------------------------------------------------------------
-- Anonymous safety reporting carries no reporter
-- ---------------------------------------------------------------------------
select ok(
  (select reported_by_employee_id is null from public.hse_incidents
   where id = 'ea000006-0000-0000-0000-000000000002'),
  'An anonymously reported near miss records no reporter');

select throws_ok(
  $$insert into public.hse_incidents
      (company_id, incident_type, severity, occurred_at, is_anonymous_report,
       reported_by_employee_id, location_detail, description)
    select '22222222-2222-2222-2222-222222222211', 'near_miss', 'near_miss',
           now(), true, e.id, 'Loading bay', 'Test'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0004'$$,
  '22000', 'An anonymously reported incident cannot record who reported it.',
  'An anonymous safety report cannot carry a reporter');

-- ---------------------------------------------------------------------------
-- Anonymous users
-- ---------------------------------------------------------------------------
reset role;
set local role anon;

select throws_ok(
  $$select count(*) from public.disciplinary_cases$$,
  '42501', 'permission denied for table disciplinary_cases',
  'Anonymous users cannot read disciplinary cases');

select throws_ok(
  $$select count(*) from public.whistleblowing_reports$$,
  '42501', 'permission denied for table whistleblowing_reports',
  'Anonymous users cannot read whistleblowing reports directly');

-- But an unauthenticated person must still be able to raise a concern and
-- come back to it. This is the production path for someone with no account,
-- or who does not want to sign in to report something.
select ok(
  (public.submit_anonymous_report(
     '22222222-2222-2222-2222-222222222211', 'safety',
     'The fire exit in the loading bay has been blocked for three days.')
   ->> 'reference') like 'WB-%',
  'An unauthenticated person can raise an anonymous concern');

select throws_ok(
  $$select public.open_anonymous_report('WB-2026-NOSUCHREF', 'ANYCODE')$$,
  '42501', 'That reference and code do not match a report.',
  'An unknown reference and a wrong code are refused identically');

select throws_ok(
  $$select public.submit_anonymous_report(
      '22222222-2222-2222-2222-222222222211', 'safety', 'too short')$$,
  '22000', null,
  'A concern must be described before it can be submitted');

-- ---------------------------------------------------------------------------
-- An employee can lodge a report in their own name, and follow it
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select ok(
  (public.submit_named_report(
     'malpractice',
     'Stock is being written off as damaged and taken home by a supervisor.')
   ->> 'reference') like 'WB-%',
  'An employee can lodge a whistleblowing report in their own name');

select is(
  (select count(*)::int from public.whistleblowing_reports
   where reporter_employee_id is not null),
  1, 'A named reporter can follow the report they lodged');

select ok(
  (select reporter_employee_id = (select id from public.employees
                                   where company_id = '22222222-2222-2222-2222-222222222211'
                                     and employee_number = 'ACA-0004')
   from public.whistleblowing_reports
   where reporter_employee_id is not null),
  'The reporter is taken from the caller, never from the request');

-- They still cannot see anyone else's report, named or anonymous.
select is(
  (select count(*)::int from public.whistleblowing_reports
   where reporter_employee_id is null),
  0, 'A named reporter sees no other reports');

-- ---------------------------------------------------------------------------
-- PPE acknowledgement is the employee's own act
-- ---------------------------------------------------------------------------
-- Issue equipment to a colleague under a known id. The employee cannot even
-- read that row, so the id has to be supplied rather than looked up — which is
-- also how a real attempt would be made.
reset role;
set local role postgres;
insert into public.ppe_issues (id, company_id, employee_id, ppe_type_id, issued_on)
select 'f7000006-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', e.id,
       'e9000006-0000-0000-0000-000000000003', current_date
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002';
reset role;
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select throws_ok(
  $$select public.acknowledge_ppe_issue('f7000006-0000-0000-0000-000000000001')$$,
  '42501', 'You can only acknowledge equipment issued to you',
  'An employee cannot acknowledge equipment issued to somebody else');

select isnt(
  public.acknowledge_ppe_issue(
    (select p.id from public.ppe_issues p
     join public.employees e on e.id = p.employee_id
     where e.employee_number = 'ACA-0004' limit 1)),
  null, 'An employee can acknowledge equipment issued to them');

select * from finish();
rollback;
