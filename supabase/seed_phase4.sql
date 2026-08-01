-- =============================================================================
-- Phase 4 development seed — FICTIONAL / PLACEHOLDER DATA
-- =============================================================================
--  ⚠  THE STATUTORY RATES, TAX BANDS, CEILINGS AND THRESHOLDS BELOW ARE
--     ILLUSTRATIVE PLACEHOLDERS FOR DEVELOPMENT TESTING ONLY. THEY ARE NOT
--     ZIMBABWEAN (OR ANY OTHER JURISDICTION'S) LEGAL RATES AND MUST NOT BE
--     USED TO PAY A REAL PERSON.
--
--     Before production: obtain the current authorised rates, enter them as
--     new effective-dated `statutory_rule_sets` rows with `source_reference`
--     and `approved_by` completed, run a parallel payroll, and complete
--     docs/21_ZIMBABWE_CONFIGURATION_CHECKLIST.md. See R-013 / R-019.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Payroll group and periods (Acacia Retail)
-- ---------------------------------------------------------------------------
insert into public.payroll_groups (
  id, company_id, code, name, frequency, currency_code,
  hourly_divisor, period_days, rounding_dp
) values (
  'f0000004-0000-0000-0000-000000000001',
  '22222222-2222-2222-2222-222222222211',
  'MONTHLY', 'Monthly staff payroll', 'monthly', 'USD', 176, 22, 2
)
on conflict (id) do nothing;

insert into public.payroll_periods (
  id, company_id, payroll_group_id, code, name,
  period_start, period_end, payment_date, tax_year, status
) values
  ('f0000004-0000-0000-0000-000000000101',
   '22222222-2222-2222-2222-222222222211',
   'f0000004-0000-0000-0000-000000000001',
   '2026-06', 'June 2026', date '2026-06-01', date '2026-06-30',
   date '2026-06-25', 2026, 'closed'),
  ('f0000004-0000-0000-0000-000000000102',
   '22222222-2222-2222-2222-222222222211',
   'f0000004-0000-0000-0000-000000000001',
   '2026-07', 'July 2026', date '2026-07-01', date '2026-07-31',
   date '2026-07-25', 2026, 'open')
on conflict (id) do nothing;

-- Every active Acacia employee joins the monthly group
insert into public.employee_payroll_assignments (employee_id, payroll_group_id, effective_from)
select e.id, 'f0000004-0000-0000-0000-000000000001', date '2026-01-01'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.record_status = 'active'
  and not exists (select 1 from public.employee_payroll_assignments pa
                  where pa.employee_id = e.id and pa.effective_to is null)
;

-- ---------------------------------------------------------------------------
-- Earning and deduction types (group catalogue)
-- ---------------------------------------------------------------------------
insert into public.earning_types (id, company_id, code, name, category, is_taxable, prorate_on_partial_period, gl_account, sort_order) values
  ('e1000004-0000-0000-0000-000000000001', null, 'BASIC',    'Basic salary',        'basic',      true,  true,  '5000-SALARIES', 10),
  ('e1000004-0000-0000-0000-000000000002', null, 'OT',       'Overtime',            'overtime',   true,  false, '5010-OVERTIME', 20),
  ('e1000004-0000-0000-0000-000000000003', null, 'TRANSPORT','Transport allowance', 'allowance',  true,  true,  '5020-ALLOWANCES', 30),
  ('e1000004-0000-0000-0000-000000000004', null, 'HOUSING',  'Housing allowance',   'allowance',  true,  true,  '5020-ALLOWANCES', 40),
  ('e1000004-0000-0000-0000-000000000005', null, 'AIRTIME',  'Airtime allowance',   'allowance',  true,  false, '5020-ALLOWANCES', 50),
  ('e1000004-0000-0000-0000-000000000006', null, 'BONUS',    'Bonus',               'bonus',      true,  false, '5030-BONUS', 60),
  ('e1000004-0000-0000-0000-000000000007', null, 'BACKPAY',  'Back pay',            'back_pay',   true,  false, '5000-SALARIES', 70),
  ('e1000004-0000-0000-0000-000000000008', null, 'LVENCASH', 'Leave encashment',    'leave_encashment', true, false, '5040-LEAVE', 80)
on conflict (id) do nothing;

insert into public.deduction_types (id, company_id, code, name, category, is_system, reduces_taxable, priority, gl_account) values
  ('d1000004-0000-0000-0000-000000000001', null, 'PAYE',    'Income tax (PAYE)',        'statutory', true,  false, 10, '2100-PAYE-PAYABLE'),
  ('d1000004-0000-0000-0000-000000000002', null, 'SSEC',    'Social security',          'statutory', true,  true,  20, '2110-SOCIAL-SECURITY'),
  ('d1000004-0000-0000-0000-000000000003', null, 'LEVY',    'Statutory levy',           'statutory', true,  false, 30, '2120-LEVY-PAYABLE'),
  ('d1000004-0000-0000-0000-000000000004', null, 'PENSION', 'Pension contribution',     'pension',   false, true,  40, '2130-PENSION'),
  ('d1000004-0000-0000-0000-000000000005', null, 'MEDAID',  'Medical aid',              'medical_aid', false, true, 50, '2140-MEDICAL-AID'),
  ('d1000004-0000-0000-0000-000000000006', null, 'LOAN',    'Loan repayment',           'loan',      false, false, 60, '1300-STAFF-LOANS'),
  ('d1000004-0000-0000-0000-000000000007', null, 'UNION',   'Union subscription',       'union',     false, false, 70, '2150-UNION'),
  ('d1000004-0000-0000-0000-000000000008', null, 'ADVANCE', 'Salary advance recovery',  'advance',   false, false, 65, '1310-ADVANCES')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- ⚠ PLACEHOLDER STATUTORY RULES — DEVELOPMENT ONLY (see banner above)
-- ---------------------------------------------------------------------------
-- `rule_type` and `calculation_base` are required by the statutory model that
-- migration 85 introduced, and `is_test` by the commissioning register in
-- migration 91. This seed predates all three: it was written when a rule was
-- just a kind and a basis string, so it fails on a fresh database with
-- "null value in column rule_type". Development accepted it only because its
-- rows were loaded before those migrations and the seed has not been re-run.
--
-- `is_test` is set explicitly rather than left to a backfill. These are
-- invented figures, and the commissioning guards must fence them from the
-- first moment they exist rather than from whenever a later migration gets
-- round to marking them.
insert into public.statutory_rule_sets (
  id, company_id, code, name, kind, calculation, basis,
  rule_type, calculation_base, is_test,
  employee_rate, employer_rate, ceiling_amount, period_basis,
  deduction_type_id, effective_from, source_reference, is_active
) values
  -- Progressive income tax on monthly taxable pay
  ('a1000004-0000-0000-0000-000000000001', null, 'PAYE',
   'Income tax (PAYE) — PLACEHOLDER RATES', 'income_tax', 'progressive_bands',
   'taxable_gross', 'PAYE', 'taxable_income', true,
   0, 0, null, 'period',
   'd1000004-0000-0000-0000-000000000001', date '2026-01-01',
   'PLACEHOLDER — replace with authorised tax tables before production', true),
  -- Social security: percentage of insurable earnings with a monthly ceiling
  ('a1000004-0000-0000-0000-000000000002', null, 'SSEC',
   'Social security — PLACEHOLDER RATES', 'social_security', 'percentage_capped',
   'gross', 'NSSA_POBS', 'insurable_earnings', true,
   4.5, 4.5, 700.00, 'period',
   'd1000004-0000-0000-0000-000000000002', date '2026-01-01',
   'PLACEHOLDER — replace with authorised contribution rates', true),
  -- A levy charged on the income-tax result, AFTER credits are applied — the
  -- base that the worked example in verify-aids-levy-base.mjs exists to prove.
  ('a1000004-0000-0000-0000-000000000003', null, 'LEVY',
   'Statutory levy on income tax — PLACEHOLDER', 'levy', 'percentage',
   'other_rule_result', 'AIDS_LEVY', 'tax_after_credits', true,
   3.0, 0, null, 'period',
   'd1000004-0000-0000-0000-000000000003', date '2026-01-01',
   'PLACEHOLDER — replace with authorised levy rate', true)
on conflict (id) do nothing;

update public.statutory_rule_sets
   set basis_rule_id = 'a1000004-0000-0000-0000-000000000001'
 where id = 'a1000004-0000-0000-0000-000000000003';

-- ⚠ PLACEHOLDER BANDS (monthly, illustrative only)
insert into public.tax_bands (rule_set_id, band_order, lower_bound, upper_bound, rate_percent) values
  ('a1000004-0000-0000-0000-000000000001', 1,    0.00,   300.00,  0),
  ('a1000004-0000-0000-0000-000000000001', 2,  300.00,  1000.00, 20),
  ('a1000004-0000-0000-0000-000000000001', 3, 1000.00,  3000.00, 25),
  ('a1000004-0000-0000-0000-000000000001', 4, 3000.00, 10000.00, 30),
  ('a1000004-0000-0000-0000-000000000001', 5, 10000.00,    null, 40)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Compensation, bank and statutory details for the named seed employees
-- ---------------------------------------------------------------------------
insert into public.employee_compensation (
  id, employee_id, company_id, basic_salary, currency_code, effective_from, change_reason
)
select v.id::uuid, v.emp::uuid, '22222222-2222-2222-2222-222222222211',
       v.salary, 'USD', date '2026-01-01', 'Development seed'
from (values
  ('c1000004-0000-0000-0000-000000000001', '33333333-3333-3333-3333-000000000001', 4800.00),
  ('c1000004-0000-0000-0000-000000000002', '33333333-3333-3333-3333-000000000002', 2600.00),
  ('c1000004-0000-0000-0000-000000000003', '33333333-3333-3333-3333-000000000003', 2200.00),
  ('c1000004-0000-0000-0000-000000000004', '33333333-3333-3333-3333-000000000004',  850.00),
  ('c1000004-0000-0000-0000-000000000007', '33333333-3333-3333-3333-000000000007', 1500.00)
) as v(id, emp, salary)
where not exists (select 1 from public.employee_compensation c
                  where c.employee_id = v.emp::uuid);

-- Every other active Acacia employee gets a modest placeholder salary
insert into public.employee_compensation (
  employee_id, company_id, basic_salary, currency_code, effective_from, change_reason
)
select e.id, e.company_id,
       450 + (('x' || substr(md5(e.id::text), 1, 4))::bit(16)::int % 900),
       'USD', date '2026-01-01', 'Development seed'
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.record_status = 'active'
  and not exists (select 1 from public.employee_compensation c where c.employee_id = e.id);

insert into public.employee_bank_accounts (
  employee_id, company_id, bank_name, branch_code, account_name,
  account_number, account_type, currency_code, is_primary, is_verified
)
select e.id, e.company_id, 'Development Bank of Zimbabwe', '0042',
       trim(e.first_name || ' ' || e.surname),
       '01' || lpad((row_number() over (order by e.employee_number))::text, 9, '0'),
       'savings', 'USD', true, true
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.record_status = 'active'
  and not exists (select 1 from public.employee_bank_accounts b
                  where b.employee_id = e.id);

insert into public.employee_statutory_details (
  employee_id, company_id, tax_number, social_security_number, pension_number
)
select e.id, e.company_id,
       'TAX' || lpad((row_number() over (order by e.employee_number))::text, 7, '0'),
       'SS' || lpad((row_number() over (order by e.employee_number))::text, 8, '0'),
       'PEN' || lpad((row_number() over (order by e.employee_number))::text, 6, '0')
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.record_status = 'active'
  and not exists (select 1 from public.employee_statutory_details s
                  where s.employee_id = e.id);

-- ---------------------------------------------------------------------------
-- Recurring items for a few employees
-- ---------------------------------------------------------------------------
insert into public.employee_recurring_earnings (
  employee_id, company_id, earning_type_id, amount, effective_from
)
select v.emp::uuid, '22222222-2222-2222-2222-222222222211', v.et::uuid, v.amt, date '2026-01-01'
from (values
  ('33333333-3333-3333-3333-000000000002', 'e1000004-0000-0000-0000-000000000003', 150.00),
  ('33333333-3333-3333-3333-000000000003', 'e1000004-0000-0000-0000-000000000003', 120.00),
  ('33333333-3333-3333-3333-000000000004', 'e1000004-0000-0000-0000-000000000003',  80.00),
  ('33333333-3333-3333-3333-000000000002', 'e1000004-0000-0000-0000-000000000004', 400.00)
) as v(emp, et, amt)
where not exists (
  select 1 from public.employee_recurring_earnings re
  where re.employee_id = v.emp::uuid and re.earning_type_id = v.et::uuid);

insert into public.employee_recurring_deductions (
  employee_id, company_id, deduction_type_id, percent_of_basic, effective_from
)
select e.id, e.company_id, 'd1000004-0000-0000-0000-000000000004', 5.0, date '2026-01-01'
from public.employees e
where e.id in ('33333333-3333-3333-3333-000000000002',
               '33333333-3333-3333-3333-000000000003',
               '33333333-3333-3333-3333-000000000004')
  and not exists (select 1 from public.employee_recurring_deductions rd
                  where rd.employee_id = e.id
                    and rd.deduction_type_id = 'd1000004-0000-0000-0000-000000000004');

-- ---------------------------------------------------------------------------
-- Benefits and a loan
-- ---------------------------------------------------------------------------
insert into public.benefit_types (id, company_id, code, name, category) values
  ('b1000004-0000-0000-0000-000000000001', null, 'MEDAID', 'Medical aid', 'medical_aid'),
  ('b1000004-0000-0000-0000-000000000002', null, 'PENSION', 'Pension fund', 'pension'),
  ('b1000004-0000-0000-0000-000000000003', null, 'FUNERAL', 'Funeral cover', 'funeral')
on conflict (id) do nothing;

insert into public.benefit_plans (
  id, company_id, benefit_type_id, provider, name,
  employee_amount, employer_amount, deduction_type_id, effective_from
) values (
  'b2000004-0000-0000-0000-000000000001',
  '22222222-2222-2222-2222-222222222211',
  'b1000004-0000-0000-0000-000000000001', 'Development Medical Society',
  'Standard medical aid', 45.00, 90.00,
  'd1000004-0000-0000-0000-000000000005', date '2026-01-01')
on conflict (id) do nothing;

insert into public.loan_types (
  id, company_id, code, name, interest_method, interest_rate_percent,
  max_amount, max_term_months, deduction_type_id
) values (
  'ab000004-0000-0000-0000-000000000001',
  '22222222-2222-2222-2222-222222222211', 'STAFF', 'Staff loan',
  'flat', 5.0, 5000.00, 24, 'd1000004-0000-0000-0000-000000000006')
on conflict (id) do nothing;

-- An active loan for the retail manager, repaying over 10 months
insert into public.employee_loans (
  id, employee_id, company_id, loan_type_id, reference, principal,
  interest_rate_percent, interest_method, total_repayable, instalment_amount,
  term_months, start_date, status, balance, requested_by, approved_by, approved_at
) values (
  'ac000004-0000-0000-0000-000000000001',
  '33333333-3333-3333-3333-000000000003',
  '22222222-2222-2222-2222-222222222211',
  'ab000004-0000-0000-0000-000000000001', 'LN-2026-0001',
  1000.00, 5.0, 'flat', 1050.00, 105.00, 10, date '2026-02-01',
  'active', 1050.00,
  '11111111-1111-1111-1111-111111111103',
  '11111111-1111-1111-1111-111111111104', now())
on conflict (id) do nothing;

insert into public.loan_repayment_schedules (
  loan_id, instalment_no, due_date, principal_due, interest_due, total_due, status
)
select 'ac000004-0000-0000-0000-000000000001', i,
       (date '2026-02-01' + ((i - 1) || ' months')::interval)::date,
       100.00, 5.00, 105.00,
       -- Feb–May paid; June onwards still due so the June run has one
       case when i <= 4 then 'paid' else 'scheduled' end
from generate_series(1, 10) i
on conflict (loan_id, instalment_no) do nothing;

-- ---------------------------------------------------------------------------
-- A closed June run so July has comparatives and YTD figures
-- ---------------------------------------------------------------------------
insert into public.payroll_runs (
  id, company_id, payroll_group_id, period_id, run_type, reference, status
) values (
  'f1000004-0000-0000-0000-000000000001',
  '22222222-2222-2222-2222-222222222211',
  'f0000004-0000-0000-0000-000000000001',
  'f0000004-0000-0000-0000-000000000101',
  'regular', 'PR-2026-06', 'draft')
on conflict (id) do nothing;
