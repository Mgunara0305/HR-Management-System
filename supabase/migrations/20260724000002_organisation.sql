-- =============================================================================
-- Phase 1 / Migration 2: multi-company organisation structure
-- =============================================================================
-- Every structural table carries audit columns and soft archival. Hard deletes
-- are not exposed to normal roles; archival preserves history.

-- ---------------------------------------------------------------------------
-- Group / holding organisation
-- ---------------------------------------------------------------------------
create table public.organisations (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  legal_name   text,
  registration_number text,
  tax_number   text,
  country_code text not null default 'ZW',
  timezone     text not null default 'Africa/Harare',
  base_currency_code text not null default 'USD',
  logo_path    text,
  is_archived  boolean not null default false,
  created_by   uuid references auth.users (id),
  updated_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger trg_organisations_updated
  before update on public.organisations
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Companies (subsidiaries)
-- ---------------------------------------------------------------------------
create table public.companies (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id),
  code            text not null,
  name            text not null,
  legal_name      text,
  registration_number text,
  tax_number      text,
  nssa_number     text,
  default_currency_code text not null default 'USD',
  timezone        text not null default 'Africa/Harare',
  address         text,
  phone           text,
  email           citext,
  logo_path       text,
  payslip_footer  text,
  is_archived     boolean not null default false,
  created_by      uuid references auth.users (id),
  updated_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organisation_id, code)
);

create index idx_companies_organisation on public.companies (organisation_id);

create trigger trg_companies_updated
  before update on public.companies
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Physical locations (offices, worksites)
-- ---------------------------------------------------------------------------
create table public.locations (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  code       text not null,
  name       text not null,
  kind       text not null default 'office'
             check (kind in ('office','worksite','warehouse','retail','remote','other')),
  address    text,
  city       text,
  country_code text not null default 'ZW',
  gps_latitude  numeric(9,6),
  gps_longitude numeric(9,6),
  is_archived boolean not null default false,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code)
);

create index idx_locations_company on public.locations (company_id);

create trigger trg_locations_updated
  before update on public.locations
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Branches
-- ---------------------------------------------------------------------------
create table public.branches (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  location_id uuid references public.locations (id),
  code        text not null,
  name        text not null,
  phone       text,
  email       citext,
  is_archived boolean not null default false,
  created_by  uuid references auth.users (id),
  updated_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code)
);

create index idx_branches_company on public.branches (company_id);

create trigger trg_branches_updated
  before update on public.branches
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Divisions
-- ---------------------------------------------------------------------------
create table public.divisions (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  code        text not null,
  name        text not null,
  is_archived boolean not null default false,
  created_by  uuid references auth.users (id),
  updated_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code)
);

create index idx_divisions_company on public.divisions (company_id);

create trigger trg_divisions_updated
  before update on public.divisions
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------------------
create table public.departments (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  branch_id   uuid references public.branches (id),
  division_id uuid references public.divisions (id),
  parent_department_id uuid references public.departments (id),
  code        text not null,
  name        text not null,
  is_archived boolean not null default false,
  created_by  uuid references auth.users (id),
  updated_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code),
  check (parent_department_id is distinct from id)
);

create index idx_departments_company on public.departments (company_id);
create index idx_departments_branch on public.departments (branch_id);

create trigger trg_departments_updated
  before update on public.departments
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Teams
-- ---------------------------------------------------------------------------
create table public.teams (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  department_id uuid not null references public.departments (id),
  code          text not null,
  name          text not null,
  is_archived   boolean not null default false,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, code)
);

create index idx_teams_department on public.teams (department_id);

create trigger trg_teams_updated
  before update on public.teams
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Cost centres
-- ---------------------------------------------------------------------------
create table public.cost_centres (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  code        text not null,
  name        text not null,
  is_archived boolean not null default false,
  created_by  uuid references auth.users (id),
  updated_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code)
);

create index idx_cost_centres_company on public.cost_centres (company_id);

create trigger trg_cost_centres_updated
  before update on public.cost_centres
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Job families and grades
-- ---------------------------------------------------------------------------
create table public.job_families (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  code        text not null,
  name        text not null,
  description text,
  is_archived boolean not null default false,
  created_by  uuid references auth.users (id),
  updated_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code)
);

create trigger trg_job_families_updated
  before update on public.job_families
  for each row execute function app.set_updated_at();

create table public.job_grades (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  code         text not null,
  name         text not null,
  level_rank   integer not null default 0,
  min_salary   numeric(14,2),
  max_salary   numeric(14,2),
  currency_code text not null default 'USD',
  notice_period_days integer,
  annual_leave_days_override numeric(5,2),
  is_archived  boolean not null default false,
  created_by   uuid references auth.users (id),
  updated_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (company_id, code),
  check (min_salary is null or max_salary is null or min_salary <= max_salary)
);

create index idx_job_grades_company on public.job_grades (company_id);

create trigger trg_job_grades_updated
  before update on public.job_grades
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Positions and approved headcount
-- ---------------------------------------------------------------------------
create table public.positions (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  department_id uuid references public.departments (id),
  job_family_id uuid references public.job_families (id),
  job_grade_id  uuid references public.job_grades (id),
  reports_to_position_id uuid references public.positions (id),
  code          text not null,
  title         text not null,
  description   text,
  is_archived   boolean not null default false,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, code),
  check (reports_to_position_id is distinct from id)
);

create index idx_positions_company on public.positions (company_id);
create index idx_positions_department on public.positions (department_id);

create trigger trg_positions_updated
  before update on public.positions
  for each row execute function app.set_updated_at();

create table public.position_headcount (
  id             uuid primary key default gen_random_uuid(),
  position_id    uuid not null references public.positions (id),
  effective_from date not null,
  effective_to   date,
  approved_count integer not null default 1 check (approved_count >= 0),
  planned_count  integer not null default 0 check (planned_count >= 0),
  approved_by    uuid references auth.users (id),
  note           text,
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from),
  unique (position_id, effective_from)
);

create index idx_position_headcount_position
  on public.position_headcount (position_id, effective_from desc);

-- ---------------------------------------------------------------------------
-- Reporting lines (organisation-level; employee assignment links in Phase 2)
-- ---------------------------------------------------------------------------
create table public.reporting_lines (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id),
  position_id          uuid not null references public.positions (id),
  reports_to_position_id uuid not null references public.positions (id),
  line_type            text not null default 'solid'
                       check (line_type in ('solid','dotted')),
  effective_from       date not null default current_date,
  effective_to         date,
  created_by           uuid references auth.users (id),
  created_at           timestamptz not null default now(),
  check (position_id <> reports_to_position_id),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_reporting_lines_position on public.reporting_lines (position_id);

-- ---------------------------------------------------------------------------
-- Working calendars and public holidays (configurable, never hardcoded)
-- ---------------------------------------------------------------------------
create table public.working_calendars (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  code        text not null,
  name        text not null,
  is_default  boolean not null default false,
  is_archived boolean not null default false,
  created_by  uuid references auth.users (id),
  updated_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code)
);

create trigger trg_working_calendars_updated
  before update on public.working_calendars
  for each row execute function app.set_updated_at();

-- One row per weekday per calendar; supports half days via day_fraction.
create table public.calendar_working_days (
  id           uuid primary key default gen_random_uuid(),
  calendar_id  uuid not null references public.working_calendars (id) on delete cascade,
  weekday      smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  is_working   boolean not null default true,
  day_fraction numeric(3,2) not null default 1.00
               check (day_fraction >= 0 and day_fraction <= 1),
  unique (calendar_id, weekday)
);

create table public.public_holidays (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid references public.companies (id), -- null = organisation-wide default set
  organisation_id uuid references public.organisations (id),
  branch_id    uuid references public.branches (id),
  holiday_date date not null,
  name         text not null,
  is_paid      boolean not null default true,
  is_recurring_annual boolean not null default false,
  source       text not null default 'manual',
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  check (company_id is not null or organisation_id is not null)
);

create unique index uq_public_holidays_scope
  on public.public_holidays (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid),
                             coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid),
                             holiday_date, name);

create index idx_public_holidays_date on public.public_holidays (holiday_date);
