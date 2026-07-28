-- =============================================================================
-- Phase 6 / Migration 56: incidents, injuries, near misses, investigations,
-- corrective actions, PPE, inspections, return to work and statistics
-- (HSE-001)
-- =============================================================================
--
-- Two things shape this file.
--
-- Injury details are medical data about a named person, so they live in their
-- own table behind `employees.read_medical` rather than sitting on the incident
-- everyone in the safety team can read. A supervisor needs to know a machine
-- injured someone and what has been done about it; they do not need the
-- diagnosis.
--
-- A near miss is worth more than an incident, because it is a warning that
-- cost nothing. Reporting one must never be discouraged, so a near miss can be
-- reported without naming anyone at fault and carries no link to discipline.

create table public.hse_incidents (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  reference      text,
  incident_type  text not null default 'incident'
                 check (incident_type in
                   ('injury','illness','near_miss','property_damage',
                    'environmental','dangerous_occurrence','security','other')),
  severity       text not null default 'minor'
                 check (severity in
                   ('near_miss','minor','moderate','serious','major','fatal')),
  occurred_at    timestamptz not null,
  reported_at    timestamptz not null default now(),
  reported_by_employee_id uuid references public.employees (id),
  -- A near miss may be reported without naming anyone at all.
  is_anonymous_report boolean not null default false,
  branch_id      uuid references public.branches (id),
  department_id  uuid references public.departments (id),
  location_detail text not null,
  description    text not null,
  immediate_action text,
  -- People involved are recorded in hse_incident_people; this is the headline.
  people_involved_count integer not null default 0,
  work_stopped   boolean not null default false,
  equipment_involved text,
  status         text not null default 'reported'
                 check (status in
                   ('reported','under_investigation','actions_open',
                    'closed','reopened')),
  -- Reportable to a regulator? A judgement recorded with its basis.
  is_reportable  boolean not null default false,
  reportable_basis text,
  reported_to_authority_on date,
  authority_reference text,
  closed_at      timestamptz,
  closed_by      uuid references auth.users (id),
  created_by     uuid references auth.users (id),
  updated_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_hse_incidents_company
  on public.hse_incidents (company_id, occurred_at desc);
create index idx_hse_incidents_status on public.hse_incidents (company_id, status);

create trigger trg_hse_incidents_updated
  before update on public.hse_incidents
  for each row execute function app.set_updated_at();

-- An anonymous report carries no reporter, the same rule as whistleblowing.
create or replace function app.guard_incident_anonymity()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.is_anonymous_report and new.reported_by_employee_id is not null then
    raise exception 'An anonymously reported incident cannot record who reported it.'
      using errcode = '22000';
  end if;
  return new;
end;
$$;

create trigger trg_hse_incidents_anonymity
  before insert or update on public.hse_incidents
  for each row execute function app.guard_incident_anonymity();

-- ---------------------------------------------------------------------------
-- People involved — the fact of involvement, not their medical details
-- ---------------------------------------------------------------------------
create table public.hse_incident_people (
  id            uuid primary key default gen_random_uuid(),
  incident_id   uuid not null references public.hse_incidents (id) on delete cascade,
  employee_id   uuid references public.employees (id),
  person_name   text,
  involvement   text not null default 'involved'
                check (involvement in
                  ('injured','involved','witness','first_aider','reporter','other')),
  is_employee   boolean not null default true,
  contractor_company text,
  created_at    timestamptz not null default now(),
  check (employee_id is not null or person_name is not null)
);

create index idx_hse_incident_people_incident
  on public.hse_incident_people (incident_id);
create index idx_hse_incident_people_employee
  on public.hse_incident_people (employee_id);

-- ---------------------------------------------------------------------------
-- Injuries — medical data, restricted separately
-- ---------------------------------------------------------------------------
create table public.hse_injuries (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  incident_id    uuid not null references public.hse_incidents (id) on delete cascade,
  employee_id    uuid references public.employees (id),
  person_name    text,
  injury_type    text not null
                 check (injury_type in
                   ('cut','bruise','burn','fracture','sprain','crush','eye',
                    'inhalation','poisoning','electric_shock','psychological','other')),
  body_part      text,
  description    text,
  treatment      text not null default 'first_aid'
                 check (treatment in
                   ('none','first_aid','clinic','hospital','admitted','fatality')),
  treated_by     text,
  hospital_name  text,
  days_lost      integer not null default 0 check (days_lost >= 0),
  restricted_duties boolean not null default false,
  expected_return_date date,
  actual_return_date date,
  medical_certificate_document_id uuid references public.documents (id),
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index idx_hse_injuries_incident on public.hse_injuries (incident_id);
create index idx_hse_injuries_employee on public.hse_injuries (employee_id);

create trigger trg_hse_injuries_updated
  before update on public.hse_injuries
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Investigation and root cause
-- ---------------------------------------------------------------------------
create table public.hse_investigations (
  id            uuid primary key default gen_random_uuid(),
  incident_id   uuid not null references public.hse_incidents (id) on delete cascade,
  investigator_employee_id uuid references public.employees (id),
  started_on    date not null default current_date,
  completed_on  date,
  method        text,
  immediate_cause text,
  root_cause    text,
  contributing_factors text,
  -- Blaming a person is usually the wrong root cause and stops the analysis
  -- early; the field exists to record system causes.
  system_failures text,
  findings      text,
  report_document_id uuid references public.documents (id),
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_hse_investigations_incident
  on public.hse_investigations (incident_id);

create trigger trg_hse_investigations_updated
  before update on public.hse_investigations
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Corrective actions — the part that actually prevents recurrence
-- ---------------------------------------------------------------------------
create table public.hse_actions (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  incident_id   uuid references public.hse_incidents (id) on delete cascade,
  inspection_id uuid,
  action        text not null,
  action_type   text not null default 'corrective'
                check (action_type in ('immediate','corrective','preventive','improvement')),
  -- The hierarchy of control, so "tell people to be careful" is visibly the
  -- weakest option rather than the default one.
  control_level text check (control_level in
                  ('elimination','substitution','engineering','administrative','ppe')),
  owner_employee_id uuid references public.employees (id),
  due_date      date,
  priority      text not null default 'medium'
                check (priority in ('low','medium','high','critical')),
  status        text not null default 'open'
                check (status in ('open','in_progress','completed','overdue','cancelled')),
  completed_on  date,
  completed_by  uuid references auth.users (id),
  completion_note text,
  verified_by_employee_id uuid references public.employees (id),
  verified_on   date,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_hse_actions_incident on public.hse_actions (incident_id);
create index idx_hse_actions_owner on public.hse_actions (owner_employee_id, status);
create index idx_hse_actions_due on public.hse_actions (due_date) where status <> 'completed';

create trigger trg_hse_actions_updated
  before update on public.hse_actions
  for each row execute function app.set_updated_at();

-- An incident cannot be closed while its corrective actions are outstanding.
create or replace function app.guard_incident_closure()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_open int;
begin
  if new.status <> 'closed' or old.status = 'closed' then
    return new;
  end if;

  select count(*) into v_open
  from public.hse_actions
  where incident_id = new.id and status in ('open','in_progress','overdue');

  if v_open > 0 then
    raise exception
      '% corrective action(s) are still outstanding. Closing the incident now would lose them.',
      v_open using errcode = '22000';
  end if;

  new.closed_at := coalesce(new.closed_at, now());
  new.closed_by := coalesce(new.closed_by, auth.uid());
  return new;
end;
$$;

create trigger trg_hse_incidents_closure
  before update on public.hse_incidents
  for each row execute function app.guard_incident_closure();

-- ---------------------------------------------------------------------------
-- PPE
-- ---------------------------------------------------------------------------
create table public.ppe_types (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  code          text not null,
  name          text not null,
  description   text,
  replacement_months integer,
  requires_fit_test boolean not null default false,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index uq_ppe_types_scope_code
  on public.ppe_types
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_ppe_types_updated
  before update on public.ppe_types
  for each row execute function app.set_updated_at();

create table public.ppe_issues (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  ppe_type_id   uuid not null references public.ppe_types (id),
  issued_on     date not null default current_date,
  quantity      integer not null default 1 check (quantity > 0),
  size          text,
  serial_number text,
  replacement_due date,
  fit_tested_on date,
  employee_acknowledged_at timestamptz,
  returned_on   date,
  condition_on_return text,
  status        text not null default 'issued'
                check (status in ('issued','replaced','returned','lost','damaged')),
  note          text,
  issued_by     uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_ppe_issues_employee on public.ppe_issues (employee_id, status);
create index idx_ppe_issues_due on public.ppe_issues (replacement_due)
  where replacement_due is not null;

create trigger trg_ppe_issues_updated
  before update on public.ppe_issues
  for each row execute function app.set_updated_at();

-- Default the replacement date from the PPE type when none is given.
create or replace function app.default_ppe_replacement()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_months int;
begin
  if new.replacement_due is null then
    select replacement_months into v_months
    from public.ppe_types where id = new.ppe_type_id;
    if v_months is not null then
      new.replacement_due := new.issued_on + (v_months || ' months')::interval;
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_ppe_issues_replacement
  before insert on public.ppe_issues
  for each row execute function app.default_ppe_replacement();

-- ---------------------------------------------------------------------------
-- Inspections
-- ---------------------------------------------------------------------------
create table public.hse_inspections (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  reference     text,
  inspection_type text not null default 'workplace'
                check (inspection_type in
                  ('workplace','equipment','fire','electrical','housekeeping',
                   'audit','external','drill','other')),
  branch_id     uuid references public.branches (id),
  department_id uuid references public.departments (id),
  area          text,
  scheduled_for date,
  carried_out_on date,
  inspector_employee_id uuid references public.employees (id),
  external_inspector text,
  score         numeric(6,2),
  max_score     numeric(6,2),
  summary       text,
  status        text not null default 'scheduled'
                check (status in ('scheduled','completed','overdue','cancelled')),
  document_id   uuid references public.documents (id),
  next_due_on   date,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_hse_inspections_company
  on public.hse_inspections (company_id, scheduled_for);

create trigger trg_hse_inspections_updated
  before update on public.hse_inspections
  for each row execute function app.set_updated_at();

create table public.hse_inspection_findings (
  id            uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.hse_inspections (id) on delete cascade,
  finding       text not null,
  risk_rating   text not null default 'low'
                check (risk_rating in ('low','medium','high','critical')),
  location      text,
  photo_document_id uuid references public.documents (id),
  action_id     uuid references public.hse_actions (id),
  created_at    timestamptz not null default now()
);

create index idx_hse_inspection_findings_inspection
  on public.hse_inspection_findings (inspection_id);

alter table public.hse_actions
  add constraint fk_hse_actions_inspection
  foreign key (inspection_id) references public.hse_inspections (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Return to work after an injury or illness
-- ---------------------------------------------------------------------------
create table public.return_to_work (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  injury_id     uuid references public.hse_injuries (id),
  absence_start date not null,
  absence_end   date,
  interview_held_on date,
  interviewer_employee_id uuid references public.employees (id),
  fit_for_full_duties boolean,
  restrictions  text,
  adjustments_agreed text,
  review_date   date,
  medical_clearance_document_id uuid references public.documents (id),
  notes         text,
  status        text not null default 'planned'
                check (status in ('planned','phased','full_duties','ongoing_adjustments','closed')),
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (absence_end is null or absence_end >= absence_start)
);

create index idx_return_to_work_employee
  on public.return_to_work (employee_id, status);

create trigger trg_return_to_work_updated
  before update on public.return_to_work
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Safety statistics — computed, and honest about small numbers
-- ---------------------------------------------------------------------------
create or replace function public.hse_statistics(
  p_company uuid,
  p_from    date,
  p_to      date
)
returns table (
  measure     text,
  value       numeric,
  note        text
)
language sql
stable
security invoker
as $$
  with incidents as (
    select * from public.hse_incidents
    where company_id = p_company
      and occurred_at::date between p_from and p_to
  ),
  injuries as (
    select i.* from public.hse_injuries i
    join incidents inc on inc.id = i.incident_id
  ),
  hours as (
    -- Exposure hours from recorded attendance, so the rates below rest on
    -- measured time rather than an assumed headcount.
    select coalesce(sum(a.worked_minutes), 0) / 60.0 as worked_hours
    from public.attendance_records a
    join public.employees e on e.id = a.employee_id
    where e.company_id = p_company
      and a.work_date between p_from and p_to
  )
  select 'Incidents reported'::text, count(*)::numeric, null::text from incidents
  union all
  select 'Near misses', count(*)::numeric,
         'A high near-miss count relative to incidents is usually a sign of good reporting'
    from incidents where incident_type = 'near_miss'
  union all
  select 'Injuries', count(*)::numeric, null from injuries
  union all
  select 'Lost-time injuries', count(*)::numeric,
         'Injuries resulting in at least one day lost'
    from injuries where days_lost > 0
  union all
  select 'Days lost', coalesce(sum(days_lost), 0)::numeric, null from injuries
  union all
  select 'Hours worked', round((select worked_hours from hours), 0), null
  union all
  select 'Lost-time injury frequency rate',
         case when (select worked_hours from hours) > 0
              then round((select count(*) from injuries where days_lost > 0)
                         * 1000000.0 / (select worked_hours from hours), 2)
              else null end,
         'Per million hours worked. Treat as indicative only when hours or injuries are few'
  union all
  select 'Open corrective actions',
         (select count(*) from public.hse_actions
          where company_id = p_company and status in ('open','in_progress','overdue'))::numeric,
         null
  union all
  select 'Overdue corrective actions',
         (select count(*) from public.hse_actions
          where company_id = p_company and status <> 'completed'
            and due_date is not null and due_date < current_date)::numeric,
         null;
$$;

comment on function public.hse_statistics(uuid, date, date) is
  'HSE-001: incident, injury and action statistics for a period, with frequency rates based on recorded hours worked.';

-- ---------------------------------------------------------------------------
-- Overdue corrective actions and PPE replacement, for the scheduled job
-- ---------------------------------------------------------------------------
create or replace function public.run_hse_reminders()
returns jsonb
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_overdue int := 0;
  v_notified int := 0;
  r record;
begin
  update public.hse_actions
     set status = 'overdue'
   where status in ('open','in_progress')
     and due_date is not null
     and due_date < current_date;
  get diagnostics v_overdue = row_count;

  for r in
    select a.id, a.action, a.due_date, a.company_id, e.profile_id
    from public.hse_actions a
    join public.employees e on e.id = a.owner_employee_id
    where a.status = 'overdue' and e.profile_id is not null
  loop
    perform app.notify_user(
      r.profile_id, 'safety.action.overdue',
      'Safety action overdue',
      r.action || ' was due on ' || to_char(r.due_date, 'DD Mon YYYY') || '.',
      r.company_id, 'hse_action', r.id, '/safety', 'high',
      'safety.action.overdue:' || r.id::text || ':' || r.due_date::text);
    v_notified := v_notified + 1;
  end loop;

  for r in
    select p.id, p.company_id, p.replacement_due, t.name as ppe_name, e.profile_id
    from public.ppe_issues p
    join public.ppe_types t on t.id = p.ppe_type_id
    join public.employees e on e.id = p.employee_id
    where p.status = 'issued'
      and p.replacement_due is not null
      and p.replacement_due <= current_date + 30
      and e.profile_id is not null
  loop
    perform app.notify_user(
      r.profile_id, 'safety.ppe.replacement_due',
      r.ppe_name || ' is due for replacement',
      'Replacement is due on ' || to_char(r.replacement_due, 'DD Mon YYYY') || '.',
      r.company_id, 'ppe_issue', r.id, '/my/safety', 'normal',
      'safety.ppe.due:' || r.id::text || ':' || r.replacement_due::text);
    v_notified := v_notified + 1;
  end loop;

  return jsonb_build_object('marked_overdue', v_overdue, 'notified', v_notified);
end;
$$;

comment on function public.run_hse_reminders() is
  'Marks overdue corrective actions, chases their owners, and reminds employees of PPE replacement.';

revoke all on function public.run_hse_reminders() from public, anon, authenticated;
