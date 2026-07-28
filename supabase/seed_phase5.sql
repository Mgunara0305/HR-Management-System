-- =============================================================================
-- Phase 5 development seed: recruitment, onboarding, probation, performance,
-- training and succession for Acacia Retail
-- =============================================================================
--
-- Employees are looked up by employee_number rather than hardcoded UUIDs, so
-- this seed survives changes to the Phase 2 seed.
--
-- Every rating scale, competency weight and skill level below is illustrative
-- development data. Performance and succession decisions about real people
-- must be configured deliberately by the organisation.

-- ---------------------------------------------------------------------------
-- Rating scale (configuration, not code)
-- ---------------------------------------------------------------------------
insert into public.rating_scales (id, company_id, code, name, description) values
  ('b1000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'PERF5', 'Five-point performance scale',
   'Development placeholder. Confirm wording and expectations with HR before use.')
on conflict do nothing;

insert into public.rating_scale_points
  (scale_id, value, label, description, evidence_expectation, sort_order) values
  ('b1000005-0000-0000-0000-000000000001', 1, 'Below expectations',
   'Consistently short of the agreed standard', 'Specific examples and dates', 10),
  ('b1000005-0000-0000-0000-000000000001', 2, 'Partially meets',
   'Meets some of the agreed standard', 'Specific examples', 20),
  ('b1000005-0000-0000-0000-000000000001', 3, 'Meets expectations',
   'Delivers the agreed standard', 'Summary of delivery', 30),
  ('b1000005-0000-0000-0000-000000000001', 4, 'Exceeds expectations',
   'Regularly beyond the agreed standard', 'At least one documented example', 40),
  ('b1000005-0000-0000-0000-000000000001', 5, 'Outstanding',
   'Far beyond the standard, with wider impact',
   'Documented evidence required before this rating can be finalised', 50)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Competencies
-- ---------------------------------------------------------------------------
insert into public.competency_frameworks (id, company_id, code, name, description) values
  ('b2000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'CORE', 'Core competencies', 'Applies to all employees')
on conflict do nothing;

insert into public.competencies (id, framework_id, code, name, description, category, weight, sort_order) values
  ('b2000005-0000-0000-0000-000000000011', 'b2000005-0000-0000-0000-000000000001',
   'CUST', 'Customer focus', 'Puts the customer at the centre of decisions', 'core', 2, 10),
  ('b2000005-0000-0000-0000-000000000012', 'b2000005-0000-0000-0000-000000000001',
   'TEAM', 'Teamwork', 'Works well with colleagues across the business', 'core', 1.5, 20),
  ('b2000005-0000-0000-0000-000000000013', 'b2000005-0000-0000-0000-000000000001',
   'ACCT', 'Accountability', 'Owns commitments and outcomes', 'core', 1.5, 30),
  ('b2000005-0000-0000-0000-000000000014', 'b2000005-0000-0000-0000-000000000001',
   'SAFE', 'Safety and compliance', 'Follows procedure and raises concerns', 'core', 1, 40)
on conflict do nothing;

insert into public.competency_assignments (framework_id, company_id, priority) values
  ('b2000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211', 10)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Performance cycle 2026
-- ---------------------------------------------------------------------------
insert into public.performance_cycles (
  id, company_id, code, name, cycle_type, period_start, period_end,
  rating_scale_id, goal_weight_percent, competency_weight_percent,
  require_evidence_for_top_ratings, min_evidence_items, require_calibration,
  self_assessment_due, manager_review_due, calibration_due, status, opened_at
) values (
  'b3000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
  'PC-2026', 'Performance year 2026', 'annual', '2026-01-01', '2026-12-31',
  'b1000005-0000-0000-0000-000000000001', 70, 30,
  true, 1, true,
  '2026-11-15', '2026-11-30', '2026-12-10', 'manager_review', now()
) on conflict do nothing;

-- Participants: the four Acacia employees with reviewers set to their manager.
insert into public.performance_cycle_participants (cycle_id, employee_id, reviewer_employee_id)
select 'b3000005-0000-0000-0000-000000000001', e.id,
       (select a.manager_employee_id from public.employee_assignments a
        where a.employee_id = e.id and a.effective_to is null limit 1)
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number in ('ACA-0001','ACA-0002','ACA-0003','ACA-0004')
on conflict do nothing;

-- Goals for ACA-0004 (Nyasha), the employee used throughout the test suites.
insert into public.employee_goals (
  id, company_id, cycle_id, employee_id, title, description, goal_type,
  measure, target_value, unit, weight, start_date, due_date, status,
  progress_percent, agreed_at, sort_order
)
select
  g.id, '22222222-2222-2222-2222-222222222211',
  'b3000005-0000-0000-0000-000000000001', e.id,
  g.title, g.description, g.goal_type, g.measure, g.target_value, g.unit,
  g.weight, '2026-01-01', '2026-12-31', 'agreed', g.progress, now(), g.sort_order
from public.employees e
cross join (values
  ('b4000005-0000-0000-0000-000000000001'::uuid, 'Till accuracy',
   'Keep till variances within the agreed tolerance', 'kpi',
   'Variance incidents per quarter', 2::numeric, 'incidents', 3::numeric, 85::numeric, 10),
  ('b4000005-0000-0000-0000-000000000002'::uuid, 'Customer service score',
   'Maintain the branch customer satisfaction score', 'kpi',
   'Average survey score', 4.2::numeric, 'score', 2::numeric, 90::numeric, 20),
  ('b4000005-0000-0000-0000-000000000003'::uuid, 'Complete stock handling training',
   'Finish the stock handling course and apply it on the floor', 'development',
   'Course completed', 1::numeric, 'completion', 1::numeric, 100::numeric, 30)
) as g(id, title, description, goal_type, measure, target_value, unit, weight, progress, sort_order)
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

-- Evidence behind the ratings, so the top rating below is defensible.
insert into public.performance_evidence (
  company_id, employee_id, cycle_id, goal_id, evidence_type, title, detail, evidence_date
)
select '22222222-2222-2222-2222-222222222211', e.id,
       'b3000005-0000-0000-0000-000000000001', v.goal_id, v.kind, v.title, v.detail, v.on_date
from public.employees e
cross join (values
  ('b4000005-0000-0000-0000-000000000001'::uuid, 'metric', 'Q1–Q3 till variance report',
   'One variance incident recorded across three quarters, against a target of two.',
   '2026-10-01'::date),
  ('b4000005-0000-0000-0000-000000000002'::uuid, 'feedback', 'Customer commendation',
   'Written commendation from a customer forwarded by the branch manager.',
   '2026-08-14'::date),
  ('b4000005-0000-0000-0000-000000000003'::uuid, 'achievement', 'Stock handling certificate',
   'Completed the stock handling course with a pass.', '2026-09-30'::date)
) as v(goal_id, kind, title, detail, on_date)
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

-- Evidence against a competency rather than a goal. Evidence counts are
-- derived from these rows (migration 50), so a rating claiming evidence must
-- have a record like this behind it.
insert into public.performance_evidence (
  company_id, employee_id, cycle_id, competency_id, evidence_type, title,
  detail, evidence_date
)
select '22222222-2222-2222-2222-222222222211', e.id,
       'b3000005-0000-0000-0000-000000000001',
       'b2000005-0000-0000-0000-000000000011', 'feedback',
       'Customer focus observed on the floor',
       'Branch manager recorded two occasions of de-escalating a complaint well.',
       '2026-07-30'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

-- The review itself, mid-flight at manager review.
insert into public.performance_reviews (
  id, company_id, cycle_id, employee_id, reviewer_employee_id, status,
  self_comment, self_submitted_at
)
select 'b5000005-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211',
       'b3000005-0000-0000-0000-000000000001', e.id,
       (select a.manager_employee_id from public.employee_assignments a
        where a.employee_id = e.id and a.effective_to is null limit 1),
       'manager_review',
       'A steady year. I kept till variances low and completed the stock handling course.',
       now()
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

-- Ratings: weights 3 / 2 / 1 on goals, scores 4 / 5 / 4 out of 5.
insert into public.review_goal_ratings
  (review_id, goal_id, self_score, manager_score, manager_comment, evidence_count) values
  ('b5000005-0000-0000-0000-000000000001', 'b4000005-0000-0000-0000-000000000001',
   4, 4, 'One variance against a target of two.', 1),
  ('b5000005-0000-0000-0000-000000000001', 'b4000005-0000-0000-0000-000000000002',
   5, 5, 'Sustained above target, with a written commendation.', 1),
  ('b5000005-0000-0000-0000-000000000001', 'b4000005-0000-0000-0000-000000000003',
   4, 4, 'Course completed and applied on the floor.', 1)
on conflict do nothing;

insert into public.review_competency_ratings
  (review_id, competency_id, self_score, manager_score, manager_comment, evidence_count) values
  ('b5000005-0000-0000-0000-000000000001', 'b2000005-0000-0000-0000-000000000011', 4, 4, 'Consistent with customers.', 1),
  ('b5000005-0000-0000-0000-000000000001', 'b2000005-0000-0000-0000-000000000012', 4, 3, 'Room to support newer colleagues.', 0),
  ('b5000005-0000-0000-0000-000000000001', 'b2000005-0000-0000-0000-000000000013', 4, 4, 'Owns commitments.', 0),
  ('b5000005-0000-0000-0000-000000000001', 'b2000005-0000-0000-0000-000000000014', 3, 3, 'Follows procedure.', 0)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Recruitment configuration
-- ---------------------------------------------------------------------------
insert into public.recruitment_stages
  (id, company_id, code, name, stage_order, stage_kind, is_terminal, requires_score) values
  ('b6000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211', 'APPLIED',    'Applied',      10, 'applied',   false, false),
  ('b6000005-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211', 'SCREEN',     'Screening',    20, 'screening', false, true),
  ('b6000005-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211', 'INTERVIEW1', 'First interview', 30, 'interview', false, true),
  ('b6000005-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222211', 'INTERVIEW2', 'Final interview', 40, 'interview', false, true),
  ('b6000005-0000-0000-0000-000000000005', '22222222-2222-2222-2222-222222222211', 'CHECKS',     'Background checks', 50, 'check',  false, false),
  ('b6000005-0000-0000-0000-000000000006', '22222222-2222-2222-2222-222222222211', 'OFFER',      'Offer',        60, 'offer',     false, false),
  ('b6000005-0000-0000-0000-000000000007', '22222222-2222-2222-2222-222222222211', 'HIRED',      'Hired',        70, 'hired',     true,  false),
  ('b6000005-0000-0000-0000-000000000008', '22222222-2222-2222-2222-222222222211', 'REJECTED',   'Not selected', 80, 'rejected',  true,  false)
on conflict do nothing;

insert into public.interview_criteria
  (id, company_id, code, name, description, weight, max_score, sort_order) values
  ('b7000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'EXP', 'Relevant experience', 'Depth of experience for this role', 2, 5, 10),
  ('b7000005-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'CUST', 'Customer handling', 'Evidence of handling customers well', 2, 5, 20),
  ('b7000005-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'NUM', 'Numeracy', 'Accuracy with cash and figures', 1.5, 5, 30),
  ('b7000005-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222211',
   'FIT', 'Values alignment', 'Alignment with how we work', 1, 5, 40)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- A live vacancy with candidates
-- ---------------------------------------------------------------------------
insert into public.workforce_requests (
  id, company_id, reference, department_id, position_id, grade_id, job_title,
  headcount, employment_type, request_type, justification, is_budgeted,
  budget_amount, currency_code, required_by, status, decided_at, decision_note
) values (
  'b8000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
  'WR-2026-001', '22222222-2222-2222-2222-222222222253',
  '22222222-2222-2222-2222-2222222222a3', '22222222-2222-2222-2222-222222222291',
  'Cashier', 2, 'permanent', 'new',
  'Two additional tills opening at the Avondale branch for the festive period.',
  true, 12000, 'USD', '2026-09-01', 'approved', now(),
  'Approved against the retail expansion budget.'
) on conflict do nothing;

insert into public.vacancies (
  id, company_id, workforce_request_id, reference, title, position_id,
  department_id, grade_id, employment_type, headcount, summary, requirements,
  min_salary, max_salary, salary_currency, opened_on, target_start_date, status
) values (
  'b9000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
  'b8000005-0000-0000-0000-000000000001', 'VAC-2026-001', 'Cashier',
  '22222222-2222-2222-2222-2222222222a3', '22222222-2222-2222-2222-222222222253',
  '22222222-2222-2222-2222-222222222291', 'permanent', 2,
  'Serving customers and handling payments at the Avondale branch.',
  'Numerate, comfortable with customers, previous retail experience welcome.',
  350, 600, 'USD', '2026-07-01', '2026-09-01', 'open'
) on conflict do nothing;

insert into public.job_postings
  (vacancy_id, channel, advert_title, advert_body, opens_on, closes_on, is_published, published_at) values
  ('b9000005-0000-0000-0000-000000000001', 'both', 'Cashier — Avondale',
   'We are looking for two cashiers to join our Avondale branch.',
   '2026-07-01', '2026-08-15', true, now())
on conflict do nothing;

insert into public.candidates (
  id, company_id, reference, first_name, surname, email, phone, source,
  current_employer, current_job_title, years_experience, highest_qualification,
  consent_given, consent_at, retention_until
) values
  ('ba000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'CAND-0001', 'Tapiwa', 'Chirwa', 'tapiwa.chirwa@example.com', '+263771000001',
   'job_board', 'Retail Mart', 'Cashier', 3.5, 'Diploma in Business',
   true, now(), '2028-07-01'),
  ('ba000005-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'CAND-0002', 'Rutendo', 'Ncube', 'rutendo.ncube@example.com', '+263771000002',
   'referral', 'Fresh Foods', 'Till Supervisor', 5, 'Certificate in Retail',
   true, now(), '2028-07-01'),
  ('ba000005-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'CAND-0003', 'Simba', 'Moyo', 'simba.moyo@example.com', '+263771000003',
   'direct', null, null, 0.5, 'O Levels', true, now(), '2028-07-01')
on conflict do nothing;

insert into public.applications (
  id, company_id, vacancy_id, candidate_id, reference, stage_id, status,
  applied_at, screening_score
) values
  ('bb000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'b9000005-0000-0000-0000-000000000001', 'ba000005-0000-0000-0000-000000000001',
   'APP-0001', 'b6000005-0000-0000-0000-000000000004', 'active', '2026-07-05', 78),
  ('bb000005-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'b9000005-0000-0000-0000-000000000001', 'ba000005-0000-0000-0000-000000000002',
   'APP-0002', 'b6000005-0000-0000-0000-000000000006', 'active', '2026-07-06', 88),
  ('bb000005-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'b9000005-0000-0000-0000-000000000001', 'ba000005-0000-0000-0000-000000000003',
   'APP-0003', 'b6000005-0000-0000-0000-000000000008', 'rejected', '2026-07-07', 41)
on conflict do nothing;

update public.applications
   set rejection_reason = 'Does not yet meet the minimum experience for this role.',
       rejected_at = now()
 where id = 'bb000005-0000-0000-0000-000000000003'
   and rejection_reason is null;

insert into public.interviews (
  id, application_id, stage_id, round_number, interview_type,
  scheduled_start, scheduled_end, location, status, outcome
) values
  ('bc000005-0000-0000-0000-000000000001', 'bb000005-0000-0000-0000-000000000002',
   'b6000005-0000-0000-0000-000000000003', 1, 'panel',
   '2026-07-20 09:00+02', '2026-07-20 10:00+02', 'Avondale branch', 'completed', 'proceed')
on conflict do nothing;

insert into public.interview_panellists (id, interview_id, employee_id, is_lead, has_submitted)
select 'bd000005-0000-0000-0000-000000000001', 'bc000005-0000-0000-0000-000000000001', e.id, true, true
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0001'
on conflict do nothing;

insert into public.interview_scorecards
  (id, interview_id, panellist_id, recommendation, strengths, concerns) values
  ('be000005-0000-0000-0000-000000000001', 'bc000005-0000-0000-0000-000000000001',
   'bd000005-0000-0000-0000-000000000001', 'yes',
   'Five years on tills, calm with difficult customers.',
   'Will need our stock system training.')
on conflict do nothing;

-- Scores: 4,5,4,4 against weights 2,2,1.5,1 with max 5 → the trigger computes
-- the weighted percentage, which is what the pgTAP suite asserts.
insert into public.interview_scores (scorecard_id, criterion_id, score, comment) values
  ('be000005-0000-0000-0000-000000000001', 'b7000005-0000-0000-0000-000000000001', 4, 'Five years relevant.'),
  ('be000005-0000-0000-0000-000000000001', 'b7000005-0000-0000-0000-000000000002', 5, 'Excellent examples.'),
  ('be000005-0000-0000-0000-000000000001', 'b7000005-0000-0000-0000-000000000003', 4, 'Accurate in the exercise.'),
  ('be000005-0000-0000-0000-000000000001', 'b7000005-0000-0000-0000-000000000004', 4, 'Good fit.')
on conflict do nothing;

insert into public.background_checks
  (application_id, check_type, provider, requested_at, completed_at, status) values
  ('bb000005-0000-0000-0000-000000000002', 'reference', 'Fresh Foods HR', now(), now(), 'clear'),
  ('bb000005-0000-0000-0000-000000000002', 'identity', 'Internal', now(), now(), 'clear')
on conflict do nothing;

insert into public.job_offers (
  id, company_id, application_id, reference, job_title, position_id, grade_id,
  department_id, employment_type, basic_salary, currency_code, pay_frequency,
  probation_months, proposed_start_date, status, expires_on
) values (
  'bf000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
  'bb000005-0000-0000-0000-000000000002', 'OFF-2026-001', 'Cashier',
  '22222222-2222-2222-2222-2222222222a3', '22222222-2222-2222-2222-222222222291',
  '22222222-2222-2222-2222-222222222253', 'permanent', 520, 'USD', 'monthly',
  3, '2026-09-01', 'pending_approval', '2026-08-20'
) on conflict do nothing;

insert into public.talent_pools (id, company_id, name, description) values
  ('c0000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'Retail front line', 'Strong candidates for future cashier and floor roles')
on conflict do nothing;

insert into public.talent_pool_members (pool_id, candidate_id, note) values
  ('c0000005-0000-0000-0000-000000000001', 'ba000005-0000-0000-0000-000000000001',
   'Strong at final interview but second choice for this vacancy.')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Onboarding template
-- ---------------------------------------------------------------------------
insert into public.onboarding_templates (id, company_id, code, name, description, is_default) values
  ('c1000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'STD-RETAIL', 'Standard retail onboarding', 'Applies to branch-based hires', true)
on conflict do nothing;

insert into public.onboarding_template_tasks (
  id, template_id, code, title, description, task_order, owner_role,
  due_offset_days, is_mandatory, requires_evidence, depends_on_task_id
) values
  ('c2000005-0000-0000-0000-000000000001', 'c1000005-0000-0000-0000-000000000001',
   'CONTRACT', 'Signed contract returned', 'Collect the signed contract', 10, 'hr', 0, true, true, null),
  ('c2000005-0000-0000-0000-000000000002', 'c1000005-0000-0000-0000-000000000001',
   'IDDOCS', 'Identity documents verified', 'Verify national ID and qualifications', 20, 'hr', 1, true, true, null),
  ('c2000005-0000-0000-0000-000000000003', 'c1000005-0000-0000-0000-000000000001',
   'PAYROLL', 'Payroll and bank details captured', 'Capture bank and statutory details', 30, 'finance', 3, true, false,
   'c2000005-0000-0000-0000-000000000001'),
  ('c2000005-0000-0000-0000-000000000004', 'c1000005-0000-0000-0000-000000000001',
   'SYSTEMS', 'System access created', 'Create the till and email accounts', 40, 'it', 2, true, false,
   'c2000005-0000-0000-0000-000000000002'),
  ('c2000005-0000-0000-0000-000000000005', 'c1000005-0000-0000-0000-000000000001',
   'INDUCT', 'Induction completed', 'Health, safety and company induction', 50, 'hr', 5, true, false, null),
  ('c2000005-0000-0000-0000-000000000006', 'c1000005-0000-0000-0000-000000000001',
   'BUDDY', 'Buddy assigned', 'Introduce the new starter to their buddy', 60, 'line_manager', 1, false, false, null)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Skills, training
-- ---------------------------------------------------------------------------
insert into public.skills (id, company_id, code, name, description, category,
                           rating_scale_id, is_certifiable, expires_after_months) values
  ('c3000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'TILL', 'Till operation', 'Operating the point of sale accurately', 'technical',
   'b1000005-0000-0000-0000-000000000001', false, null),
  ('c3000005-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'STOCK', 'Stock handling', 'Receiving, storing and rotating stock', 'technical',
   'b1000005-0000-0000-0000-000000000001', true, 24),
  ('c3000005-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'FIRSTAID', 'First aid', 'Workplace first aid', 'compliance',
   'b1000005-0000-0000-0000-000000000001', true, 36),
  ('c3000005-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222211',
   'CUSTSVC', 'Customer service', 'Handling customers and complaints', 'behavioural',
   'b1000005-0000-0000-0000-000000000001', false, null)
on conflict do nothing;

insert into public.role_skill_requirements
  (company_id, skill_id, position_id, required_level, is_mandatory) values
  ('22222222-2222-2222-2222-222222222211', 'c3000005-0000-0000-0000-000000000001',
   '22222222-2222-2222-2222-2222222222a3', 4, true),
  ('22222222-2222-2222-2222-222222222211', 'c3000005-0000-0000-0000-000000000002',
   '22222222-2222-2222-2222-2222222222a3', 3, true),
  ('22222222-2222-2222-2222-222222222211', 'c3000005-0000-0000-0000-000000000004',
   '22222222-2222-2222-2222-2222222222a3', 4, true),
  ('22222222-2222-2222-2222-222222222211', 'c3000005-0000-0000-0000-000000000003',
   '22222222-2222-2222-2222-2222222222a3', 2, false)
on conflict do nothing;

-- ACA-0004 sits below the required level on two skills, which is what
-- analyse_skill_gaps should surface.
insert into public.employee_skills
  (company_id, employee_id, skill_id, current_level, assessed_on, assessment_method)
select '22222222-2222-2222-2222-222222222211', e.id, v.skill, v.level, '2026-06-30', 'manager'
from public.employees e
cross join (values
  ('c3000005-0000-0000-0000-000000000001'::uuid, 4::numeric),
  ('c3000005-0000-0000-0000-000000000002'::uuid, 1::numeric),
  ('c3000005-0000-0000-0000-000000000004'::uuid, 3::numeric)
) as v(skill, level)
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

insert into public.training_providers (id, company_id, name, contact_email, is_accredited) values
  ('c4000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'Harare Retail Academy', 'training@example.com', true)
on conflict do nothing;

insert into public.training_courses (
  id, company_id, provider_id, code, title, description, delivery_mode,
  duration_hours, cost_per_participant, currency_code, is_certifiable,
  certificate_valid_months
) values
  ('c5000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'c4000005-0000-0000-0000-000000000001', 'STK-101', 'Stock handling essentials',
   'Receiving, storing and rotating stock safely', 'classroom', 16, 85, 'USD', true, 24),
  ('c5000005-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'c4000005-0000-0000-0000-000000000001', 'FA-101', 'Workplace first aid',
   'Certified workplace first aid', 'classroom', 24, 140, 'USD', true, 36)
on conflict do nothing;

insert into public.training_course_skills (course_id, skill_id, target_level) values
  ('c5000005-0000-0000-0000-000000000001', 'c3000005-0000-0000-0000-000000000002', 3),
  ('c5000005-0000-0000-0000-000000000002', 'c3000005-0000-0000-0000-000000000003', 3)
on conflict do nothing;

insert into public.training_budgets
  (id, company_id, department_id, financial_year, budget_amount, currency_code) values
  ('c6000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   '22222222-2222-2222-2222-222222222253', 2026, 5000, 'USD')
on conflict do nothing;

insert into public.training_sessions (
  id, company_id, course_id, provider_id, reference, starts_at, ends_at,
  location, trainer_name, max_participants, cost_total, currency_code,
  budget_id, status
) values (
  'c7000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
  'c5000005-0000-0000-0000-000000000001', 'c4000005-0000-0000-0000-000000000001',
  'TRN-2026-001', '2026-09-14 08:00+02', '2026-09-15 16:00+02',
  'Harare Retail Academy', 'M. Chikwanha', 2, 170, 'USD',
  'c6000005-0000-0000-0000-000000000001', 'scheduled'
) on conflict do nothing;

insert into public.training_enrolments (session_id, employee_id, status, nominated_at)
select 'c7000005-0000-0000-0000-000000000001', e.id, 'confirmed', now()
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Succession
-- ---------------------------------------------------------------------------
insert into public.critical_roles (
  id, company_id, position_id, employee_id, title, department_id, criticality,
  reason, impact_if_vacant, vacancy_risk, minimum_successors, review_due
)
select 'c8000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
       '22222222-2222-2222-2222-2222222222a1', e.id, 'HR Manager',
       '22222222-2222-2222-2222-222222222251', 'critical',
       'Single point of accountability for HR across the company.',
       'Recruitment, payroll input and employee relations would stall.',
       'medium', 2, '2027-01-31'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0001'
on conflict do nothing;

insert into public.succession_candidates (
  critical_role_id, employee_id, readiness, readiness_note, strengths,
  development_needs, supporting_review_id
)
select 'c8000005-0000-0000-0000-000000000001', e.id, 'ready_1_2_years',
       'Strong operationally; needs exposure to employee relations casework.',
       'Detail, process discipline, trusted by the branch teams.',
       'Employee relations, disciplinary process, budgeting.',
       null
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002'
on conflict do nothing;

insert into public.career_paths (
  id, company_id, name, description, from_position_id, to_position_id, typical_years, requirements
) values (
  'c9000005-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
  'Cashier to HR Officer', 'A route from the shop floor into HR',
  '22222222-2222-2222-2222-2222222222a3', '22222222-2222-2222-2222-2222222222a2',
  3, 'Completed HR certificate, two years'' service, sustained meets-expectations rating.'
) on conflict do nothing;

insert into public.retention_assessments (
  company_id, employee_id, assessed_on, risk_level, impact_level, reasoning, retention_actions
)
select '22222222-2222-2222-2222-222222222211', e.id, current_date, 'medium', 'high',
       'Holds the only current knowledge of the branch stock system and has asked about progression twice this year.',
       'Agree a development plan and confirm the career path to HR Officer.'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002'
on conflict do nothing;
