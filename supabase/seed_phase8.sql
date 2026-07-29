-- =============================================================================
-- Phase 8 development seed: a saved view, a report schedule and its recipients
-- =============================================================================
--
-- Natural keys throughout, so re-running the seed updates rather than
-- duplicates. Every earlier phase produced a duplicate-row defect the first
-- time a seed was re-run; this one is written with that already learned.

-- A saved view belonging to the group HR administrator.
insert into public.saved_report_views
  (id, company_id, report_id, owner_user_id, name, parameters, is_shared)
select
  '1c000008-0000-0000-0000-000000000001',
  '22222222-2222-2222-2222-222222222211',
  r.id,
  '11111111-1111-1111-1111-111111111102',
  'Contracts ending this quarter',
  '{"p_within_days": 90}'::jsonb,
  true
from public.report_definitions r
where r.code = 'contract_expiry'
on conflict (id) do update set
  name = excluded.name,
  parameters = excluded.parameters,
  is_shared = excluded.is_shared;

-- A monthly headcount report scheduled for the first of the month.
insert into public.report_schedules
  (id, company_id, report_id, saved_view_id, name, frequency, day_of_month,
   send_at, format, created_by, is_active, next_run_on)
select
  '1d000008-0000-0000-0000-000000000001',
  '22222222-2222-2222-2222-222222222211',
  r.id,
  null,
  'Monthly headcount',
  'monthly',
  1,
  '07:00',
  'csv',
  '11111111-1111-1111-1111-111111111102',
  true,
  date_trunc('month', current_date + interval '1 month')::date
from public.report_definitions r
where r.code = 'headcount'
on conflict (id) do update set
  name = excluded.name,
  frequency = excluded.frequency,
  day_of_month = excluded.day_of_month,
  is_active = excluded.is_active;

-- Two recipients: the company HR manager, who holds `employees.read`, and an
-- ordinary employee, who does not. The second is deliberate — the schedule job
-- must skip them at send time and record why, rather than delivering a report
-- they are not entitled to.
insert into public.report_schedule_recipients (id, schedule_id, employee_id)
select '1e000008-0000-0000-0000-000000000001',
       '1d000008-0000-0000-0000-000000000001', e.id
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0002'
on conflict (schedule_id, employee_id) do nothing;

insert into public.report_schedule_recipients (id, schedule_id, employee_id)
select '1e000008-0000-0000-0000-000000000002',
       '1d000008-0000-0000-0000-000000000001', e.id
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004'
on conflict (schedule_id, employee_id) do nothing;
