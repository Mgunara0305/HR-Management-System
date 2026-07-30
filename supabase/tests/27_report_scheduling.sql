-- pgTAP: Phase 8 report scheduling.
--
-- A scheduled report is the only place data leaves the system on a timer
-- rather than because somebody asked. The property under test is that the
-- recipient's entitlement is evaluated **at send time**, not when the schedule
-- was created — a schedule set up in March must not still be delivering in
-- June to somebody who has changed role since. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------
select ok(
  (select count(*) from public.report_schedules
   where id = '1d000008-0000-0000-0000-000000000001') = 1,
  'The seeded schedule exists');

select is(
  (select count(*)::int from public.report_schedule_recipients
   where schedule_id = '1d000008-0000-0000-0000-000000000001'),
  2, 'It has two recipients');

-- Recipients are employees rather than free-text addresses, which is what
-- makes a permission check possible at all.
select ok(
  (select count(*) from information_schema.columns
   where table_schema = 'public' and table_name = 'report_schedule_recipients'
     and column_name = 'employee_id') = 1,
  'A recipient is an employee record, not an address');

select is(
  (select count(*)::int from information_schema.columns
   where table_schema = 'public' and table_name = 'report_schedule_recipients'
     and column_name in ('email','email_address','recipient_email')),
  0, 'There is no free-text address column to route around the check');

-- ---------------------------------------------------------------------------
-- Running the schedule
-- ---------------------------------------------------------------------------
set local role postgres;

update public.report_schedules
   set day_of_month = extract(day from current_date)::int,
       next_run_on = current_date
 where id = '1d000008-0000-0000-0000-000000000001';

select is(
  public.run_report_schedules(current_date), 1,
  'Exactly one of the two recipients is delivered to');

-- The HR manager holds employees.read and receives the notification.
-- Scoped to the delivery this run produced. Counting every report.scheduled
-- notification ever sent to this employee made the assertion depend on whether
-- the job had been run before — which it had, leaving a notification from a
-- previous day and turning a correct delivery into a failure.
select is(
  (select count(*)::int from public.notifications n
   join public.employees e on e.profile_id = n.user_id
   where n.type = 'report.scheduled'
     and e.employee_number = 'ACA-0002'
     and n.logical_key like '%' || current_date::text),
  1, 'The recipient who holds the permission is notified');

-- The ordinary employee does not, and the skip is recorded with its reason
-- rather than failing silently.
select is(
  (select count(*)::int from public.notifications n
   join public.employees e on e.profile_id = n.user_id
   where n.type = 'report.scheduled'
     and e.employee_number = 'ACA-0004'
     and n.logical_key like '%' || current_date::text),
  0, 'The recipient who does not hold the permission is not notified');

-- At least one, not exactly one: the export log is append-only by design, so
-- it accumulates every real run rather than being resettable for a test.
select ok(
  (select count(*) from public.report_exports
   where schedule_id = '1d000008-0000-0000-0000-000000000001'
     and parameters->>'skipped' like '%employees.read%') >= 1,
  'The skip is recorded in the export log with its reason');

select is(
  (select delivery from public.report_exports
   where schedule_id = '1d000008-0000-0000-0000-000000000001' limit 1),
  'scheduled',
  'A scheduled delivery is recorded in the same log as a manual download');

-- ---------------------------------------------------------------------------
-- Idempotence and advancement
-- ---------------------------------------------------------------------------
select ok(
  (select next_run_on from public.report_schedules
   where id = '1d000008-0000-0000-0000-000000000001') > current_date,
  'The schedule advances so the same run does not repeat');

select is(
  public.run_report_schedules(current_date), 0,
  'Running again the same day delivers nothing further');

-- An archived report must not keep being delivered.
update public.report_definitions set is_archived = true
 where code = 'headcount';
update public.report_schedules set next_run_on = current_date
 where id = '1d000008-0000-0000-0000-000000000001';

select is(
  public.run_report_schedules(current_date), 0,
  'A schedule for an archived report delivers nothing');

select * from finish();
rollback;
