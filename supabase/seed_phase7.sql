-- =============================================================================
-- Phase 7 development seed: assets, expense rates and a claim, helpdesk,
-- a survey, recognition and letter templates for Acacia Retail
-- =============================================================================
--
-- ⚠ The per diem and mileage rates below are ILLUSTRATIVE DEVELOPMENT VALUES.
-- They are not any organisation's approved rates and must be replaced with
-- authorised figures, carrying a source reference and an approver, before
-- anybody is reimbursed against them. Same rule as the payroll statutory
-- rates (R-020).

-- ---------------------------------------------------------------------------
-- Assets
-- ---------------------------------------------------------------------------
insert into public.asset_categories
  (id, company_id, code, name, description, requires_return, useful_life_months) values
  ('11000007-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'IT', 'IT equipment', 'Laptops, tablets and peripherals', true, 48),
  ('11000007-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'PHONE', 'Mobile phones', 'Company handsets and SIMs', true, 24),
  ('11000007-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'UNIFORM', 'Uniform', 'Branded workwear', false, 12),
  ('11000007-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222211',
   'KEYS', 'Keys and access cards', 'Branch keys, safe keys, access cards', true, null)
on conflict do nothing;

insert into public.assets (
  id, company_id, category_id, asset_tag, name, serial_number, make, model,
  purchase_date, purchase_cost, currency_code, condition, status
) values
  ('12000007-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   '11000007-0000-0000-0000-000000000001', 'ACA-IT-0001', 'Branch laptop',
   'SN-LAP-77120', 'Lenovo', 'ThinkPad E14', '2025-03-11', 780, 'USD', 'good', 'available'),
  ('12000007-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   '11000007-0000-0000-0000-000000000002', 'ACA-PH-0004', 'Supervisor handset',
   'SN-PH-30188', 'Samsung', 'A15', '2026-01-20', 165, 'USD', 'good', 'available'),
  ('12000007-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   '11000007-0000-0000-0000-000000000004', 'ACA-KEY-0012', 'Avondale front key set',
   null, null, null, '2024-06-01', 25, 'USD', 'good', 'available')
on conflict do nothing;

-- One asset issued and acknowledged, one issued and not yet acknowledged.
insert into public.asset_assignments (
  id, company_id, asset_id, employee_id, issued_on, purpose,
  condition_on_issue, acknowledged_at, status
)
select '13000007-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211',
       '12000007-0000-0000-0000-000000000001', e.id, current_date - 90,
       'Branch stock and roster administration', 'good', now(), 'issued'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002'
on conflict do nothing;

insert into public.asset_assignments (
  id, company_id, asset_id, employee_id, issued_on, purpose,
  condition_on_issue, expected_return_date, status
)
select '13000007-0000-0000-0000-000000000002',
       '22222222-2222-2222-2222-222222222211',
       '12000007-0000-0000-0000-000000000003', e.id, current_date - 10,
       'Opening and closing the Avondale branch', 'good', current_date + 180, 'issued'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Expense rates and categories — ILLUSTRATIVE VALUES, see the banner above
-- ---------------------------------------------------------------------------
insert into public.per_diem_rates (
  id, company_id, destination_type, daily_amount, currency_code,
  accommodation_provided_amount, meals_provided_amount,
  effective_from, source_reference
) values
  ('14000007-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'domestic', 45, 'USD', 25, 20, '2026-01-01',
   'DEVELOPMENT PLACEHOLDER — replace with the approved schedule'),
  ('14000007-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'regional', 90, 'USD', 55, 40, '2026-01-01',
   'DEVELOPMENT PLACEHOLDER — replace with the approved schedule'),
  ('14000007-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'international', 150, 'USD', 95, 70, '2026-01-01',
   'DEVELOPMENT PLACEHOLDER — replace with the approved schedule')
on conflict do nothing;

insert into public.mileage_rates (
  id, company_id, vehicle_type, rate_per_km, currency_code,
  threshold_km, rate_above_threshold, effective_from, source_reference
) values
  ('15000007-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'private_car', 0.45, 'USD', 500, 0.25, '2026-01-01',
   'DEVELOPMENT PLACEHOLDER — replace with the approved rate'),
  ('15000007-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'motorcycle', 0.24, 'USD', null, null, '2026-01-01',
   'DEVELOPMENT PLACEHOLDER — replace with the approved rate')
on conflict do nothing;

insert into public.expense_categories (
  id, company_id, code, name, requires_receipt, receipt_threshold, max_per_claim
) values
  ('16000007-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'TRAVEL', 'Travel and transport', true, 5, 1500),
  ('16000007-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'ACCOM', 'Accommodation', true, 0, 2000),
  ('16000007-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'MEALS', 'Meals and subsistence', false, null, 400),
  ('16000007-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222211',
   'SUPPLIES', 'Branch supplies', true, 10, 500)
on conflict do nothing;

-- A trip, and a claim against it awaiting review.
insert into public.travel_requests (
  id, company_id, reference, employee_id, purpose, destination, destination_type,
  depart_on, return_on, transport_mode, accommodation_required, status, approved_at
)
select '17000007-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', 'TR-2026-001', e.id,
       'Regional stock-take support at the Bulawayo branch', 'Bulawayo',
       'domestic', '2026-07-13', '2026-07-16', 'Company vehicle', true,
       'approved', now()
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002'
on conflict do nothing;

insert into public.expense_claims (
  id, company_id, reference, employee_id, travel_request_id, title,
  claim_period_start, claim_period_end, currency_code, status, submitted_at
)
select '18000007-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', 'EXP-2026-001', e.id,
       '17000007-0000-0000-0000-000000000001',
       'Bulawayo stock-take, 13–16 July', '2026-07-13', '2026-07-16',
       'USD', 'submitted', now()
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002'
on conflict do nothing;

-- Per diem and mileage lines are priced by the database from the rates above.
insert into public.expense_lines (
  claim_id, category_id, line_type, expense_date, description,
  amount_claimed, currency_code, per_diem_days
) values (
  '18000007-0000-0000-0000-000000000001',
  '16000007-0000-0000-0000-000000000003', 'per_diem', '2026-07-13',
  'Subsistence, four days at the domestic rate', 0, 'USD', 4
) on conflict do nothing;

insert into public.expense_lines (
  claim_id, category_id, line_type, expense_date, description,
  amount_claimed, currency_code, distance_km, journey_from, journey_to
) values (
  '18000007-0000-0000-0000-000000000001',
  '16000007-0000-0000-0000-000000000001', 'mileage', '2026-07-13',
  'Harare to Bulawayo and return', 0, 'USD', 880, 'Harare', 'Bulawayo'
) on conflict do nothing;

insert into public.expense_lines (
  claim_id, category_id, line_type, expense_date, description, merchant,
  amount_claimed, currency_code
) values (
  '18000007-0000-0000-0000-000000000001',
  '16000007-0000-0000-0000-000000000002', 'receipt', '2026-07-13',
  'Three nights, Bulawayo', 'Rainbow Hotel', 240, 'USD'
) on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Helpdesk
-- ---------------------------------------------------------------------------
insert into public.helpdesk_categories
  (id, company_id, code, name, description, default_priority, is_confidential) values
  ('19000007-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'PAY', 'Pay and payslips', 'Questions about pay, payslips and deductions', 'high', true),
  ('19000007-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'LEAVE', 'Leave and absence', 'Leave balances, requests and absence', 'normal', false),
  ('19000007-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211',
   'DOCS', 'Letters and documents', 'Employment letters and record copies', 'normal', false),
  ('19000007-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222211',
   'OTHER', 'Something else', 'Anything not covered above', 'normal', false)
on conflict do nothing;

insert into public.helpdesk_sla_targets
  (company_id, priority, respond_within_hours, resolve_within_hours) values
  ('22222222-2222-2222-2222-222222222211', 'urgent', 2, 8),
  ('22222222-2222-2222-2222-222222222211', 'high', 4, 24),
  ('22222222-2222-2222-2222-222222222211', 'normal', 8, 72),
  ('22222222-2222-2222-2222-222222222211', 'low', 24, 168)
on conflict do nothing;

insert into public.helpdesk_tickets (
  id, company_id, reference, category_id, raised_by_employee_id, subject, detail,
  priority, status
)
select '1a000007-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', 'HD-2026-001',
       '19000007-0000-0000-0000-000000000003', e.id,
       'Employment confirmation letter for a bank',
       'My bank has asked for confirmation of employment and salary for a loan application.',
       'normal', 'open'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Engagement
-- ---------------------------------------------------------------------------
insert into public.surveys (
  id, company_id, code, title, description, survey_type, is_anonymous,
  minimum_responses_to_report, report_by_department, report_by_tenure,
  opens_on, closes_on, status, published_at
) values (
  '1b000007-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
  'ENG-2026-H2', 'How it is working here — second half of 2026',
  'A short anonymous survey about how work is going.',
  'engagement', true, 5, true, true,
  '2026-07-01', '2026-08-15', 'open', now()
) on conflict do nothing;

insert into public.survey_questions (
  id, survey_id, question_order, question, question_type,
  scale_min, scale_max, scale_min_label, scale_max_label, may_identify_respondent
) values
  ('1c000007-0000-0000-0000-000000000001', '1b000007-0000-0000-0000-000000000001',
   1, 'I understand what is expected of me at work.', 'scale', 1, 5,
   'Strongly disagree', 'Strongly agree', false),
  ('1c000007-0000-0000-0000-000000000002', '1b000007-0000-0000-0000-000000000001',
   2, 'I have the equipment I need to do my job well.', 'scale', 1, 5,
   'Strongly disagree', 'Strongly agree', false),
  ('1c000007-0000-0000-0000-000000000003', '1b000007-0000-0000-0000-000000000001',
   3, 'I would feel able to raise a concern if I had one.', 'scale', 1, 5,
   'Strongly disagree', 'Strongly agree', false),
  ('1c000007-0000-0000-0000-000000000004', '1b000007-0000-0000-0000-000000000001',
   4, 'Is there anything you would like to say?', 'free_text',
   null, null, null, null, true)
on conflict do nothing;

insert into public.recognition_types (
  id, company_id, code, name, description, has_monetary_value,
  default_amount, currency_code, requires_approval
) values
  ('1d000007-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'THANKS', 'Thank you', 'A public thank you from a colleague', false, null, null, false),
  ('1d000007-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'ABOVE', 'Above and beyond', 'Recognition carrying a small award', true, 50, 'USD', true)
on conflict do nothing;

insert into public.recognitions (
  company_id, recognition_type_id, employee_id, nominated_by_employee_id,
  reason, awarded_on, is_public, status
)
select '22222222-2222-2222-2222-222222222211',
       '1d000007-0000-0000-0000-000000000001',
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0004'),
       (select id from public.employees
         where company_id = '22222222-2222-2222-2222-222222222211'
           and employee_number = 'ACA-0002'),
       'Stayed late to help close the branch safely after the power cut.',
       current_date - 14, true, 'awarded'
where not exists (
  select 1 from public.recognitions r
  where r.company_id = '22222222-2222-2222-2222-222222222211'
    and r.reason like 'Stayed late to help close%');

insert into public.suggestions (
  company_id, reference, is_anonymous, title, detail, category, status
) values (
  '22222222-2222-2222-2222-222222222211', 'SUG-2026-001', true,
  'Put the stock list on the tablet instead of paper',
  'The paper list is out of date by mid-morning and we double-count items.',
  'operations', 'under_review'
) on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Letter templates
-- ---------------------------------------------------------------------------
insert into public.letter_templates (
  id, company_id, code, name, description, category,
  discloses_compensation, requires_approval_to_issue
) values
  ('1e000007-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
   'EMPCONF', 'Employment confirmation', 'Confirms employment and job title',
   'confirmation', false, false),
  ('1e000007-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211',
   'SALCONF', 'Employment and salary confirmation',
   'Confirms employment, job title and salary', 'salary', true, true)
on conflict do nothing;

insert into public.letter_template_versions (
  id, template_id, version_number, subject, body, allowed_fields,
  status, approved_at
) values
  ('1f000007-0000-0000-0000-000000000001', '1e000007-0000-0000-0000-000000000001',
   1, 'Confirmation of employment — {{employee_name}}',
   E'{{addressed_to}}\n\nThis is to confirm that {{employee_name}} (employee number {{employee_number}}) is employed by {{company_name}} as {{job_title}}, and has been since {{start_date}}. Their current employment status is {{employment_status}}.\n\nThis letter is issued at the employee''s request on {{today}}.\n\n{{company_name}}',
   array['addressed_to','employee_name','employee_number','company_name',
         'job_title','start_date','employment_status','today'],
   'approved', now()),
  ('1f000007-0000-0000-0000-000000000002', '1e000007-0000-0000-0000-000000000002',
   1, 'Confirmation of employment and salary — {{employee_name}}',
   E'{{addressed_to}}\n\nThis is to confirm that {{employee_name}} (employee number {{employee_number}}) is employed by {{company_name}} as {{job_title}} since {{start_date}}, on a basic salary of {{salary_currency}} {{basic_salary}} per month.\n\nThis letter is issued at the employee''s request on {{today}}.\n\n{{company_name}}',
   array['addressed_to','employee_name','employee_number','company_name',
         'job_title','start_date','basic_salary','salary_currency','today'],
   'approved', now())
on conflict do nothing;
