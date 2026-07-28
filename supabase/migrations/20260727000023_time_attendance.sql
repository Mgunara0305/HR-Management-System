-- =============================================================================
-- Phase 3 / Migration 23: shifts, rosters, attendance, absences, overtime,
-- time off in lieu, and attendance imports
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Shift templates and rotation patterns
-- ---------------------------------------------------------------------------
create table public.shift_templates (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  code            text not null,
  name            text not null,
  kind            text not null default 'fixed'
                  check (kind in ('fixed','rotating','night','split','weekend','on_call','standby')),
  start_time      time not null,
  end_time        time not null,          -- may be before start_time (cross-midnight)
  crosses_midnight boolean generated always as (end_time <= start_time) stored,
  break_minutes   integer not null default 60,
  paid_break      boolean not null default false,
  grace_in_minutes  integer not null default 10,
  grace_out_minutes integer not null default 10,
  min_rest_hours  numeric(4,1) not null default 11,
  overtime_after_minutes integer,          -- beyond scheduled; null = no auto OT
  is_archived     boolean not null default false,
  created_by      uuid references auth.users (id),
  updated_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (company_id, code)
);

create trigger trg_shift_templates_updated
  before update on public.shift_templates
  for each row execute function app.set_updated_at();

create table public.shift_patterns (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  code        text not null,
  name        text not null,
  cycle_days  integer not null check (cycle_days between 1 and 42),
  is_archived boolean not null default false,
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  unique (company_id, code)
);

create table public.shift_pattern_days (
  id          uuid primary key default gen_random_uuid(),
  pattern_id  uuid not null references public.shift_patterns (id) on delete cascade,
  day_no      integer not null check (day_no >= 1),
  shift_template_id uuid references public.shift_templates (id), -- null = rest day
  unique (pattern_id, day_no)
);

-- ---------------------------------------------------------------------------
-- Rosters
-- ---------------------------------------------------------------------------
create table public.rosters (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  department_id uuid references public.departments (id),
  name          text not null,
  period_start  date not null,
  period_end    date not null,
  status        text not null default 'draft'
                check (status in ('draft','published','archived')),
  version       integer not null default 1,
  published_by  uuid references auth.users (id),
  published_at  timestamptz,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (period_end >= period_start)
);

create index idx_rosters_company on public.rosters (company_id, period_start desc);

create trigger trg_rosters_updated
  before update on public.rosters
  for each row execute function app.set_updated_at();

create table public.roster_assignments (
  id                uuid primary key default gen_random_uuid(),
  roster_id         uuid not null references public.rosters (id) on delete cascade,
  employee_id       uuid not null references public.employees (id),
  work_date         date not null,
  shift_template_id uuid references public.shift_templates (id), -- null = rest day
  status            text not null default 'assigned'
                    check (status in ('assigned','swapped_out','cancelled')),
  note              text,
  created_by        uuid references auth.users (id),
  created_at        timestamptz not null default now()
);

create index idx_roster_assignments_employee
  on public.roster_assignments (employee_id, work_date);
-- One live assignment per employee per date across all rosters.
create unique index uq_roster_assignment_live
  on public.roster_assignments (employee_id, work_date)
  where status = 'assigned';

create table public.shift_swap_requests (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  assignment_id   uuid not null references public.roster_assignments (id),
  counterpart_assignment_id uuid references public.roster_assignments (id),
  requested_by_employee uuid not null references public.employees (id),
  target_employee uuid not null references public.employees (id),
  reason          text,
  status          text not null default 'pending'
                  check (status in ('pending','accepted','approved','rejected','cancelled')),
  decided_by      uuid references public.profiles (id),
  decided_at      timestamptz,
  created_at      timestamptz not null default now(),
  check (requested_by_employee <> target_employee)
);

create index idx_swaps_company_status on public.shift_swap_requests (company_id, status);

-- ---------------------------------------------------------------------------
-- Raw clock events (append-only; corrections never touch these)
-- ---------------------------------------------------------------------------
create table public.raw_clock_events (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  employee_id  uuid not null references public.employees (id),
  event_time   timestamptz not null,
  kind         text not null check (kind in ('in','out','break_start','break_end')),
  source       text not null default 'manual'
               check (source in ('manual','self','supervisor','import','device','api','mobile')),
  device_ref   text,
  gps_status   text,
  note         text,
  import_row_id uuid,
  recorded_by  uuid references auth.users (id),
  created_at   timestamptz not null default now()
);

create index idx_clock_events_employee
  on public.raw_clock_events (employee_id, event_time desc);
-- Exact duplicate events collapse silently.
create unique index uq_clock_events_dedupe
  on public.raw_clock_events (employee_id, event_time, kind);

create trigger trg_raw_clock_events_append_only
  before update or delete on public.raw_clock_events
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Authoritative daily attendance records
-- ---------------------------------------------------------------------------
create table public.attendance_records (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies (id),
  employee_id       uuid not null references public.employees (id),
  work_date         date not null,
  shift_template_id uuid references public.shift_templates (id),
  scheduled_start   timestamptz,
  scheduled_end     timestamptz,
  clock_in          timestamptz,
  clock_out         timestamptz,
  break_minutes     integer not null default 0,
  worked_minutes    integer not null default 0,
  overtime_minutes  integer not null default 0,
  late_minutes      integer not null default 0,
  early_minutes     integer not null default 0,
  status            text not null default 'present' check (status in
                      ('present','absent','late','on_leave','sick','remote','travel',
                       'training','public_holiday','rest_day','suspended',
                       'authorised_absence','unauthorised_absence','partial',
                       'missing_clock_in','missing_clock_out','exception')),
  location_id       uuid references public.locations (id),
  source            text not null default 'derived',
  note              text,
  correction_status text not null default 'none'
                    check (correction_status in ('none','pending','corrected')),
  is_finalised      boolean not null default false,
  created_by        uuid references auth.users (id),
  updated_by        uuid references auth.users (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (employee_id, work_date)
);

create index idx_attendance_company_date on public.attendance_records (company_id, work_date desc);
create index idx_attendance_status on public.attendance_records (company_id, status, work_date desc);

create trigger trg_attendance_records_updated
  before update on public.attendance_records
  for each row execute function app.set_updated_at();

create table public.attendance_breaks (
  id           uuid primary key default gen_random_uuid(),
  record_id    uuid not null references public.attendance_records (id) on delete cascade,
  break_start  timestamptz not null,
  break_end    timestamptz,
  created_at   timestamptz not null default now()
);

create table public.attendance_corrections (
  id            uuid primary key default gen_random_uuid(),
  record_id     uuid not null references public.attendance_records (id) on delete cascade,
  company_id    uuid not null references public.companies (id),
  original      jsonb not null,
  requested     jsonb not null,
  reason        text not null,
  document_id   uuid references public.documents (id),
  status        text not null default 'pending'
                check (status in ('pending','approved','rejected')),
  requested_by  uuid not null references public.profiles (id),
  decided_by    uuid references public.profiles (id),
  decided_at    timestamptz,
  decision_note text,
  created_at    timestamptz not null default now()
);

create index idx_corrections_company_status
  on public.attendance_corrections (company_id, status);

-- ---------------------------------------------------------------------------
-- Absences and explanations
-- ---------------------------------------------------------------------------
create table public.absence_records (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  employee_id    uuid not null references public.employees (id),
  absence_date   date not null,
  duration_days  numeric(4,2) not null default 1,
  category       text not null default 'uncategorised' check (category in
                   ('uncategorised','sick','family','personal','transport',
                    'leave_related','awol','other')),
  status         text not null default 'detected' check (status in
                   ('detected','awaiting_explanation','explained','manager_review',
                    'hr_review','authorised','unauthorised','leave_converted',
                    'attendance_corrected','unresolved')),
  manager_comment text,
  hr_comment     text,
  payroll_impact boolean not null default false,
  disciplinary_flag boolean not null default false,
  return_to_work_date date,
  resolution     text,
  attendance_record_id uuid references public.attendance_records (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (employee_id, absence_date)
);

create index idx_absences_company_status on public.absence_records (company_id, status);

create trigger trg_absence_records_updated
  before update on public.absence_records
  for each row execute function app.set_updated_at();

create table public.absence_explanations (
  id           uuid primary key default gen_random_uuid(),
  absence_id   uuid not null references public.absence_records (id) on delete cascade,
  explanation  text not null,
  document_id  uuid references public.documents (id),
  submitted_by uuid not null references public.profiles (id),
  submitted_at timestamptz not null default now()
);

create table public.return_to_work_interviews (
  id           uuid primary key default gen_random_uuid(),
  absence_id   uuid not null references public.absence_records (id) on delete cascade,
  conducted_by uuid not null references public.profiles (id),
  interview_date date not null default current_date,
  fit_for_work boolean not null default true,
  notes        text,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Overtime and time off in lieu
-- ---------------------------------------------------------------------------
create table public.overtime_types (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  code          text not null,
  name          text not null,
  category      text not null default 'normal'
                check (category in ('normal','rest_day','public_holiday','night')),
  rate_reference numeric(4,2) not null default 1.5, -- configuration reference for Phase 4
  toil_convertible boolean not null default true,
  toil_rate     numeric(4,2) not null default 1.0,  -- hours credited per OT hour
  max_monthly_hours numeric(5,1),
  is_archived   boolean not null default false,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  unique (company_id, code)
);

create table public.overtime_requests (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id),
  overtime_type_id uuid not null references public.overtime_types (id),
  work_date     date not null,
  planned_minutes integer not null check (planned_minutes > 0),
  reason        text not null,
  status        text not null default 'pending'
                check (status in ('pending','approved','rejected','cancelled')),
  requested_by  uuid not null references public.profiles (id),
  decided_by    uuid references public.profiles (id),
  decided_at    timestamptz,
  decision_note text,
  created_at    timestamptz not null default now()
);

create index idx_ot_requests_company on public.overtime_requests (company_id, status);

-- Approved, payroll-consumable overtime facts.
create table public.overtime_records (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id),
  overtime_type_id uuid not null references public.overtime_types (id),
  work_date     date not null,
  minutes       integer not null check (minutes > 0),
  source        text not null default 'request'
                check (source in ('request','attendance','manual')),
  request_id    uuid references public.overtime_requests (id),
  attendance_record_id uuid references public.attendance_records (id),
  status        text not null default 'pending_review'
                check (status in ('pending_review','approved','rejected','converted_toil')),
  approved_by   uuid references public.profiles (id),
  approved_at   timestamptz,
  locked_by_payroll boolean not null default false,  -- Phase 4 sets this
  idempotency_key text not null unique,
  created_at    timestamptz not null default now()
);

create index idx_ot_records_employee on public.overtime_records (employee_id, work_date desc);
create index idx_ot_records_payroll
  on public.overtime_records (company_id, status) where status = 'approved';

-- TOIL ledger (append-only, hours)
create table public.time_off_in_lieu_ledger (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id),
  txn_type      text not null check (txn_type in ('credit','debit','expiry','reversal')),
  hours         numeric(6,2) not null,
  source_type   text,
  source_id     uuid,
  expiry_date   date,
  idempotency_key text not null unique,
  reason        text,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now()
);

create index idx_toil_employee on public.time_off_in_lieu_ledger (employee_id);

create trigger trg_toil_append_only
  before update or delete on public.time_off_in_lieu_ledger
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Attendance imports
-- ---------------------------------------------------------------------------
create table public.attendance_import_jobs (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  file_name   text not null,
  status      text not null default 'uploaded'
              check (status in ('uploaded','mapped','validated','failed','imported','cancelled')),
  column_mapping jsonb not null default '{}'::jsonb,
  totals      jsonb not null default '{}'::jsonb,
  created_by  uuid not null references public.profiles (id),
  created_at  timestamptz not null default now(),
  finished_at timestamptz,
  updated_at  timestamptz not null default now()
);

create trigger trg_attendance_import_jobs_updated
  before update on public.attendance_import_jobs
  for each row execute function app.set_updated_at();

create table public.attendance_import_rows (
  id       uuid primary key default gen_random_uuid(),
  job_id   uuid not null references public.attendance_import_jobs (id) on delete cascade,
  row_no   integer not null,
  raw      jsonb not null,
  parsed   jsonb,
  status   text not null default 'pending'
           check (status in ('pending','valid','invalid','imported','skipped')),
  errors   jsonb not null default '[]'::jsonb,
  unique (job_id, row_no)
);

-- ---------------------------------------------------------------------------
-- Attendance derivation: rebuild one employee-day from raw events + roster
-- ---------------------------------------------------------------------------
create or replace function app.derive_attendance(p_employee uuid, p_date date)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_emp public.employees%rowtype;
  v_shift public.shift_templates%rowtype;
  v_sched_start timestamptz;
  v_sched_end timestamptz;
  v_in timestamptz;
  v_out timestamptz;
  v_break int := 0;
  v_worked int := 0;
  v_late int := 0;
  v_early int := 0;
  v_ot int := 0;
  v_status text;
  v_id uuid;
  v_on_leave boolean;
  v_holiday boolean;
  bs timestamptz;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then return null; end if;

  -- Scheduled shift from the published roster
  select st.* into v_shift
  from public.roster_assignments ra
  join public.rosters r on r.id = ra.roster_id and r.status = 'published'
  join public.shift_templates st on st.id = ra.shift_template_id
  where ra.employee_id = p_employee and ra.work_date = p_date
    and ra.status = 'assigned'
  limit 1;

  if v_shift.id is not null then
    v_sched_start := p_date + v_shift.start_time;
    v_sched_end := case when v_shift.crosses_midnight
      then (p_date + 1) + v_shift.end_time
      else p_date + v_shift.end_time end;
  end if;

  -- Clock events for the scheduled window (or the calendar day)
  select min(event_time) into v_in
  from public.raw_clock_events
  where employee_id = p_employee and kind = 'in'
    and event_time >= coalesce(v_sched_start - interval '4 hours', p_date::timestamptz)
    and event_time <  coalesce(v_sched_end + interval '4 hours', (p_date + 1)::timestamptz);

  select max(event_time) into v_out
  from public.raw_clock_events
  where employee_id = p_employee and kind = 'out'
    and event_time >= coalesce(v_sched_start - interval '4 hours', p_date::timestamptz)
    and event_time <  coalesce(v_sched_end + interval '8 hours', (p_date + 1)::timestamptz);

  -- Break pairing (sequential; unpaired break_start ignored)
  v_break := 0;
  for bs in
    select event_time from public.raw_clock_events
    where employee_id = p_employee and kind = 'break_start'
      and event_time::date = p_date
    order by event_time
  loop
    select extract(epoch from (min(event_time) - bs)) / 60 into v_worked
    from public.raw_clock_events
    where employee_id = p_employee and kind = 'break_end'
      and event_time > bs and event_time::date = p_date;
    if v_worked is not null then
      v_break := v_break + v_worked::int;
    end if;
  end loop;
  v_worked := 0;

  v_on_leave := exists (
    select 1 from public.leave_requests lr
    join public.leave_request_days ld on ld.request_id = lr.id
    where lr.employee_id = p_employee and lr.status = 'approved'
      and ld.day = p_date and ld.chargeable
  );
  v_holiday := exists (
    select 1 from public.public_holidays ph
    where ph.holiday_date = p_date
      and (ph.company_id = v_emp.company_id
           or (ph.company_id is null and ph.organisation_id is not null))
  );

  -- Status resolution
  if v_on_leave then
    v_status := 'on_leave';
  elsif v_emp.employment_status = 'suspended' then
    v_status := 'suspended';
  elsif v_holiday and v_in is null then
    v_status := 'public_holiday';
  elsif v_shift.id is null and v_in is null then
    v_status := 'rest_day';
  elsif v_in is null and v_out is null then
    v_status := 'absent';
  elsif v_in is null then
    v_status := 'missing_clock_in';
  elsif v_out is null then
    v_status := 'missing_clock_out';
  else
    v_worked := greatest(0,
      (extract(epoch from (v_out - v_in)) / 60)::int
      - case when v_shift.id is not null and not v_shift.paid_break
             then greatest(v_break, v_shift.break_minutes)
             else v_break end);
    if v_sched_start is not null then
      v_late := greatest(0, (extract(epoch from (v_in - v_sched_start)) / 60)::int
                            - v_shift.grace_in_minutes);
      v_early := greatest(0, (extract(epoch from (v_sched_end - v_out)) / 60)::int
                             - v_shift.grace_out_minutes);
      if v_shift.overtime_after_minutes is not null then
        v_ot := greatest(0, v_worked
          - (extract(epoch from (v_sched_end - v_sched_start)) / 60)::int
          + case when v_shift.paid_break then 0 else v_shift.break_minutes end);
        if v_ot < v_shift.overtime_after_minutes then v_ot := 0; end if;
      end if;
    end if;
    v_status := case when v_late > 0 then 'late' else 'present' end;
  end if;

  insert into public.attendance_records as ar (
    company_id, employee_id, work_date, shift_template_id,
    scheduled_start, scheduled_end, clock_in, clock_out,
    break_minutes, worked_minutes, overtime_minutes, late_minutes,
    early_minutes, status, source
  ) values (
    v_emp.company_id, p_employee, p_date, v_shift.id,
    v_sched_start, v_sched_end, v_in, v_out,
    v_break, v_worked, v_ot, v_late, v_early, v_status, 'derived'
  )
  on conflict (employee_id, work_date) do update set
    shift_template_id = excluded.shift_template_id,
    scheduled_start = excluded.scheduled_start,
    scheduled_end = excluded.scheduled_end,
    clock_in = excluded.clock_in,
    clock_out = excluded.clock_out,
    break_minutes = excluded.break_minutes,
    worked_minutes = excluded.worked_minutes,
    overtime_minutes = excluded.overtime_minutes,
    late_minutes = excluded.late_minutes,
    early_minutes = excluded.early_minutes,
    status = excluded.status,
    updated_at = now()
  where ar.correction_status <> 'corrected' and not ar.is_finalised
  returning id into v_id;

  return v_id;
end;
$$;

-- Self / supervisor clocking wrapper.
create or replace function public.record_clock_event(
  p_employee uuid,
  p_kind text,
  p_event_time timestamptz default now(),
  p_source text default 'self',
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_emp public.employees%rowtype;
  v_id uuid;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found or v_emp.record_status <> 'active' then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;

  if v_emp.profile_id = auth.uid() then
    if not app.has_permission('attendance.self') then
      raise exception 'Self check-in is not enabled for your account'
        using errcode = '42501';
    end if;
    if p_source <> 'self' or p_event_time > now() + interval '5 minutes'
       or p_event_time < now() - interval '15 minutes' then
      raise exception 'Self clocking must use the current time' using errcode = '22000';
    end if;
  elsif not (
    (app.is_manager_of(p_employee) and app.has_permission('attendance.record'))
    or app.has_permission_in_company('attendance.admin', v_emp.company_id)
  ) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  insert into public.raw_clock_events (
    company_id, employee_id, event_time, kind, source, note, recorded_by
  ) values (
    v_emp.company_id, p_employee, p_event_time, p_kind, p_source, p_note, auth.uid()
  )
  on conflict (employee_id, event_time, kind) do nothing
  returning id into v_id;

  perform app.derive_attendance(p_employee, p_event_time::date);
  return v_id;
end;
$$;

grant execute on function public.record_clock_event(uuid, text, timestamptz, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Correction application: transactional, raw events untouched
-- ---------------------------------------------------------------------------
create or replace function public.decide_attendance_correction(
  p_correction uuid, p_action text, p_note text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cor public.attendance_corrections%rowtype;
  v_rec public.attendance_records%rowtype;
  v_emp public.employees%rowtype;
begin
  select * into v_cor from public.attendance_corrections where id = p_correction for update;
  if not found or v_cor.status <> 'pending' then
    raise exception 'Correction not found or decided' using errcode = 'P0002';
  end if;
  select * into v_rec from public.attendance_records where id = v_cor.record_id for update;
  select * into v_emp from public.employees where id = v_rec.employee_id;

  if v_emp.profile_id = auth.uid() then
    raise exception 'You cannot approve your own correction' using errcode = '42501';
  end if;
  if not (
    (app.is_manager_of(v_rec.employee_id) and app.has_permission('attendance.correct'))
    or app.has_permission_in_company('attendance.admin', v_rec.company_id)
  ) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if p_action = 'reject' then
    update public.attendance_corrections
       set status = 'rejected', decided_by = auth.uid(), decided_at = now(),
           decision_note = p_note
     where id = p_correction;
    update public.attendance_records set correction_status = 'none'
     where id = v_cor.record_id;
    return 'rejected';
  end if;

  update public.attendance_records set
    clock_in  = coalesce((v_cor.requested->>'clock_in')::timestamptz, clock_in),
    clock_out = coalesce((v_cor.requested->>'clock_out')::timestamptz, clock_out),
    status    = coalesce(v_cor.requested->>'status', status),
    shift_template_id = coalesce((v_cor.requested->>'shift_template_id')::uuid, shift_template_id),
    note = coalesce(v_cor.requested->>'note', note),
    worked_minutes = case
      when (v_cor.requested ? 'clock_in') or (v_cor.requested ? 'clock_out')
      then greatest(0, (extract(epoch from (
             coalesce((v_cor.requested->>'clock_out')::timestamptz, clock_out)
             - coalesce((v_cor.requested->>'clock_in')::timestamptz, clock_in))) / 60)::int
             - break_minutes)
      else worked_minutes end,
    correction_status = 'corrected',
    updated_by = auth.uid()
  where id = v_cor.record_id;

  update public.attendance_corrections
     set status = 'approved', decided_by = auth.uid(), decided_at = now(),
         decision_note = p_note
   where id = p_correction;

  perform app.write_audit('attendance.corrected', 'attendance_records',
    v_cor.record_id, v_rec.company_id, v_cor.original, v_cor.requested, v_cor.reason);

  if v_emp.profile_id is not null then
    perform app.notify_user(v_emp.profile_id, 'attendance.correction.approved',
      'Attendance correction approved',
      to_char(v_rec.work_date, 'DD/MM/YYYY'), v_rec.company_id,
      'attendance_records', v_rec.id, '/attendance', 'normal',
      'att-cor:' || p_correction);
  end if;

  return 'approved';
end;
$$;

grant execute on function public.decide_attendance_correction(uuid, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Roster publication with conflict validation
-- ---------------------------------------------------------------------------
create or replace function public.publish_roster(p_roster uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_roster public.rosters%rowtype;
  v_leave_conflicts int;
  v_archived int;
begin
  select * into v_roster from public.rosters where id = p_roster for update;
  if not found then raise exception 'Roster not found' using errcode = 'P0002'; end if;
  if not app.has_permission_in_company('rosters.manage', v_roster.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if v_roster.status = 'archived' then
    raise exception 'Archived rosters cannot be published' using errcode = '22000';
  end if;

  select count(*) into v_archived
  from public.roster_assignments ra
  join public.employees e on e.id = ra.employee_id
  where ra.roster_id = p_roster and ra.status = 'assigned'
    and e.record_status <> 'active';
  if v_archived > 0 then
    raise exception '% assignment(s) reference inactive employees', v_archived
      using errcode = '22000';
  end if;

  select count(*) into v_leave_conflicts
  from public.roster_assignments ra
  join public.leave_request_days ld on ld.day = ra.work_date and ld.chargeable
  join public.leave_requests lr on lr.id = ld.request_id
    and lr.employee_id = ra.employee_id and lr.status = 'approved'
  where ra.roster_id = p_roster and ra.status = 'assigned'
    and ra.shift_template_id is not null;
  if v_leave_conflicts > 0 then
    raise exception '% assignment(s) fall on approved leave', v_leave_conflicts
      using errcode = '22000';
  end if;

  update public.rosters
     set status = 'published',
         version = version + case when status = 'published' then 1 else 0 end,
         published_by = auth.uid(), published_at = now()
   where id = p_roster;

  perform app.write_audit('roster.published', 'rosters', p_roster,
    v_roster.company_id, null,
    jsonb_build_object('period_start', v_roster.period_start,
                       'period_end', v_roster.period_end));

  -- Notify affected employees once per publication version
  perform app.notify_user(e.profile_id, 'roster.published',
      'Your roster has been published',
      v_roster.name || ' (' || to_char(v_roster.period_start, 'DD/MM') || '–'
        || to_char(v_roster.period_end, 'DD/MM') || ')',
      v_roster.company_id, 'rosters', p_roster, '/attendance/shifts', 'normal',
      'roster-pub:' || p_roster || ':' || (v_roster.version + 1) || ':' || e.id)
  from (select distinct ra.employee_id from public.roster_assignments ra
        where ra.roster_id = p_roster and ra.status = 'assigned') x
  join public.employees e on e.id = x.employee_id and e.profile_id is not null;

  return jsonb_build_object('published', true);
end;
$$;

grant execute on function public.publish_roster(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Overtime approval → payroll-ready record (+ optional TOIL conversion)
-- ---------------------------------------------------------------------------
create or replace function public.decide_overtime_request(
  p_request uuid, p_action text, p_convert_to_toil boolean default false,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_req public.overtime_requests%rowtype;
  v_emp public.employees%rowtype;
  v_type public.overtime_types%rowtype;
  v_rec uuid;
begin
  select * into v_req from public.overtime_requests where id = p_request for update;
  if not found or v_req.status <> 'pending' then
    raise exception 'Request not found or decided' using errcode = 'P0002';
  end if;
  select * into v_emp from public.employees where id = v_req.employee_id;
  select * into v_type from public.overtime_types where id = v_req.overtime_type_id;

  if v_emp.profile_id = auth.uid() then
    raise exception 'You cannot approve your own overtime' using errcode = '42501';
  end if;
  if not (
    (app.is_manager_of(v_req.employee_id) and app.has_permission('overtime.approve'))
    or app.has_permission_in_company('overtime.admin', v_req.company_id)
  ) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if p_action = 'reject' then
    update public.overtime_requests
       set status = 'rejected', decided_by = auth.uid(), decided_at = now(),
           decision_note = p_note
     where id = p_request;
    return 'rejected';
  end if;

  if p_convert_to_toil and not v_type.toil_convertible then
    raise exception 'This overtime type cannot convert to time off in lieu'
      using errcode = '22000';
  end if;

  update public.overtime_requests
     set status = 'approved', decided_by = auth.uid(), decided_at = now(),
         decision_note = p_note
   where id = p_request;

  insert into public.overtime_records (
    company_id, employee_id, overtime_type_id, work_date, minutes,
    source, request_id, status, approved_by, approved_at, idempotency_key
  ) values (
    v_req.company_id, v_req.employee_id, v_req.overtime_type_id,
    v_req.work_date, v_req.planned_minutes, 'request', v_req.id,
    case when p_convert_to_toil then 'converted_toil' else 'approved' end,
    auth.uid(), now(), 'ot:request:' || v_req.id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_rec;

  if p_convert_to_toil and v_rec is not null then
    insert into public.time_off_in_lieu_ledger (
      company_id, employee_id, txn_type, hours, source_type, source_id,
      expiry_date, idempotency_key, reason, created_by
    ) values (
      v_req.company_id, v_req.employee_id, 'credit',
      round(v_req.planned_minutes / 60.0 * v_type.toil_rate, 2),
      'overtime_record', v_rec,
      current_date + 90,
      'toil:ot:' || v_rec, 'Approved overtime converted to TOIL', auth.uid()
    )
    on conflict (idempotency_key) do nothing;
  end if;

  perform app.write_audit('overtime.approved', 'overtime_requests', p_request,
    v_req.company_id, null,
    jsonb_build_object('minutes', v_req.planned_minutes, 'toil', p_convert_to_toil));

  if v_emp.profile_id is not null then
    perform app.notify_user(v_emp.profile_id, 'overtime.' || p_action,
      case when p_convert_to_toil then 'Overtime approved as time off in lieu'
           else 'Overtime approved' end,
      v_req.planned_minutes || ' minutes on ' || to_char(v_req.work_date, 'DD/MM/YYYY'),
      v_req.company_id, 'overtime_requests', p_request, '/attendance/overtime',
      'normal', 'ot-decide:' || p_request);
  end if;

  return 'approved';
end;
$$;

grant execute on function public.decide_overtime_request(uuid, text, boolean, text)
  to authenticated;
