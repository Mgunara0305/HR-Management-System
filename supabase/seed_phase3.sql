-- =============================================================================
-- Phase 3 development seed — FICTIONAL. Idempotent. Entitlement numbers are
-- DEVELOPMENT DEFAULTS ONLY; production values require professional review
-- per docs/21_ZIMBABWE_CONFIGURATION_CHECKLIST.md.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Leave types (group catalogue)
-- ---------------------------------------------------------------------------
insert into public.leave_types (id, company_id, code, name, is_paid, balance_source, gender_restriction, sort_order) values
  ('66666666-6666-6666-6666-000000000001', null, 'ANN',  'Annual leave',              true,  'ledger', null, 10),
  ('66666666-6666-6666-6666-000000000002', null, 'SIC',  'Sick leave',                true,  'ledger', null, 20),
  ('66666666-6666-6666-6666-000000000003', null, 'MAT',  'Maternity leave',           true,  'ledger', 'female', 30),
  ('66666666-6666-6666-6666-000000000004', null, 'PAT',  'Paternity leave',           true,  'ledger', 'male', 40),
  ('66666666-6666-6666-6666-000000000005', null, 'COM',  'Compassionate leave',       true,  'ledger', null, 50),
  ('66666666-6666-6666-6666-000000000006', null, 'STU',  'Study leave',               true,  'ledger', null, 60),
  ('66666666-6666-6666-6666-000000000007', null, 'EXA',  'Examination leave',         true,  'ledger', null, 70),
  ('66666666-6666-6666-6666-000000000008', null, 'UNP',  'Unpaid leave',              false, 'ledger', null, 80),
  ('66666666-6666-6666-6666-000000000009', null, 'SPE',  'Special leave',             true,  'ledger', null, 90),
  ('66666666-6666-6666-6666-000000000010', null, 'FAM',  'Family-responsibility leave', true,'ledger', null, 100),
  ('66666666-6666-6666-6666-000000000011', null, 'IOD',  'Injury-on-duty leave',      true,  'ledger', null, 110),
  ('66666666-6666-6666-6666-000000000012', null, 'ADM',  'Administrative leave',      true,  'ledger', null, 120),
  ('66666666-6666-6666-6666-000000000013', null, 'TOIL', 'Time off in lieu',          true,  'toil',   null, 130)
on conflict (id) do nothing;

-- Company-specific custom type example
insert into public.leave_types (id, company_id, code, name, is_paid, sort_order)
values ('66666666-6666-6666-6666-000000000014',
        '22222222-2222-2222-2222-222222222211', 'SPT', 'Sports leave', true, 140)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Group default policies + rules (effective from 2020-01-01)
-- ---------------------------------------------------------------------------
insert into public.leave_policies (id, company_id, leave_type_id, name) values
  ('77777777-7777-7777-7777-000000000001', null, '66666666-6666-6666-6666-000000000001', 'Standard annual leave'),
  ('77777777-7777-7777-7777-000000000002', null, '66666666-6666-6666-6666-000000000002', 'Standard sick leave'),
  ('77777777-7777-7777-7777-000000000003', null, '66666666-6666-6666-6666-000000000003', 'Standard maternity leave'),
  ('77777777-7777-7777-7777-000000000004', null, '66666666-6666-6666-6666-000000000004', 'Standard paternity leave'),
  ('77777777-7777-7777-7777-000000000005', null, '66666666-6666-6666-6666-000000000005', 'Standard compassionate leave'),
  ('77777777-7777-7777-7777-000000000006', null, '66666666-6666-6666-6666-000000000006', 'Standard study leave'),
  ('77777777-7777-7777-7777-000000000007', null, '66666666-6666-6666-6666-000000000007', 'Standard examination leave'),
  ('77777777-7777-7777-7777-000000000008', null, '66666666-6666-6666-6666-000000000008', 'Standard unpaid leave'),
  ('77777777-7777-7777-7777-000000000009', null, '66666666-6666-6666-6666-000000000009', 'Standard special leave'),
  ('77777777-7777-7777-7777-000000000010', null, '66666666-6666-6666-6666-000000000010', 'Standard family-responsibility leave'),
  ('77777777-7777-7777-7777-000000000011', null, '66666666-6666-6666-6666-000000000011', 'Standard injury-on-duty leave'),
  ('77777777-7777-7777-7777-000000000012', null, '66666666-6666-6666-6666-000000000012', 'Standard administrative leave'),
  ('77777777-7777-7777-7777-000000000013', null, '66666666-6666-6666-6666-000000000013', 'Standard time off in lieu')
on conflict (id) do nothing;

-- Annual: THE default 2.5/month rule
insert into public.leave_policy_rules (
  id, policy_id, effective_from, accrual_frequency, accrual_amount,
  partial_month_treatment, carry_forward_max_days, carry_forward_expiry_months,
  allow_encashment, notice_days, allow_backdate_days, reserve_on_pending,
  allow_half_day, min_request_days
) values (
  '88888888-8888-8888-8888-000000000001',
  '77777777-7777-7777-7777-000000000001', date '2020-01-01', 'monthly', 2.5,
  'none', 10, 3, true, 2, 3, true, true, 0.5
)
on conflict (id) do nothing;

-- Sick: annual entitlement, HR verification, documents over 2 days, backdatable
insert into public.leave_policy_rules (
  id, policy_id, effective_from, accrual_frequency, accrual_amount,
  annual_entitlement_days, hr_verification_required, document_required_over_days,
  allow_backdate_days, reserve_on_pending, allow_half_day
) values (
  '88888888-8888-8888-8888-000000000002',
  '77777777-7777-7777-7777-000000000002', date '2020-01-01', 'annual', 0,
  30, true, 2, 30, false, true
)
on conflict (id) do nothing;

-- Maternity / paternity / compassionate / study / exam / special / family /
-- IOD / administrative: fixed annual entitlements (dev defaults)
insert into public.leave_policy_rules (
  id, policy_id, effective_from, accrual_frequency, accrual_amount,
  annual_entitlement_days, document_required, hr_verification_required,
  allow_backdate_days, min_service_months
)
select v.id::uuid, v.policy::uuid, date '2020-01-01', 'annual', 0,
       v.days, v.doc, v.hr, v.backdate, v.service
from (values
  ('88888888-8888-8888-8888-000000000003', '77777777-7777-7777-7777-000000000003', 98.0, true,  true, 14, 12),
  ('88888888-8888-8888-8888-000000000004', '77777777-7777-7777-7777-000000000004', 12.0, true,  false, 14, 12),
  ('88888888-8888-8888-8888-000000000005', '77777777-7777-7777-7777-000000000005', 12.0, false, false, 14, 0),
  ('88888888-8888-8888-8888-000000000006', '77777777-7777-7777-7777-000000000006', 10.0, true,  true, 0, 12),
  ('88888888-8888-8888-8888-000000000007', '77777777-7777-7777-7777-000000000007', 5.0,  true,  false, 0, 6),
  ('88888888-8888-8888-8888-000000000009', '77777777-7777-7777-7777-000000000009', 5.0,  false, true, 7, 0),
  ('88888888-8888-8888-8888-000000000010', '77777777-7777-7777-7777-000000000010', 12.0, false, false, 7, 0),
  ('88888888-8888-8888-8888-000000000011', '77777777-7777-7777-7777-000000000011', 180.0, true, true, 30, 0),
  ('88888888-8888-8888-8888-000000000012', '77777777-7777-7777-7777-000000000012', 30.0, false, true, 7, 0)
) as v(id, policy, days, doc, hr, backdate, service)
on conflict (id) do nothing;

-- Unpaid: no balance tracking, HR verification
insert into public.leave_policy_rules (
  id, policy_id, effective_from, accrual_frequency, accrual_amount,
  hr_verification_required, reserve_on_pending, allow_backdate_days
) values (
  '88888888-8888-8888-8888-000000000008',
  '77777777-7777-7777-7777-000000000008', date '2020-01-01', 'none', 0,
  true, false, 14
)
on conflict (id) do nothing;

-- TOIL: balance from the TOIL ledger; hourly allowed
insert into public.leave_policy_rules (
  id, policy_id, effective_from, accrual_frequency, accrual_amount,
  allow_hourly, allow_half_day, reserve_on_pending
) values (
  '88888888-8888-8888-8888-000000000013',
  '77777777-7777-7777-7777-000000000013', date '2020-01-01', 'none', 0,
  true, true, false
)
on conflict (id) do nothing;

-- Group-wide assignments for every standard policy
insert into public.leave_policy_assignments (id, policy_id, scope_type, effective_from)
select ('99999999-9999-9999-9999-0000000000' || lpad(n::text, 2, '0'))::uuid,
       ('77777777-7777-7777-7777-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'group', date '2020-01-01'
from generate_series(1, 13) n
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Overtime types and shift templates (Acacia)
-- ---------------------------------------------------------------------------
insert into public.overtime_types (id, company_id, code, name, category, rate_reference, toil_rate, max_monthly_hours) values
  ('aaaaaaa3-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211', 'NORM', 'Normal overtime',        'normal',        1.5, 1.0, 40),
  ('aaaaaaa3-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211', 'REST', 'Rest-day overtime',      'rest_day',      2.0, 1.5, 24),
  ('aaaaaaa3-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211', 'PUBH', 'Public-holiday overtime','public_holiday',2.5, 2.0, 16),
  ('aaaaaaa3-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222211', 'NGHT', 'Night overtime',         'night',         1.75, 1.0, 40)
on conflict (id) do nothing;

insert into public.shift_templates (id, company_id, code, name, kind, start_time, end_time, break_minutes, grace_in_minutes, overtime_after_minutes) values
  ('bbbbbbb3-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222211', 'DAY',   'Day shift',   'fixed', '08:30', '17:00', 60, 10, 30),
  ('bbbbbbb3-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222211', 'EARLY', 'Early shift', 'fixed', '07:00', '15:30', 60, 10, 30),
  ('bbbbbbb3-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222211', 'LATE',  'Late shift',  'fixed', '12:00', '20:30', 60, 10, 30),
  ('bbbbbbb3-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222211', 'NGT',   'Night shift', 'night', '22:00', '06:00', 45, 15, 30)
on conflict (id) do nothing;

insert into public.shift_patterns (id, company_id, code, name, cycle_days)
values ('bbbbbbb3-0000-0000-0000-000000000010',
        '22222222-2222-2222-2222-222222222211', 'RET-WK', 'Retail week (Mon–Fri days)', 7)
on conflict (id) do nothing;

insert into public.shift_pattern_days (pattern_id, day_no, shift_template_id)
select 'bbbbbbb3-0000-0000-0000-000000000010', d,
       case when d between 1 and 5 then 'bbbbbbb3-0000-0000-0000-000000000001'::uuid end
from generate_series(1, 7) d
on conflict (pattern_id, day_no) do nothing;

-- ---------------------------------------------------------------------------
-- A published roster for the retail team, week of 20–26 July 2026
-- ---------------------------------------------------------------------------
insert into public.rosters (id, company_id, department_id, name, period_start, period_end,
                            status, published_at)
values ('ccccccc3-0000-0000-0000-000000000001',
        '22222222-2222-2222-2222-222222222211',
        '22222222-2222-2222-2222-222222222253',
        'Retail week 30', date '2026-07-20', date '2026-07-26', 'published', now())
on conflict (id) do nothing;

-- Nyasha + two bulk retail employees, Mon–Fri day shifts
insert into public.roster_assignments (roster_id, employee_id, work_date, shift_template_id)
select 'ccccccc3-0000-0000-0000-000000000001', e.id, d::date,
       'bbbbbbb3-0000-0000-0000-000000000001'
from generate_series(date '2026-07-20', date '2026-07-24', interval '1 day') d
cross join (
  select id from public.employees
  where id = '33333333-3333-3333-3333-000000000004'
  union all
  (select e2.id from public.employees e2
   join public.employee_assignments a on a.employee_id = e2.id
     and a.effective_to is null and a.assignment_type = 'primary'
   where a.department_id = '22222222-2222-2222-2222-222222222253'
     and e2.record_status = 'active'
     and e2.id <> '33333333-3333-3333-3333-000000000004'
     and e2.id <> '33333333-3333-3333-3333-000000000003'
   order by e2.employee_number limit 2)
) e
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Clock events for that week (Nyasha: normal days, one late, one missing out)
-- ---------------------------------------------------------------------------
insert into public.raw_clock_events (company_id, employee_id, event_time, kind, source)
select '22222222-2222-2222-2222-222222222211',
       '33333333-3333-3333-3333-000000000004', v.t::timestamptz, v.k, 'import'
from (values
  ('2026-07-20 08:26+02', 'in'),  ('2026-07-20 17:04+02', 'out'),
  ('2026-07-21 08:31+02', 'in'),  ('2026-07-21 17:02+02', 'out'),
  ('2026-07-22 09:05+02', 'in'),  ('2026-07-22 17:15+02', 'out'),   -- late day
  ('2026-07-23 08:28+02', 'in'),                                     -- missing out
  ('2026-07-24 08:24+02', 'in'),  ('2026-07-24 17:01+02', 'out')
) as v(t, k)
on conflict do nothing;

-- Derive the attendance records for the seeded week
select app.derive_attendance('33333333-3333-3333-3333-000000000004', d::date)
from generate_series(date '2026-07-20', date '2026-07-24', interval '1 day') d;

-- ---------------------------------------------------------------------------
-- Opening balances for key employees (posted through the ledger)
-- ---------------------------------------------------------------------------
select app.post_leave_txn(
  e.employee_id::uuid, '66666666-6666-6666-6666-000000000001',
  'opening_balance', e.amount, date '2026-01-01',
  'seed:opening:' || e.employee_id, '88888888-8888-8888-8888-000000000001',
  'seed', null, 'Development opening balance')
from (values
  ('33333333-3333-3333-3333-000000000002', 10.0),
  ('33333333-3333-3333-3333-000000000003', 8.0),
  ('33333333-3333-3333-3333-000000000004', 5.0),
  ('33333333-3333-3333-3333-000000000007', 6.0)
) as e(employee_id, amount);

-- ---------------------------------------------------------------------------
-- Accrue the completed months of 2026 (idempotent; June is the latest
-- completed month at seed time)
-- ---------------------------------------------------------------------------
select public.run_leave_accrual(make_date(2026, m, 1))
from generate_series(1, 6) m;
