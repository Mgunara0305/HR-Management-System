-- =============================================================================
-- Phase 8 / Migration 78: the report functions and the metric catalogue
-- (REP-001)
-- =============================================================================
--
-- Every report is a named `security invoker` function. The caller's row level
-- security decides what comes back, so the same report run by a group HR
-- administrator and by a line manager returns different rows without either of
-- them needing a different report.
--
-- `report_definitions.source_function` names one of these. Nothing anywhere
-- stores report SQL, so a report definition cannot be edited into an arbitrary
-- query against tables the editor could not otherwise read.

-- Current assignment for an employee, used by most reports.
create or replace function public.current_assignment(p_employee uuid)
returns public.employee_assignments
language sql
stable
security invoker
as $$
  select * from public.employee_assignments
  where employee_id = p_employee
    and effective_from <= current_date
    and (effective_to is null or effective_to >= current_date)
  order by effective_from desc
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create or replace function public.report_headcount(
  p_company uuid default null,
  p_as_of   date default current_date
)
returns table (
  company        text,
  department     text,
  employment_type text,
  headcount      bigint,
  women          bigint,
  men            bigint
)
language sql
stable
security invoker
as $$
  select c.name,
         coalesce(d.name, 'Unassigned'),
         e.employment_type,
         count(*),
         count(*) filter (where e.gender = 'female'),
         count(*) filter (where e.gender = 'male')
  from public.employees e
  join public.companies c on c.id = e.company_id
  left join lateral (select * from public.employee_assignments a
                     where a.employee_id = e.id
                       and a.effective_from <= p_as_of
                       and (a.effective_to is null or a.effective_to >= p_as_of)
                     order by a.effective_from desc limit 1) asg on true
  left join public.departments d on d.id = asg.department_id
  where e.employment_status = 'active'
    and e.record_status <> 'archived'
    and e.current_start_date <= p_as_of
    and (p_company is null or e.company_id = p_company)
  group by 1, 2, 3
  order by 1, 2, 3;
$$;

create or replace function public.report_joiners_leavers(
  p_company uuid default null,
  p_from    date default (current_date - 365),
  p_to      date default current_date
)
returns table (
  company        text,
  employee_number text,
  employee_name  text,
  movement       text,
  movement_date  date,
  reason         text
)
language sql
stable
security invoker
as $$
  select c.name, e.employee_number, trim(e.first_name || ' ' || e.surname),
         'joiner', e.current_start_date, e.employment_type
  from public.employees e
  join public.companies c on c.id = e.company_id
  where e.current_start_date between p_from and p_to
    and e.record_status <> 'archived'
    and (p_company is null or e.company_id = p_company)
  union all
  select c.name, e.employee_number, trim(e.first_name || ' ' || e.surname),
         'leaver', e.archived_at::date, coalesce(e.archive_reason, e.employment_status)
  from public.employees e
  join public.companies c on c.id = e.company_id
  where e.archived_at::date between p_from and p_to
    and (p_company is null or e.company_id = p_company)
  order by 5 desc, 3;
$$;

create or replace function public.report_contract_expiry(
  p_company uuid default null,
  p_within_days integer default 90
)
returns table (
  company         text,
  employee_number text,
  employee_name   text,
  contract_type   text,
  ends_on         date,
  days_remaining  integer
)
language sql
stable
security invoker
as $$
  select c.name, e.employee_number, trim(e.first_name || ' ' || e.surname),
         ec.contract_type, ec.end_date,
         (ec.end_date - current_date)::integer
  from public.employee_contracts ec
  join public.employees e on e.id = ec.employee_id
  join public.companies c on c.id = e.company_id
  where ec.end_date is not null
    and ec.end_date between current_date and current_date + greatest(p_within_days, 0)
    and e.record_status <> 'archived'
    and (p_company is null or e.company_id = p_company)
  order by ec.end_date;
$$;

-- ---------------------------------------------------------------------------
-- Leave
-- ---------------------------------------------------------------------------
create or replace function public.report_leave_balances(
  p_company uuid default null
)
returns table (
  company         text,
  employee_number text,
  employee_name   text,
  leave_type      text,
  accrued         numeric,
  taken           numeric,
  pending         numeric,
  available       numeric
)
language sql
stable
security invoker
as $$
  select c.name, e.employee_number, trim(e.first_name || ' ' || e.surname),
         lt.name, b.accrued, b.taken, b.pending, b.available
  from public.leave_balance_projections b
  join public.employees e on e.id = b.employee_id
  join public.companies c on c.id = e.company_id
  join public.leave_types lt on lt.id = b.leave_type_id
  where e.record_status <> 'archived'
    and (p_company is null or b.company_id = p_company)
  order by 1, 3, 4;
$$;

-- ---------------------------------------------------------------------------
-- Safety
-- ---------------------------------------------------------------------------
create or replace function public.report_safety_incidents(
  p_company uuid default null,
  p_from    date default (current_date - 365),
  p_to      date default current_date
)
returns table (
  company       text,
  reference     text,
  incident_type text,
  severity      text,
  occurred_on   date,
  department    text,
  status        text,
  reportable    boolean
)
language sql
stable
security invoker
as $$
  select c.name, i.reference, i.incident_type, i.severity,
         i.occurred_at::date, coalesce(d.name, '—'), i.status, i.is_reportable
  from public.hse_incidents i
  join public.companies c on c.id = i.company_id
  left join public.departments d on d.id = i.department_id
  where i.occurred_at::date between p_from and p_to
    and (p_company is null or i.company_id = p_company)
  order by i.occurred_at desc;
$$;

-- ---------------------------------------------------------------------------
-- Training
-- ---------------------------------------------------------------------------
create or replace function public.report_training_expiry(
  p_company uuid default null,
  p_within_days integer default 90
)
returns table (
  company         text,
  employee_number text,
  employee_name   text,
  course          text,
  completed_on    date,
  expires_on      date,
  days_remaining  integer
)
language sql
stable
security invoker
as $$
  select c.name, e.employee_number, trim(e.first_name || ' ' || e.surname),
         tc.title, en.completed_on, en.certificate_expires_on,
         (en.certificate_expires_on - current_date)::integer
  from public.training_enrolments en
  join public.employees e on e.id = en.employee_id
  join public.companies c on c.id = e.company_id
  join public.training_sessions ts on ts.id = en.session_id
  join public.training_courses tc on tc.id = ts.course_id
  where en.certificate_expires_on is not null
    and en.certificate_expires_on <= current_date + greatest(p_within_days, 0)
    and e.record_status <> 'archived'
    and (p_company is null or e.company_id = p_company)
  order by en.certificate_expires_on;
$$;

-- ---------------------------------------------------------------------------
-- Assets
-- ---------------------------------------------------------------------------
create or replace function public.report_asset_register(
  p_company uuid default null
)
returns table (
  company      text,
  asset_tag    text,
  asset_name   text,
  status       text,
  condition    text,
  held_by      text,
  issued_on    date,
  acknowledged boolean
)
language sql
stable
security invoker
as $$
  select c.name, a.asset_tag, a.name, a.status, a.condition,
         coalesce(trim(e.first_name || ' ' || e.surname), '—'),
         asg.issued_on, asg.acknowledged_at is not null
  from public.assets a
  join public.companies c on c.id = a.company_id
  left join public.asset_assignments asg
    on asg.asset_id = a.id and asg.status = 'issued'
  left join public.employees e on e.id = asg.employee_id
  where (p_company is null or a.company_id = p_company)
  order by 1, 2;
$$;

-- ---------------------------------------------------------------------------
-- Payroll — restricted, and gated by the caller's own row level security
-- ---------------------------------------------------------------------------
create or replace function public.report_payroll_summary(
  p_company uuid default null
)
returns table (
  company        text,
  reference      text,
  status         text,
  currency       text,
  employee_count integer,
  total_gross    numeric,
  total_deductions numeric,
  total_net      numeric,
  approved_at    timestamptz
)
language sql
stable
security invoker
as $$
  select c.name, r.reference, r.status, r.currency_code, r.employee_count,
         r.total_gross, r.total_deductions, r.total_net, r.approved_at
  from public.payroll_runs r
  join public.companies c on c.id = r.company_id
  where (p_company is null or r.company_id = p_company)
  order by r.created_at desc;
$$;

-- ---------------------------------------------------------------------------
-- The catalogue
-- ---------------------------------------------------------------------------
insert into public.report_definitions
  (code, name, description, category, data_category, required_permission,
   source_function, supports_csv, supports_excel) values
  ('headcount', 'Headcount',
   'Active employees by company, department and employment type, with a gender split.',
   'people', 'headcount', 'employees.read', 'report_headcount', true, true),
  ('joiners_leavers', 'Joiners and leavers',
   'People who started or left within the period, with the reason recorded against them.',
   'people', 'headcount', 'employees.read', 'report_joiners_leavers', true, true),
  ('contract_expiry', 'Contract expiry',
   'Fixed-term contracts ending within the window, so renewal decisions are made before the date rather than after it.',
   'compliance', 'headcount', 'employees.read', 'report_contract_expiry', true, true),
  ('leave_balances', 'Leave balances',
   'Accrued, taken, pending and available days per employee per leave type.',
   'time', 'leave', 'leave.read', 'report_leave_balances', true, true),
  ('safety_incidents', 'Safety incidents',
   'Incidents in the period with type, severity and whether they are reportable to the authority. Injury detail is deliberately excluded.',
   'safety', 'safety', 'safety.read', 'report_safety_incidents', true, true),
  ('training_expiry', 'Certificate expiry',
   'Training certificates that have expired or will expire within the window.',
   'talent', 'training', 'training.read', 'report_training_expiry', true, true),
  ('asset_register', 'Asset register',
   'Every asset with its status, condition, current holder and whether they acknowledged receipt.',
   'operations', 'assets', 'assets.read', 'report_asset_register', true, true),
  ('payroll_summary', 'Payroll run summary',
   'Totals per payroll run. Individual pay is not included; a payslip is reached through the payroll module.',
   'payroll', 'payroll', 'payroll.read', 'report_payroll_summary', true, true)
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  source_function = excluded.source_function,
  required_permission = excluded.required_permission;

-- ---------------------------------------------------------------------------
-- Metrics — a figure never appears without these words next to it
-- ---------------------------------------------------------------------------
insert into public.metric_definitions
  (code, name, definition, method, unit, data_category, source_function,
   minimum_population, higher_is_better, caveat) values
  ('headcount', 'Headcount',
   'The number of employees whose employment status is active on the date in question.',
   'Counts employee records with status active, a start date on or before the date, and not archived. Counts people, not full-time equivalents: a part-time employee counts as one.',
   'count', 'headcount', 'report_headcount', null, null,
   'Counts people rather than full-time equivalents. Not comparable with an FTE figure.'),
  ('joiners', 'Joiners',
   'The number of employees whose current period of employment began within the period.',
   'Counts employees by current start date. A rehire counts as a joiner because a new period of employment began.',
   'count', 'headcount', 'report_joiners_leavers', null, true, null),
  ('leavers', 'Leavers',
   'The number of employees whose record was archived within the period.',
   'Counts employees by archive date, which offboarding sets to the termination date.',
   'count', 'headcount', 'report_joiners_leavers', null, false, null),
  ('turnover_rate', 'Turnover rate',
   'Leavers in the period as a percentage of average headcount over the same period.',
   'Leavers divided by the mean of opening and closing headcount, times 100. Includes all leavers regardless of reason — resignations, dismissals and end of fixed term are not separated.',
   'percent', 'headcount', null, 20, false,
   'Includes every reason for leaving. A high figure driven by the end of fixed-term contracts means something quite different from one driven by resignations, so read it with the joiners and leavers report.'),
  ('leave_liability_days', 'Leave liability',
   'Total available leave days accrued and not yet taken, across all employees.',
   'Sums the available balance from the leave projection for all active employees. Includes leave types that are not paid out on termination, so this is not a cash figure.',
   'days', 'leave', 'report_leave_balances', null, false,
   'Not a monetary liability. It includes leave types that are never paid out, and it does not apply any pay rate.'),
  ('absence_days', 'Absence days',
   'Chargeable leave days taken within the period, from approved requests.',
   'Sums the chargeable portion of each day on approved leave requests falling in the period. Excludes non-chargeable days such as public holidays and rest days within a leave span.',
   'days', 'leave', null, null, false, null),
  ('incident_count', 'Safety incidents',
   'Incidents recorded with an occurrence date within the period.',
   'Counts hse_incidents by occurrence date, all types and severities including near misses.',
   'count', 'safety', 'report_safety_incidents', null, false,
   'A rising count can mean more incidents or better reporting. It should not be read on its own as a decline in safety.'),
  ('certificates_expiring', 'Certificates expiring',
   'Training certificates that expire within the window, or have already expired.',
   'Counts training enrolments with a certificate expiry date on or before the horizon. Counts certificates, so one person holding three expiring certificates contributes three.',
   'count', 'training', 'report_training_expiry', null, false, null),
  ('assets_unacknowledged', 'Assets not acknowledged',
   'Assets issued to an employee who has not confirmed receipt.',
   'Counts live asset assignments with no acknowledgement timestamp.',
   'count', 'assets', 'report_asset_register', null, false, null),
  ('contracts_expiring', 'Contracts expiring',
   'Fixed-term contracts with an end date inside the window.',
   'Counts employee contracts with an end date between today and the horizon, for employees who are not archived.',
   'count', 'headcount', 'report_contract_expiry', null, false, null)
on conflict (code) do update set
  name = excluded.name,
  definition = excluded.definition,
  method = excluded.method,
  caveat = excluded.caveat;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.current_assignment(uuid)',
    'public.report_headcount(uuid, date)',
    'public.report_joiners_leavers(uuid, date, date)',
    'public.report_contract_expiry(uuid, integer)',
    'public.report_leave_balances(uuid)',
    'public.report_safety_incidents(uuid, date, date)',
    'public.report_training_expiry(uuid, integer)',
    'public.report_asset_register(uuid)',
    'public.report_payroll_summary(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Every metric and report must name a category the assistant's rules know
-- about, and every report must name a function that exists. Checked here
-- rather than trusted, because a typo would silently produce a report that
-- cannot run.
do $$
declare v_bad text;
begin
  select string_agg(code, ', ') into v_bad
  from public.report_definitions r
  where not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = r.source_function);
  if v_bad is not null then
    raise exception 'Report definitions naming a function that does not exist: %', v_bad;
  end if;

  select string_agg(code, ', ') into v_bad
  from public.report_definitions r
  where not exists (select 1 from public.permissions p where p.key = r.required_permission);
  if v_bad is not null then
    raise exception 'Report definitions naming a permission that does not exist: %', v_bad;
  end if;
end $$;
