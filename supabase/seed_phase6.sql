-- =============================================================================
-- Phase 6 development seed: policies, sanction types, a disciplinary case,
-- a grievance, PPE and a safety incident for Acacia Retail
-- =============================================================================
--
-- The case and grievance below are fictional and deliberately mundane. They
-- exist to exercise the process controls — notice before hearing, separation
-- of investigator and decision-maker, warning expiry — not to model anyone.

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
insert into public.policies (id, company_id, code, title, category, description) values
  ('e1000006-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'CONDUCT', 'Code of conduct', 'conduct',
   'How we expect colleagues to behave towards customers and each other.'),
  ('e1000006-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'HS', 'Health and safety policy', 'safety',
   'Responsibilities for keeping the workplace safe.'),
  ('e1000006-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'WB', 'Speak-up and whistleblowing policy', 'compliance',
   'How to raise a serious concern, and the protection you have when you do.')
on conflict do nothing;

insert into public.policy_versions (
  id, policy_id, version_number, body, effective_from, requires_acknowledgement,
  acknowledgement_due_days, status, approved_by, approved_at, published_at
) values
  ('e2000006-0000-0000-0000-000000000001', 'e1000006-0000-0000-0000-000000000001',
   1, 'Treat customers and colleagues with respect. Handle cash accurately and honestly. Raise concerns early.',
   '2026-01-01', true, 14, 'published',
   '11111111-1111-1111-1111-111111111101', now(), now()),
  ('e2000006-0000-0000-0000-000000000002', 'e1000006-0000-0000-0000-000000000002',
   1, 'Report every incident and near miss. Use the protective equipment issued to you. Stop work that is unsafe.',
   '2026-01-01', true, 7, 'published',
   '11111111-1111-1111-1111-111111111101', now(), now()),
  ('e2000006-0000-0000-0000-000000000003', 'e1000006-0000-0000-0000-000000000003',
   1, 'You can raise a serious concern in confidence or anonymously. Nobody may be treated badly for doing so.',
   '2026-02-01', true, 14, 'published',
   '11111111-1111-1111-1111-111111111101', now(), now())
on conflict do nothing;

-- One employee has acknowledged the code of conduct; the rest have not, so the
-- outstanding-acknowledgement view has something to show.
insert into public.policy_acknowledgements (company_id, version_id, employee_id, method)
select '22222222-2222-2222-2222-222222222211',
       'e2000006-0000-0000-0000-000000000001', e.id, 'in_app'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0001'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Sanction types — validity periods are configuration, not code
-- ---------------------------------------------------------------------------
insert into public.sanction_types (
  id, company_id, code, name, description, default_validity_months,
  severity_rank, ends_employment, requires_hearing
) values
  ('e3000006-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'VERBAL', 'Recorded verbal warning', 'A first, informal step', 6, 1, false, false),
  ('e3000006-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'WRITTEN', 'Written warning', 'Formal written warning', 12, 2, false, true),
  ('e3000006-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'FINAL', 'Final written warning', 'Last stage before dismissal', 12, 3, false, true),
  ('e3000006-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222211',
   'DISMISSAL', 'Dismissal', 'Termination of employment', null, 5, true, true)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- A disciplinary case, mid-process
-- ---------------------------------------------------------------------------
insert into public.disciplinary_cases (
  id, company_id, reference, employee_id, category, severity, summary,
  reported_on, incident_date, status,
  investigator_employee_id, chair_employee_id
)
select 'e4000006-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', 'DC-2026-001',
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0004'),
       'attendance', 'minor',
       'Repeated late arrival at the Avondale branch over a six-week period.',
       '2026-07-06', '2026-06-22', 'awaiting_hearing',
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0002'),
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0001')
on conflict do nothing;

-- The allegation, and evidence that it was actually put to the employee.
insert into public.disciplinary_allegations (
  id, case_id, allegation, policy_version_id, detail, notified_at,
  notified_method, employee_response, responded_at, sort_order
) values (
  'e5000006-0000-0000-0000-000000000001', 'e4000006-0000-0000-0000-000000000001',
  'Arriving after the rostered start time on nine occasions between 18 May and 29 June 2026.',
  'e2000006-0000-0000-0000-000000000001',
  'Recorded against the published roster and the branch clock-in log.',
  '2026-07-08 09:00+02', 'letter',
  'I have been relying on a bus route that was rerouted in May. I have since changed my journey.',
  '2026-07-10 16:30+02', 10
) on conflict do nothing;

insert into public.disciplinary_investigations (
  id, case_id, investigator_employee_id, started_on, completed_on,
  terms_of_reference, findings, recommendation
)
select 'e6000006-0000-0000-0000-000000000001', 'e4000006-0000-0000-0000-000000000001',
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0002'),
       '2026-07-08', '2026-07-15',
       'Establish the attendance record for the period and hear the employee''s explanation.',
       'The clock-in record shows nine late arrivals averaging eleven minutes. The employee raised a transport difficulty which was not reported at the time.',
       'formal_hearing'
on conflict do nothing;

-- A hearing scheduled but not yet held, with notice already given.
insert into public.disciplinary_hearings (
  id, case_id, hearing_number, scheduled_for, location, chair_employee_id,
  employee_notified_at, companion_offered, status
)
select 'e7000006-0000-0000-0000-000000000001', 'e4000006-0000-0000-0000-000000000001',
       1, '2026-08-05 10:00+02', 'Avondale branch office',
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0001'),
       '2026-07-29 09:00+02', true, 'scheduled'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- A grievance
-- ---------------------------------------------------------------------------
insert into public.grievances (
  id, company_id, reference, raised_by_employee_id, category, summary, detail,
  desired_outcome, raised_on, stage, status, handler_employee_id,
  target_resolution_date
)
select 'e8000006-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', 'GR-2026-001',
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0003'),
       'workload',
       'Consistently covering two tills alone during the Saturday peak.',
       'Since the June roster change the second cashier position has not been filled on Saturdays.',
       'A second cashier rostered for the Saturday peak, or an agreed break rotation.',
       '2026-07-20', 'formal', 'under_investigation',
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0001'),
       '2026-08-10'
on conflict do nothing;

insert into public.grievance_actions (grievance_id, action, due_date, status)
values ('e8000006-0000-0000-0000-000000000001',
        'Review the Saturday roster against till coverage for the last eight weeks.',
        '2026-08-03', 'open')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- PPE
-- ---------------------------------------------------------------------------
insert into public.ppe_types (
  id, company_id, code, name, description, replacement_months, requires_fit_test
) values
  ('e9000006-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'GLOVES', 'Cut-resistant gloves', 'For stock handling and box opening', 6, false),
  ('e9000006-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'BOOTS', 'Safety footwear', 'Steel toe, non-slip sole', 24, true),
  ('e9000006-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'HIVIS', 'High-visibility vest', 'For the loading bay', 12, false)
on conflict do nothing;

insert into public.ppe_issues (id, company_id, employee_id, ppe_type_id, issued_on, size)
select 'ec000006-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', e.id,
       'e9000006-0000-0000-0000-000000000001', current_date - 150, 'M'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

-- A second holder, so the "you can only acknowledge your own equipment" rule
-- has something to be tested against.
insert into public.ppe_issues (id, company_id, employee_id, ppe_type_id, issued_on, size)
select 'ec000006-0000-0000-0000-000000000002',
       '22222222-2222-2222-2222-222222222211', e.id,
       'e9000006-0000-0000-0000-000000000003', current_date - 20, 'L'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- A safety incident with an open corrective action, and a near miss
-- ---------------------------------------------------------------------------
insert into public.hse_incidents (
  id, company_id, reference, incident_type, severity, occurred_at,
  reported_by_employee_id, location_detail, description, immediate_action,
  people_involved_count, status
)
select 'ea000006-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', 'INC-2026-001', 'injury', 'minor',
       '2026-07-14 11:20+02',
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0002'),
       'Avondale branch — stock room, shelving bay 3',
       'A colleague cut their hand on a box cutter while opening stock.',
       'First aid administered on site; the cutter was withdrawn from use.',
       1, 'actions_open'
on conflict do nothing;

insert into public.hse_incident_people (incident_id, employee_id, involvement)
select 'ea000006-0000-0000-0000-000000000001', e.id, 'injured'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

insert into public.hse_injuries (
  company_id, incident_id, employee_id, injury_type, body_part, description,
  treatment, days_lost, restricted_duties
)
select '22222222-2222-2222-2222-222222222211', 'ea000006-0000-0000-0000-000000000001',
       e.id, 'cut', 'Left hand, index finger',
       'Superficial laceration, dressed on site.', 'first_aid', 0, false
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

insert into public.hse_investigations (
  incident_id, started_on, completed_on, immediate_cause, root_cause,
  system_failures, findings
) values (
  'ea000006-0000-0000-0000-000000000001', '2026-07-14', '2026-07-18',
  'A retractable blade had been taped in the open position.',
  'Safety knives were not available in the stock room, so staff modified the cutters they had.',
  'PPE and tool provision for the stock room was never reviewed after the layout change.',
  'No individual fault. The provision of tools was inadequate for the task.'
) on conflict do nothing;

insert into public.hse_actions (
  company_id, incident_id, action, action_type, control_level,
  owner_employee_id, due_date, priority, status
)
select '22222222-2222-2222-2222-222222222211', 'ea000006-0000-0000-0000-000000000001',
       'Issue self-retracting safety knives to the stock room and withdraw all taped cutters.',
       'corrective', 'engineering', e.id, current_date + 10, 'high', 'open'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0001'
on conflict do nothing;

-- A near miss, reported anonymously — no reporter recorded at all.
insert into public.hse_incidents (
  id, company_id, reference, incident_type, severity, occurred_at,
  is_anonymous_report, location_detail, description, status
) values (
  'ea000006-0000-0000-0000-000000000002',
  '22222222-2222-2222-2222-222222222211', 'INC-2026-002', 'near_miss', 'near_miss',
  '2026-07-21 16:45+02', true,
  'Avondale branch — loading bay',
  'A pallet was left blocking the fire exit for most of the afternoon shift.',
  'reported'
) on conflict do nothing;

insert into public.hse_inspections (
  id, company_id, reference, inspection_type, area, scheduled_for,
  carried_out_on, inspector_employee_id, score, max_score, summary, status,
  next_due_on
)
select 'eb000006-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', 'INSP-2026-Q3', 'workplace',
       'Avondale branch', '2026-07-10', '2026-07-10',
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0001'),
       42, 50, 'Generally well kept. Two findings on stock room housekeeping.',
       'completed', '2026-10-10'
on conflict do nothing;

insert into public.hse_inspection_findings (inspection_id, finding, risk_rating, location)
values
  ('eb000006-0000-0000-0000-000000000001',
   'Boxes stacked above shoulder height in bay 3.', 'medium', 'Stock room'),
  ('eb000006-0000-0000-0000-000000000001',
   'Fire extinguisher inspection tag out of date.', 'high', 'Loading bay')
on conflict do nothing;
