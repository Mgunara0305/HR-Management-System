-- pgTAP: leave accrual, ledger immutability, request lifecycle, calculation.
-- Runs inside a transaction against the seeded hosted dev DB; rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(25);

-- ---------------------------------------------------------------------------
-- Seeded accrual state: opening 5 + 6 months × 2.5 = 20 available
-- ---------------------------------------------------------------------------
select is(
  (select available::numeric from public.leave_balance_projections
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and leave_type_id = '66666666-6666-6666-6666-000000000001'
     and leave_year_id = (select id from public.leave_years
                          where label = '2026'
                            and company_id = '22222222-2222-2222-2222-222222222211')),
  20.00::numeric,
  'Nyasha: opening 5 + six monthly accruals of 2.5 = 20 available'
);

select is(
  (select count(*)::int from public.leave_ledger
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and txn_type = 'accrual'),
  6, 'Exactly one accrual per completed month (Jan–Jun)'
);

-- Re-running the June job duplicates nothing (idempotency)
select is(
  ((public.run_leave_accrual(date '2026-06-15'))->>'processed')::int,
  0, 'Re-running June accrual processes zero rows'
);

select is(
  (select count(*)::int from public.leave_ledger
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and txn_type = 'accrual'),
  6, 'Ledger unchanged after retry'
);

-- ---------------------------------------------------------------------------
-- Full prior year: 12 accruals total 30 days (2025, long-tenured employee)
-- ---------------------------------------------------------------------------
select lives_ok($$
  select public.run_leave_accrual(make_date(2025, m, 1))
  from generate_series(1, 12) m
$$, 'Accrue all of 2025 in-transaction');

select is(
  (select coalesce(sum(amount), 0)::numeric from public.leave_ledger l
   join public.leave_years y on y.id = l.leave_year_id
   where l.employee_id = '33333333-3333-3333-3333-000000000003'
     and l.leave_type_id = '66666666-6666-6666-6666-000000000001'
     and l.txn_type = 'accrual' and y.label = '2025'),
  30.00::numeric,
  'Twelve months accrue exactly 30 days under the default rule'
);

-- Mid-year hire proration: hired 15 Aug 2025 → no partial-month accrual
-- (treatment 'none'), so Sep–Dec = 4 accruals = 10 days.
insert into public.employees (
  id, company_id, employee_number, record_status, first_name, surname,
  employment_type, employment_status, original_hire_date, current_start_date
) values (
  'eeeeeee3-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211',
  'TST-0001', 'active', 'Proration', 'Test', 'permanent', 'active',
  date '2025-08-15', date '2025-08-15');

insert into public.employee_assignments (
  employee_id, company_id, assignment_type, effective_from
) values (
  'eeeeeee3-0000-0000-0000-000000000001',
  '22222222-2222-2222-2222-222222222211', 'primary', date '2025-08-15');

select lives_ok($$
  select public.run_leave_accrual(make_date(2025, m, 1),
    '22222222-2222-2222-2222-222222222211')
  from generate_series(8, 12) m
$$, 'Accrue Aug–Dec for the mid-year hire');

select is(
  (select coalesce(sum(amount), 0)::numeric from public.leave_ledger
   where employee_id = 'eeeeeee3-0000-0000-0000-000000000001'
     and txn_type = 'accrual'),
  10.00::numeric,
  'Mid-August hire accrues only Sep–Dec (4 × 2.5 = 10) under partial-month=none'
);

-- ---------------------------------------------------------------------------
-- Chargeable-day calculation (as company HR for visibility)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

-- A Monday→Friday week, four weeks out. These were hard-coded as 3–7 August
-- 2026 and the clock caught up with them: once today passed the notice
-- threshold, submit_leave_request began refusing with "requires 2 days
-- notice" and the suite aborted. Anchored to the Monday four weeks ahead so
-- the weekday arithmetic still holds and the notice rule is always satisfied.
select is(
  (select sum(portion) filter (where chargeable)::numeric
   from public.calc_leave_days(
     '33333333-3333-3333-3333-000000000004',
     '66666666-6666-6666-6666-000000000001',
     (date_trunc('week', current_date + interval '28 days')::date), (date_trunc('week', current_date + interval '28 days')::date) + 4)),
  5.00::numeric, 'Mon–Fri week charges 5 days'
);

-- Saturday before to Sunday after: spans two weekends: still 5 chargeable, 4 excluded
select is(
  (select count(*)::int from public.calc_leave_days(
     '33333333-3333-3333-3333-000000000004',
     '66666666-6666-6666-6666-000000000001',
     (date_trunc('week', current_date + interval '28 days')::date) - 2, (date_trunc('week', current_date + interval '28 days')::date) + 6)
   where not chargeable),
  4, 'Weekend days are excluded with reasons'
);

-- Half days: PM start on the Monday → 4.5 days
select is(
  (select sum(portion) filter (where chargeable)::numeric
   from public.calc_leave_days(
     '33333333-3333-3333-3333-000000000004',
     '66666666-6666-6666-6666-000000000001',
     (date_trunc('week', current_date + interval '28 days')::date), (date_trunc('week', current_date + interval '28 days')::date) + 4, 'pm', 'full')),
  4.50::numeric, 'Afternoon-only start charges half a day'
);

-- ---------------------------------------------------------------------------
-- Request lifecycle with reservation, rejection release, approval deduction
-- ---------------------------------------------------------------------------
-- Nyasha submits (as herself)
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select lives_ok($$
  select public.submit_leave_request(
    'ddddddd3-0000-0000-0000-000000000001',
    '33333333-3333-3333-3333-000000000004',
    '66666666-6666-6666-6666-000000000001',
    (date_trunc('week', current_date + interval '28 days')::date), (date_trunc('week', current_date + interval '28 days')::date) + 4)
$$, 'Employee submits a five-day request');

select is(
  (select pending::numeric from public.leave_balance_projections
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and leave_type_id = '66666666-6666-6666-6666-000000000001'
     and leave_year_id = (select id from public.leave_years
                          where label = '2026'
                            and company_id = '22222222-2222-2222-2222-222222222211')),
  5.00::numeric, 'Pending reservation of 5 days recorded'
);

-- Duplicate submission blocked
select throws_ok($$
  select public.submit_leave_request(
    'ddddddd3-0000-0000-0000-000000000002',
    '33333333-3333-3333-3333-000000000004',
    '66666666-6666-6666-6666-000000000001',
    (date_trunc('week', current_date + interval '28 days')::date) + 2, (date_trunc('week', current_date + interval '28 days')::date) + 3)
$$, '23505', null, 'Overlapping second request is rejected');

-- Self-approval prevented
select throws_ok($$
  select public.decide_leave_request(
    'ddddddd3-0000-0000-0000-000000000001', 'approve')
$$, '42501', 'You cannot decide your own leave request',
  'Employee cannot approve their own request');

-- Manager (Farai) approves
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select is(
  public.decide_leave_request('ddddddd3-0000-0000-0000-000000000001', 'approve'),
  'approved', 'Manager approves the request');

select is(
  (select pending::numeric from public.leave_balance_projections
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and leave_type_id = '66666666-6666-6666-6666-000000000001'
     and leave_year_id = (select id from public.leave_years
                          where label = '2026'
                            and company_id = '22222222-2222-2222-2222-222222222211')),
  0.00::numeric, 'Reservation fully released on approval'
);

select is(
  (select taken::numeric from public.leave_balance_projections
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and leave_type_id = '66666666-6666-6666-6666-000000000001'
     and leave_year_id = (select id from public.leave_years
                          where label = '2026'
                            and company_id = '22222222-2222-2222-2222-222222222211')),
  5.00::numeric, 'Exactly one deduction of 5 days posted'
);

select is(
  (select available::numeric from public.leave_balance_projections
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and leave_type_id = '66666666-6666-6666-6666-000000000001'
     and leave_year_id = (select id from public.leave_years
                          where label = '2026'
                            and company_id = '22222222-2222-2222-2222-222222222211')),
  15.00::numeric, 'Available reduced to 15'
);

-- Double-decide is blocked (no double posting possible)
select throws_ok($$
  select public.decide_leave_request(
    'ddddddd3-0000-0000-0000-000000000001', 'approve')
$$, '22000', null, 'Approved request cannot be decided again');

-- Cancellation: request as employee, approve as manager → one reversal
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';
select lives_ok($$
  select public.request_leave_cancellation(
    'ddddddd3-0000-0000-0000-000000000001', 'Trip cancelled')
$$, 'Employee requests cancellation of approved leave');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';
select lives_ok($$
  select public.decide_leave_cancellation(
    (select id from public.leave_cancellations
     where request_id = 'ddddddd3-0000-0000-0000-000000000001'),
    'approve')
$$, 'Manager approves the cancellation');

select is(
  (select available::numeric from public.leave_balance_projections
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and leave_type_id = '66666666-6666-6666-6666-000000000001'
     and leave_year_id = (select id from public.leave_years
                          where label = '2026'
                            and company_id = '22222222-2222-2222-2222-222222222211')),
  20.00::numeric, 'Cancellation reversal restores the balance to 20'
);

-- ---------------------------------------------------------------------------
-- Ledger immutability and reconciliation
-- ---------------------------------------------------------------------------
reset role;
select throws_ok(
  $$update public.leave_ledger set amount = 99 where txn_type = 'accrual'$$,
  'P0001', 'This table is append-only', 'Ledger rows cannot be updated');

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';
select is(
  (select count(*)::int from public.reconcile_leave_balances()),
  0, 'Projections agree with the ledger after the full lifecycle'
);

select * from finish();
rollback;
