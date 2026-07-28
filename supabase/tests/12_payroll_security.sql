-- pgTAP: Phase 4 security — salary and bank confidentiality, payroll
-- separation from HR and management, payslip self-service, anonymous denial.
begin;
create extension if not exists pgtap with schema extensions;

select plan(21);

-- ---------------------------------------------------------------------------
-- Employee (Nyasha): own pay data only
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.employee_compensation
   where employee_id <> '33333333-3333-3333-3333-000000000004'),
  0, 'Employee sees no other salaries');

select ok(
  exists (select 1 from public.employee_compensation
          where employee_id = '33333333-3333-3333-3333-000000000004'),
  'Employee can see their own salary');

select is(
  (select count(*)::int from public.employee_bank_accounts
   where employee_id <> '33333333-3333-3333-3333-000000000004'),
  0, 'Employee sees no other bank accounts');

select is(
  (select count(*)::int from public.payroll_runs),
  0, 'Employee sees no payroll runs');

select is(
  (select count(*)::int from public.bank_payment_items),
  0, 'Employee sees no bank payment file rows');

select is(
  (select count(*)::int from public.accounting_journals),
  0, 'Employee sees no accounting journals');

-- Employees cannot change their own salary
update public.employee_compensation set basic_salary = 999999
 where employee_id = '33333333-3333-3333-3333-000000000004';
select ok(
  not exists (select 1 from public.employee_compensation
              where employee_id = '33333333-3333-3333-3333-000000000004'
                and basic_salary = 999999),
  'Employees cannot change their own salary');

-- ---------------------------------------------------------------------------
-- Manager (Farai): reporting hierarchy does NOT extend to pay
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select is(
  (select count(*)::int from public.employee_compensation
   where employee_id = '33333333-3333-3333-3333-000000000004'),
  0, 'A manager cannot see a direct report''s salary');

select is(
  (select count(*)::int from public.employee_bank_accounts
   where employee_id = '33333333-3333-3333-3333-000000000004'),
  0, 'A manager cannot see a direct report''s bank account');

select is(
  (select count(*)::int from public.payroll_employee_snapshots),
  0, 'A manager sees no payroll results');

-- ---------------------------------------------------------------------------
-- Company HR (Rudo): people data yes, payroll processing no
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select ok(
  app.has_permission_in_company('employees.read_compensation',
    '22222222-2222-2222-2222-222222222211'),
  'Company HR may read compensation');

select ok(
  not app.has_permission_in_company('payroll.process',
    '22222222-2222-2222-2222-222222222211')
  and not app.has_permission_in_company('payroll.approve',
    '22222222-2222-2222-2222-222222222211'),
  'Company HR cannot process or approve payroll');

select is(
  (select count(*)::int from public.bank_payment_items),
  0, 'Company HR cannot read bank file rows');

-- ---------------------------------------------------------------------------
-- Payroll manager (Blessing): payroll yes, HR cases no
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}';

select ok(
  (select count(*) from public.employee_compensation) > 30,
  'Payroll can read compensation across the company');

select ok(
  not app.has_permission('grievances.read')
  and not app.has_permission('discipline.read')
  and not app.has_permission('employees.read_medical'),
  'Payroll holds no grievance, disciplinary or medical permissions');

select is(
  (select count(*)::int from public.employee_compensation c
   join public.employees e on e.id = c.employee_id
   where e.company_id <> '22222222-2222-2222-2222-222222222211'),
  0, 'Payroll sees no salaries outside its company');

-- ---------------------------------------------------------------------------
-- IT administrator: nothing financial
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111107","role":"authenticated"}';

select is(
  (select (select count(*) from public.employee_compensation)
        + (select count(*) from public.employee_bank_accounts)
        + (select count(*) from public.payroll_runs)
        + (select count(*) from public.payslips))::int,
  0, 'IT administrator sees no salary, bank, payroll or payslip data');

-- ---------------------------------------------------------------------------
-- Auditor: read-only, and not a payroll processor
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111108","role":"authenticated"}';

select ok(
  not app.has_permission('payroll.process')
  and not app.has_permission('payroll.approve')
  and not app.has_permission('payroll.reopen'),
  'Auditor cannot process, approve or reopen payroll');

-- ---------------------------------------------------------------------------
-- Statutory configuration is not open to everyone
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select throws_ok(
  $$insert into public.tax_bands (rule_set_id, band_order, lower_bound, rate_percent)
    values ('a1000004-0000-0000-0000-000000000001', 99, 0, 0)$$,
  '42501', null, 'An employee cannot add a tax band');

-- ---------------------------------------------------------------------------
-- Anonymous: nothing
-- ---------------------------------------------------------------------------
reset role;
set local role anon;

select throws_ok(
  $$select count(*) from public.employee_compensation$$,
  '42501', 'permission denied for table employee_compensation',
  'Anonymous users cannot read salaries');

select throws_ok(
  $$select count(*) from public.bank_payment_items$$,
  '42501', 'permission denied for table bank_payment_items',
  'Anonymous users cannot read bank payment files');

select * from finish();
rollback;
