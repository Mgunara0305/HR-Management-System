-- pgTAP: payroll calculation correctness against independently computed
-- figures, using the PLACEHOLDER development rates. Rolls back.
--
-- Independent manual calculation for ACA-0001 (basic 4800, no allowances,
-- no pension deduction) under the seeded placeholder rules:
--   social security = min(4800, ceiling 700) x 4.5%            =   31.50
--   taxable pay     = 4800 - 31.50 (contribution reduces tax)  = 4768.50
--   income tax      = 0-300 @0      =   0.00
--                     300-1000 @20% = 140.00
--                     1000-3000 @25%= 500.00
--                     3000-4768.50 @30% = 530.55
--                                                              = 1170.55
--   levy            = 1170.55 x 3%                             =   35.12
--   deductions      = 1170.55 + 35.12 + 31.50                  = 1237.17
--   net             = 4800 - 1237.17                           = 3562.83
begin;
create extension if not exists pgtap with schema extensions;

select plan(25);

set local role authenticated;
-- Blessing Dube: payroll manager for Acacia
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}';

select lives_ok(
  $$select public.calculate_payroll_run('f1000004-0000-0000-0000-000000000001')$$,
  'Payroll calculates without error');

-- ---------------------------------------------------------------------------
-- Arithmetic proven against the manual calculation above
-- ---------------------------------------------------------------------------
select is(
  (select gross from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  4800.00::numeric, 'Gross equals basic salary when there are no allowances');

select is(
  (select amount from public.payroll_deductions d
   join public.payroll_employee_snapshots s on s.id = d.snapshot_id
   where s.employee_number = 'ACA-0001' and d.code = 'SSEC'
     and d.run_id = 'f1000004-0000-0000-0000-000000000001'),
  31.50::numeric, 'Social security is 4.5% of the capped basis (700)');

select is(
  (select taxable_gross from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  4768.50::numeric,
  'Taxable pay is reduced by the contribution flagged reduces_taxable');

select is(
  (select amount from public.payroll_deductions d
   join public.payroll_employee_snapshots s on s.id = d.snapshot_id
   where s.employee_number = 'ACA-0001' and d.code = 'PAYE'
     and d.run_id = 'f1000004-0000-0000-0000-000000000001'),
  1170.55::numeric, 'Progressive income tax matches the manual band walk');

select is(
  (select basis_amount from public.payroll_deductions d
   join public.payroll_employee_snapshots s on s.id = d.snapshot_id
   where s.employee_number = 'ACA-0001' and d.code = 'PAYE'
     and d.run_id = 'f1000004-0000-0000-0000-000000000001'),
  4768.50::numeric, 'Income tax is charged on the reduced taxable pay');

select is(
  (select amount from public.payroll_deductions d
   join public.payroll_employee_snapshots s on s.id = d.snapshot_id
   where s.employee_number = 'ACA-0001' and d.code = 'LEVY'
     and d.run_id = 'f1000004-0000-0000-0000-000000000001'),
  35.12::numeric, 'Levy is 3% of the income-tax result');

select is(
  (select total_deductions from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  1237.17::numeric, 'Total deductions match the manual calculation');

select is(
  (select net_pay from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  3562.83::numeric, 'Net pay matches the manual calculation');

-- Year-to-date figures must include the tax just charged. This assertion
-- exists because ytd_tax was silently left at its 0 default until live
-- verification caught it: the suite asserted the fields the engine wrote and
-- never the one it did not.
select is(
  (select ytd_tax from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  1170.55::numeric, 'Year-to-date tax includes the current period');

select ok(
  (select ytd_gross - ytd_tax > 0 from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  'Year-to-date tax is consistent with year-to-date gross');

-- Employer contribution is separate from the employee deduction
select is(
  (select amount from public.payroll_employer_contributions c
   join public.payroll_employee_snapshots s on s.id = c.snapshot_id
   where s.employee_number = 'ACA-0001' and c.code = 'SSEC'
     and c.run_id = 'f1000004-0000-0000-0000-000000000001'),
  31.50::numeric, 'Employer social security is computed separately');

select is(
  (select cost_to_company from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  4831.50::numeric, 'Cost to company is gross plus employer contributions');

-- ---------------------------------------------------------------------------
-- Allowances, pension and rounding for an employee with recurring items
-- ACA-0002: basic 2600 + transport 150 + housing 400 = 3150 gross,
-- pension 5% of basic = 130 (reduces taxable) → taxable before SSEC 3020
-- ---------------------------------------------------------------------------
select is(
  (select gross from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0002'),
  3150.00::numeric, 'Recurring allowances are added to gross');

select is(
  (select amount from public.payroll_deductions d
   join public.payroll_employee_snapshots s on s.id = d.snapshot_id
   where s.employee_number = 'ACA-0002' and d.code = 'PENSION'
     and d.run_id = 'f1000004-0000-0000-0000-000000000001'),
  130.00::numeric, 'Pension is 5% of basic salary');

-- ---------------------------------------------------------------------------
-- Control totals and reconciliation
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.reconcile_payroll_run(
     'f1000004-0000-0000-0000-000000000001') where not ok),
  0, 'Every reconciliation check passes');

select is(
  (select total_net from public.payroll_runs
   where id = 'f1000004-0000-0000-0000-000000000001'),
  (select sum(net_pay) from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'),
  'Run net total equals the sum of employee net pay');

-- Recalculation is deterministic and replaces (never duplicates) results
select is(
  (select count(*)::int from public.payroll_earnings
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and code = 'BASIC'),
  32, 'One basic-salary line per employee');

select lives_ok(
  $$select public.calculate_payroll_run('f1000004-0000-0000-0000-000000000001')$$,
  'Recalculating an already calculated run is allowed');

select is(
  (select count(*)::int from public.payroll_earnings
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and code = 'BASIC'),
  32, 'Recalculation replaces results rather than duplicating them');

select is(
  (select net_pay from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  3562.83::numeric, 'Recalculation is deterministic');

-- ---------------------------------------------------------------------------
-- Loan instalments are deducted from the correct employee
-- ACA-0003 has an active loan with a June instalment of 105.00
-- ---------------------------------------------------------------------------
select is(
  (select amount from public.payroll_deductions d
   join public.payroll_employee_snapshots s on s.id = d.snapshot_id
   where s.employee_number = 'ACA-0003' and d.code = 'LOAN'
     and d.run_id = 'f1000004-0000-0000-0000-000000000001'),
  105.00::numeric, 'Loan instalment due in the period is deducted');

select is(
  (select count(*)::int from public.payroll_source_links
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and source_type = 'loan_schedule'),
  1, 'The loan instalment is traced back to its schedule row');

-- ---------------------------------------------------------------------------
-- Effective-dated rates: a historical run keeps the rule version it used
-- ---------------------------------------------------------------------------
select isnt(
  (select rule_versions->'PAYE'->>'rule_set_id' from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  null, 'The snapshot records which tax rule version produced the result');

select is(
  (select (rule_versions->'PAYE'->>'employee_amount')::numeric
   from public.payroll_employee_snapshots
   where run_id = 'f1000004-0000-0000-0000-000000000001'
     and employee_number = 'ACA-0001'),
  1170.55::numeric, 'The recorded rule result matches the posted deduction');

select * from finish();
rollback;
