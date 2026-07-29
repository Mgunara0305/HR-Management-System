-- =============================================================================
-- Phase 8 / Migration 73: governed metric catalogue, report catalogue, saved
-- views, scheduling and export audit (REP-001, REP-002)
-- =============================================================================
--
-- A number on a dashboard is only useful if you can say what it means. "23
-- absences" is meaningless without knowing whether that counts days or
-- occurrences, whether it includes authorised absence, and over what period.
--
-- So a metric is a catalogue entry carrying its definition, its method, the
-- data category it draws on and the permission required to see it. Reports
-- and the AI assistant both resolve metrics through this catalogue, which
-- means a figure cannot appear anywhere in the system without a stated
-- definition attached to it.

-- ---------------------------------------------------------------------------
-- Data categories — what kind of information a metric or tool touches
-- ---------------------------------------------------------------------------
create table public.data_categories (
  code          text primary key,
  name          text not null,
  description   text not null,
  sensitivity   text not null default 'internal'
                check (sensitivity in ('public','internal','confidential','restricted')),
  -- Categories that must never reach a general-purpose assistant, whatever
  -- permissions the asker holds. Aggregates leak in small groups, and a
  -- conversational interface invites follow-up questions that narrow them.
  ai_accessible boolean not null default false,
  required_permission text,
  created_at    timestamptz not null default now()
);

comment on table public.data_categories is
  'The kinds of data a metric, report or AI tool may touch, with the permission required and whether the assistant may reach it at all.';

insert into public.data_categories
  (code, name, description, sensitivity, ai_accessible, required_permission) values
  ('headcount',   'Headcount and structure',
   'Employee counts, joiners, leavers, departments and grades.',
   'internal', true, 'employees.read'),
  ('leave',       'Leave and absence',
   'Leave balances, requests, absence rates.',
   'internal', true, 'leave.read'),
  ('attendance',  'Attendance and time',
   'Hours worked, lateness, overtime.',
   'internal', true, 'attendance.read'),
  ('recruitment', 'Recruitment',
   'Vacancies, applications, time to hire. Never individual candidates.',
   'confidential', true, 'recruitment.read'),
  ('training',    'Training and skills',
   'Course completion, skill gaps, certificate expiry.',
   'internal', true, 'training.read'),
  ('safety',      'Health and safety',
   'Incidents, near misses, corrective actions. Never injury detail.',
   'internal', true, 'safety.read'),
  ('assets',      'Assets',
   'Asset register, assignments, outstanding returns.',
   'internal', true, 'assets.read'),
  ('performance', 'Performance',
   'Review completion and cycle progress. Never an individual rating.',
   'confidential', true, 'performance.read'),
  ('payroll',     'Payroll and pay',
   'Pay, deductions, payroll totals.',
   'restricted', false, 'payroll.read'),
  ('medical',     'Medical and injury detail',
   'Diagnoses, injuries, fitness for work.',
   'restricted', false, 'employees.read_medical'),
  ('discipline',  'Disciplinary cases',
   'Allegations, hearings, sanctions.',
   'restricted', false, 'discipline.read'),
  ('grievance',   'Grievances',
   'Grievances and their handling.',
   'restricted', false, 'grievances.read'),
  ('whistleblowing', 'Whistleblowing',
   'Reports raised in confidence or anonymously.',
   'restricted', false, 'whistleblowing.handle'),
  ('engagement',  'Engagement',
   'Survey results, already suppressed for small groups.',
   'confidential', true, 'engagement.results')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Metrics
-- ---------------------------------------------------------------------------
create table public.metric_definitions (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  name          text not null,
  -- What the number actually counts, in words a person can check.
  definition    text not null,
  -- How it is computed, including what is excluded.
  method        text not null,
  unit          text not null default 'count'
                check (unit in ('count','days','hours','percent','currency','ratio','score')),
  data_category text not null references public.data_categories (code),
  -- The function that produces it. Always SECURITY INVOKER, so the caller's
  -- row level security decides what it can see.
  source_function text,
  -- Below this many underlying records the metric is withheld, for the same
  -- reason survey results are: a small group identifies people.
  minimum_population integer,
  higher_is_better boolean,
  caveat        text,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_metric_definitions_category
  on public.metric_definitions (data_category);

create trigger trg_metric_definitions_updated
  before update on public.metric_definitions
  for each row execute function app.set_updated_at();

comment on column public.metric_definitions.definition is
  'What the number counts, in words. Shown wherever the metric appears — a figure without its definition is not reportable.';

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
create table public.report_definitions (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  name          text not null,
  description   text not null,
  category      text not null default 'general'
                check (category in
                  ('people','time','payroll','talent','relations','safety',
                   'operations','compliance','general')),
  data_category text not null references public.data_categories (code),
  required_permission text not null,
  -- Reports run through a named function rather than stored SQL, so nobody
  -- can edit a report definition into an arbitrary query.
  source_function text not null,
  default_parameters jsonb,
  available_columns jsonb,
  supports_csv  boolean not null default true,
  supports_excel boolean not null default false,
  supports_pdf  boolean not null default false,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger trg_report_definitions_updated
  before update on public.report_definitions
  for each row execute function app.set_updated_at();

comment on column public.report_definitions.source_function is
  'The database function that produces the report. Definitions name a function rather than carrying SQL, so a report cannot be edited into an arbitrary query.';

create table public.saved_report_views (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  report_id     uuid not null references public.report_definitions (id) on delete cascade,
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  name          text not null,
  parameters    jsonb not null default '{}'::jsonb,
  columns       jsonb,
  sort_order    text,
  is_shared     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (owner_user_id, report_id, name)
);

create index idx_saved_report_views_report
  on public.saved_report_views (report_id, owner_user_id);

create trigger trg_saved_report_views_updated
  before update on public.saved_report_views
  for each row execute function app.set_updated_at();

create table public.report_schedules (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  report_id     uuid not null references public.report_definitions (id) on delete cascade,
  saved_view_id uuid references public.saved_report_views (id),
  name          text not null,
  frequency     text not null
                check (frequency in ('daily','weekly','monthly','quarterly')),
  day_of_week   integer check (day_of_week between 0 and 6),
  day_of_month  integer check (day_of_month between 1 and 31),
  send_at       time not null default '07:00',
  format        text not null default 'csv' check (format in ('csv','excel','pdf')),
  -- Recipients are employees, not free-text addresses: a scheduled report
  -- carrying HR data must go to someone whose permissions can be checked.
  created_by    uuid references auth.users (id),
  is_active     boolean not null default true,
  last_run_at   timestamptz,
  next_run_on   date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger trg_report_schedules_updated
  before update on public.report_schedules
  for each row execute function app.set_updated_at();

create table public.report_schedule_recipients (
  id            uuid primary key default gen_random_uuid(),
  schedule_id   uuid not null references public.report_schedules (id) on delete cascade,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  unique (schedule_id, employee_id)
);

comment on table public.report_schedule_recipients is
  'Recipients are employees rather than free-text addresses, so a scheduled report carrying HR data always goes to somebody whose permissions can be verified before it is sent.';

-- ---------------------------------------------------------------------------
-- Export audit — REP-002 requires every export to be recorded
-- ---------------------------------------------------------------------------
create table public.report_exports (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  report_id     uuid references public.report_definitions (id),
  report_code   text not null,
  exported_by   uuid references auth.users (id),
  exported_at   timestamptz not null default now(),
  format        text not null,
  parameters    jsonb,
  row_count     integer not null default 0,
  -- Which categories of data left the system, so an export of pay data is
  -- distinguishable from an export of headcount.
  data_category text references public.data_categories (code),
  delivery      text not null default 'download'
                check (delivery in ('download','scheduled','api')),
  schedule_id   uuid references public.report_schedules (id),
  ip_address    text,
  created_at    timestamptz not null default now()
);

create index idx_report_exports_user
  on public.report_exports (exported_by, exported_at desc);
create index idx_report_exports_company
  on public.report_exports (company_id, exported_at desc);

create trigger trg_report_exports_immutable
  before update or delete on public.report_exports
  for each row execute function app.forbid_change();

comment on table public.report_exports is
  'Append-only record of every export: who, what, how many rows, and which category of data left the system.';

-- ---------------------------------------------------------------------------
-- Recording an export
-- ---------------------------------------------------------------------------
create or replace function public.record_report_export(
  p_report_code text,
  p_company     uuid,
  p_format      text,
  p_row_count   integer,
  p_parameters  jsonb default null,
  p_delivery    text default 'download'
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_report public.report_definitions;
  v_id uuid := gen_random_uuid();
begin
  select * into v_report from public.report_definitions where code = p_report_code;

  -- An export cannot be recorded for a report the caller could not run. The
  -- audit trail should never contain an export that never happened.
  if v_report.id is not null
     and not app.has_permission_in_company(v_report.required_permission, p_company) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  insert into public.report_exports (
    id, company_id, report_id, report_code, exported_by, format,
    parameters, row_count, data_category, delivery
  ) values (
    v_id, p_company, v_report.id, p_report_code, auth.uid(), p_format,
    p_parameters, p_row_count, v_report.data_category, p_delivery
  );

  perform app.write_audit(
    'export', 'report', v_id, p_company, null,
    jsonb_build_object('report', p_report_code, 'format', p_format,
                       'rows', p_row_count,
                       'data_category', v_report.data_category),
    'Report exported');

  return v_id;
end;
$$;

comment on function public.record_report_export(text, uuid, text, integer, jsonb, text) is
  'REP-002: records an export with its row count and data category, refusing to record one the caller could not have run.';

-- ---------------------------------------------------------------------------
-- Metric resolution — a figure never travels without its definition
-- ---------------------------------------------------------------------------
create or replace function public.describe_metric(p_code text)
returns table (
  code          text,
  name          text,
  definition    text,
  method        text,
  unit          text,
  data_category text,
  sensitivity   text,
  minimum_population integer,
  caveat        text,
  caller_may_see boolean
)
language sql
stable
security invoker
as $$
  select
    m.code, m.name, m.definition, m.method, m.unit,
    m.data_category, c.sensitivity, m.minimum_population, m.caveat,
    c.required_permission is null
      or app.has_permission(c.required_permission)
  from public.metric_definitions m
  join public.data_categories c on c.code = m.data_category
  where m.code = p_code and not m.is_archived;
$$;

comment on function public.describe_metric(text) is
  'REP-001: returns a metric''s definition, method and caveat alongside whether the caller may see it. Every surface that shows a figure shows this too.';
