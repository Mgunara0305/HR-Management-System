-- pgTAP: attendance derivation, raw-event immutability, corrections,
-- rosters, swaps, overtime, and TOIL. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(18);

-- ---------------------------------------------------------------------------
-- Seeded derivation results (timezone-aware since migration 25)
-- ---------------------------------------------------------------------------
select is(
  (select status from public.attendance_records
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and work_date = date '2026-07-22'),
  'late', '09:05 clock-in against an 08:30 shift is late'
);

select is(
  (select late_minutes from public.attendance_records
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and work_date = date '2026-07-22'),
  25, 'Late minutes computed net of the 10-minute grace'
);

select is(
  (select status from public.attendance_records
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and work_date = date '2026-07-23'),
  'missing_clock_out', 'Missing clock-out becomes an exception, never invented'
);

-- ---------------------------------------------------------------------------
-- Raw events: append-only + exact-duplicate collapse
-- ---------------------------------------------------------------------------
select throws_ok(
  $$delete from public.raw_clock_events
    where employee_id = '33333333-3333-3333-3333-000000000004'$$,
  'P0001', 'This table is append-only', 'Raw clock events cannot be deleted');

insert into public.raw_clock_events
  (company_id, employee_id, event_time, kind, source)
values ('22222222-2222-2222-2222-222222222211',
        '33333333-3333-3333-3333-000000000004',
        timestamptz '2026-07-20 08:26+02', 'in', 'import')
on conflict (employee_id, event_time, kind) do nothing;

select is(
  (select count(*)::int from public.raw_clock_events
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and event_time = timestamptz '2026-07-20 08:26+02' and kind = 'in'),
  1, 'Exact duplicate clock events collapse silently'
);

-- ---------------------------------------------------------------------------
-- Correction lifecycle: original preserved, derived values updated
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

insert into public.attendance_corrections (
  id, record_id, company_id, original, requested, reason, requested_by
)
select 'ddddddd8-0000-0000-0000-000000000001', ar.id, ar.company_id,
       jsonb_build_object('clock_out', ar.clock_out, 'status', ar.status),
       jsonb_build_object('clock_out', '2026-07-23T17:02:00+02:00', 'status', 'present'),
       'Forgot to clock out', '11111111-1111-1111-1111-111111111106'
from public.attendance_records ar
where ar.employee_id = '33333333-3333-3333-3333-000000000004'
  and ar.work_date = date '2026-07-23';

select throws_ok($$
  select public.decide_attendance_correction(
    'ddddddd8-0000-0000-0000-000000000001', 'approve')
$$, '42501', 'You cannot approve your own correction',
  'Employee cannot approve their own correction');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select is(
  public.decide_attendance_correction(
    'ddddddd8-0000-0000-0000-000000000001', 'approve'),
  'approved', 'Manager approves the correction');

select is(
  (select status from public.attendance_records
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and work_date = date '2026-07-23'),
  'present', 'Corrected record now reads present'
);

select is(
  (select count(*)::int from public.raw_clock_events
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and event_time::date = date '2026-07-23'),
  1, 'Raw events untouched by the correction'
);

-- ---------------------------------------------------------------------------
-- Roster guards: double-booking rejected
-- ---------------------------------------------------------------------------
reset role;
select throws_ok($$
  insert into public.roster_assignments (roster_id, employee_id, work_date, shift_template_id)
  values ('ccccccc3-0000-0000-0000-000000000001',
          '33333333-3333-3333-3333-000000000004',
          date '2026-07-21', 'bbbbbbb3-0000-0000-0000-000000000002')
$$, '23505', null, 'Second live shift on the same day is rejected');

-- Publish blocks rosters that clash with approved leave
insert into public.rosters (id, company_id, name, period_start, period_end)
values ('ccccccc8-0000-0000-0000-000000000001',
        '22222222-2222-2222-2222-222222222211',
        'Clash test', date '2026-09-07', date '2026-09-11');

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

-- HR submits + approves leave for Nyasha on 9 Sep (on her behalf)
select lives_ok($$
  select public.submit_leave_request(
    'ddddddd8-0000-0000-0000-000000000002',
    '33333333-3333-3333-3333-000000000004',
    '66666666-6666-6666-6666-000000000001',
    date '2026-09-09', date '2026-09-09')
$$, 'HR submits leave on behalf of the employee');
select lives_ok($$
  select public.decide_leave_request('ddddddd8-0000-0000-0000-000000000002', 'approve')
$$, 'HR approves it');

reset role;
insert into public.roster_assignments (roster_id, employee_id, work_date, shift_template_id)
values ('ccccccc8-0000-0000-0000-000000000001',
        '33333333-3333-3333-3333-000000000004',
        date '2026-09-09', 'bbbbbbb3-0000-0000-0000-000000000001');

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select throws_ok($$
  select public.publish_roster('ccccccc8-0000-0000-0000-000000000001')
$$, '22000', null, 'Publication rejects assignments on approved leave');

-- ---------------------------------------------------------------------------
-- Overtime approval → payroll-ready record; TOIL conversion; lock guard
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

insert into public.overtime_requests (
  id, company_id, employee_id, overtime_type_id, work_date,
  planned_minutes, reason, requested_by
) values (
  'ddddddd8-0000-0000-0000-000000000003',
  '22222222-2222-2222-2222-222222222211',
  '33333333-3333-3333-3333-000000000004',
  'aaaaaaa3-0000-0000-0000-000000000001', date '2026-07-25', 120,
  'Stocktake', '11111111-1111-1111-1111-111111111106');

select throws_ok($$
  select public.decide_overtime_request(
    'ddddddd8-0000-0000-0000-000000000003', 'approve')
$$, '42501', 'You cannot approve your own overtime',
  'Employee cannot approve their own overtime');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select is(
  public.decide_overtime_request(
    'ddddddd8-0000-0000-0000-000000000003', 'approve', true),
  'approved', 'Manager approves overtime with TOIL conversion');

select is(
  (select status from public.overtime_records
   where request_id = 'ddddddd8-0000-0000-0000-000000000003'),
  'converted_toil', 'Overtime record created as TOIL-converted'
);

select is(
  public.toil_balance('33333333-3333-3333-3333-000000000004'),
  2.00::numeric, '120 minutes at rate 1.0 credit 2.0 TOIL hours'
);

-- Payroll lock: once locked, the record is immutable
reset role;
update public.overtime_records
   set locked_by_payroll = true
 where request_id = 'ddddddd8-0000-0000-0000-000000000003';

select throws_ok($$
  update public.overtime_records set minutes = 999
  where request_id = 'ddddddd8-0000-0000-0000-000000000003'
$$, '42501', 'This overtime record is locked by payroll',
  'Locked overtime cannot be modified');

select * from finish();
rollback;
