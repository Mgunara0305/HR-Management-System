-- pgTAP: Phase 3 security matrix — self-only, hierarchy, company scope,
-- IT restriction, anonymous denial, ledger write protection.
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

-- Employee (Nyasha): self-only
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select ok(
  (select count(*) from public.leave_ledger) > 0
  and (select count(*) from public.leave_ledger
       where employee_id <> '33333333-3333-3333-3333-000000000004') = 0,
  'Employee sees only their own ledger entries');

select is(
  (select count(*)::int from public.attendance_records
   where employee_id <> '33333333-3333-3333-3333-000000000004'),
  0, 'Employee sees only their own attendance');

select is(
  (select count(*)::int from public.leave_balance_projections
   where employee_id <> '33333333-3333-3333-3333-000000000004'),
  0, 'Employee sees only their own balances');

-- Employee cannot write the ledger directly
select throws_ok($$
  insert into public.leave_ledger (
    company_id, employee_id, leave_type_id, leave_year_id, txn_type,
    amount, effective_date, idempotency_key)
  values ('22222222-2222-2222-2222-222222222211',
          '33333333-3333-3333-3333-000000000004',
          '66666666-6666-6666-6666-000000000001',
          (select id from public.leave_years where label = '2026' limit 1),
          'manual_credit', 99, current_date, 'hack:1')
$$, '42501', null, 'Employees cannot insert ledger rows');

-- Employee cannot tamper with projections
update public.leave_balance_projections
   set available = 999
 where employee_id = '33333333-3333-3333-3333-000000000004';

select ok(
  not exists (select 1 from public.leave_balance_projections
              where employee_id = '33333333-3333-3333-3333-000000000004'
                and available = 999),
  'Employees cannot update balance projections');

-- Manager (Farai): reports only
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select ok(
  exists (select 1 from public.leave_ledger
          where employee_id = '33333333-3333-3333-3333-000000000004'),
  'Manager sees a direct report''s ledger');

select is(
  (select count(*)::int from public.leave_ledger
   where employee_id = '33333333-3333-3333-3333-000000000007'),
  0, 'Manager cannot see ledgers outside their chain');

-- No UPDATE policy exists, so the statement silently matches nothing
-- (the append-only trigger additionally blocks any privileged path).
update public.leave_ledger set amount = 0
 where employee_id = '33333333-3333-3333-3333-000000000004';

select ok(
  not exists (select 1 from public.leave_ledger
              where employee_id = '33333333-3333-3333-3333-000000000004'
                and amount = 0),
  'Managers cannot alter ledger transactions');

-- Company HR (Rudo): Acacia only
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select ok(
  (select count(*) from public.leave_balance_projections
   where company_id = '22222222-2222-2222-2222-222222222211') > 30,
  'Company HR sees company balances');

select is(
  (select count(*)::int from public.leave_balance_projections
   where company_id <> '22222222-2222-2222-2222-222222222211'),
  0, 'Company HR sees no sibling-company leave data');

-- Group HR (Tapiwa): everything
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select ok(
  (select count(distinct company_id) from public.leave_balance_projections) = 3,
  'Group HR sees all three companies');

-- IT admin (Kudzai): nothing
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111107","role":"authenticated"}';

select is(
  (select (select count(*) from public.leave_requests)
        + (select count(*) from public.leave_ledger)
        + (select count(*) from public.attendance_records)
        + (select count(*) from public.absence_records))::int,
  0, 'IT administrator sees no leave or attendance data');

-- Leave-policy admin is not payroll: hr_officer holds configure-side
-- permissions but no payroll.read
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';
select ok(
  app.has_permission('leave.admin') and not app.has_permission('payroll.process'),
  'Leave administrators do not gain payroll processing');

-- Anonymous: nothing
reset role;
set local role anon;
select throws_ok(
  $$select count(*) from public.leave_ledger$$,
  '42501', 'permission denied for table leave_ledger',
  'Anonymous users cannot read the ledger');

select * from finish();
rollback;
