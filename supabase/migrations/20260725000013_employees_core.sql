-- =============================================================================
-- Phase 2 / Migration 13: employee master records
-- =============================================================================
-- The employees row is the CURRENT snapshot plus identity. Organisational
-- placement, contracts, and every movement live in effective-dated child
-- tables; nothing historical is ever overwritten.

create extension if not exists pg_trgm;

create table public.employees (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id),
  employee_number  text,                       -- allocated on finalisation
  profile_id       uuid unique references public.profiles (id),
  record_status    text not null default 'draft'
                   check (record_status in ('draft','active','archived')),

  -- Identity
  title            text,
  first_name       text not null default '',
  middle_names     text,
  surname          text not null default '',
  preferred_name   text,
  previous_surname text,
  gender           text not null default 'unspecified'
                   check (gender in ('male','female','other','unspecified')),
  date_of_birth    date,
  nationality      text,
  marital_status   text not null default 'unspecified'
                   check (marital_status in
                     ('single','married','divorced','widowed','other','unspecified')),
  photo_path       text,

  -- Contact
  personal_email   citext,
  work_email       citext,
  phone            text,
  alt_phone        text,

  -- Current employment snapshot (history in child tables)
  employee_category  text,
  employment_type    text not null default 'permanent'
                     check (employment_type in
                       ('permanent','fixed_term','contract','temporary','intern','consultant')),
  employment_status  text not null default 'active'
                     check (employment_status in
                       ('active','probation','suspended','on_leave','notice',
                        'terminated','retired','deceased')),
  original_hire_date date,
  current_start_date date,
  notice_period_days integer,
  expected_retirement_date date,
  remote_work_eligible boolean not null default false,
  standard_weekly_hours numeric(5,2),
  working_calendar_id uuid references public.working_calendars (id),

  -- Forward references for later phases (codes now, FKs when those phases land)
  payroll_group_code text,
  leave_group_code   text,
  shift_group_code   text,

  archived_at      timestamptz,
  archived_by      uuid references auth.users (id),
  archive_reason   text,
  created_by       uuid references auth.users (id),
  updated_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  unique (company_id, employee_number),
  check (record_status <> 'active' or employee_number is not null)
);

create index idx_employees_company on public.employees (company_id, record_status);
create index idx_employees_name_trgm on public.employees
  using gin ((coalesce(first_name,'') || ' ' || coalesce(surname,'')) gin_trgm_ops);
create index idx_employees_work_email on public.employees (work_email);
create index idx_employees_personal_email on public.employees (personal_email);

create trigger trg_employees_updated
  before update on public.employees
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Restricted identity documents (separate table so RLS can gate hard)
-- ---------------------------------------------------------------------------
create table public.employee_identity_details (
  employee_id            uuid primary key references public.employees (id) on delete cascade,
  national_id            citext,
  passport_number        text,
  passport_expiry        date,
  driving_licence_number text,
  driving_licence_classes text,
  driving_licence_expiry date,
  updated_by             uuid references auth.users (id),
  updated_at             timestamptz not null default now()
);

create index idx_identity_national_id on public.employee_identity_details (national_id);

create trigger trg_employee_identity_updated
  before update on public.employee_identity_details
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Addresses, emergency contacts, dependants, beneficiaries
-- ---------------------------------------------------------------------------
create table public.employee_addresses (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees (id) on delete cascade,
  kind         text not null check (kind in ('residential','postal')),
  line1        text not null,
  line2        text,
  city         text,
  province     text,
  country_code text not null default 'ZW',
  is_current   boolean not null default true,
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index idx_addresses_employee on public.employee_addresses (employee_id);
create unique index uq_addresses_current
  on public.employee_addresses (employee_id, kind) where is_current;

create trigger trg_employee_addresses_updated
  before update on public.employee_addresses
  for each row execute function app.set_updated_at();

create table public.emergency_contacts (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees (id) on delete cascade,
  full_name    text not null,
  relationship text not null,
  phone        text not null,
  alt_phone    text,
  email        citext,
  is_next_of_kin boolean not null default false,
  priority     integer not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index idx_emergency_contacts_employee on public.emergency_contacts (employee_id);

create trigger trg_emergency_contacts_updated
  before update on public.emergency_contacts
  for each row execute function app.set_updated_at();

create table public.dependants (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  full_name     text not null,
  relationship  text not null
                check (relationship in ('spouse','child','parent','sibling','other')),
  date_of_birth date,
  gender        text check (gender in ('male','female','other','unspecified')),
  is_medical_aid_dependant boolean not null default false,
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_dependants_employee on public.dependants (employee_id);

create trigger trg_dependants_updated
  before update on public.dependants
  for each row execute function app.set_updated_at();

create table public.beneficiaries (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  full_name     text not null,
  relationship  text not null,
  date_of_birth date,
  phone         text,
  percentage    numeric(5,2) check (percentage is null or (percentage >= 0 and percentage <= 100)),
  benefit_type  text not null default 'all',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_beneficiaries_employee on public.beneficiaries (employee_id);

create trigger trg_beneficiaries_updated
  before update on public.beneficiaries
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Contracts (effective-dated)
-- ---------------------------------------------------------------------------
create table public.employee_contracts (
  id                 uuid primary key default gen_random_uuid(),
  employee_id        uuid not null references public.employees (id) on delete cascade,
  company_id         uuid not null references public.companies (id),
  contract_type      text not null default 'permanent'
                     check (contract_type in
                       ('permanent','fixed_term','contract','temporary','intern','consultant')),
  start_date         date not null,
  end_date           date,
  probation_start    date,
  probation_end      date,
  confirmation_date  date,
  notice_period_days integer,
  status             text not null default 'active'
                     check (status in ('draft','active','expired','terminated','renewed')),
  document_id        uuid,                     -- FK added after documents table
  note               text,
  created_by         uuid references auth.users (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);

create index idx_contracts_employee on public.employee_contracts (employee_id, start_date desc);
create index idx_contracts_expiry on public.employee_contracts (end_date) where status = 'active';
create unique index uq_contracts_one_active
  on public.employee_contracts (employee_id) where status = 'active';

create trigger trg_employee_contracts_updated
  before update on public.employee_contracts
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Assignments (effective-dated organisational placement + reporting)
-- ---------------------------------------------------------------------------
create table public.employee_assignments (
  id                  uuid primary key default gen_random_uuid(),
  employee_id         uuid not null references public.employees (id) on delete cascade,
  company_id          uuid not null references public.companies (id),
  branch_id           uuid references public.branches (id),
  division_id         uuid references public.divisions (id),
  department_id       uuid references public.departments (id),
  team_id             uuid references public.teams (id),
  cost_centre_id      uuid references public.cost_centres (id),
  location_id         uuid references public.locations (id),
  position_id         uuid references public.positions (id),
  job_grade_id        uuid references public.job_grades (id),
  job_title           text,
  manager_employee_id uuid references public.employees (id),
  dotted_manager_employee_id uuid references public.employees (id),
  assignment_type     text not null default 'primary'
                      check (assignment_type in
                        ('primary','acting','temporary','secondment')),
  effective_from      date not null default current_date,
  effective_to        date,
  change_reason       text,
  created_by          uuid references auth.users (id),
  created_at          timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from),
  check (manager_employee_id is distinct from employee_id)
);

create index idx_assignments_employee
  on public.employee_assignments (employee_id, effective_from desc);
create index idx_assignments_manager
  on public.employee_assignments (manager_employee_id) where effective_to is null;
create index idx_assignments_department
  on public.employee_assignments (department_id) where effective_to is null;
create unique index uq_assignments_open_primary
  on public.employee_assignments (employee_id)
  where effective_to is null and assignment_type = 'primary';

-- Prevent circular reporting chains (walked on insert/update).
create or replace function app.check_manager_cycle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current uuid := new.manager_employee_id;
  v_depth   int := 0;
begin
  while v_current is not null and v_depth < 30 loop
    if v_current = new.employee_id then
      raise exception 'Circular reporting relationship detected'
        using errcode = '23514';
    end if;
    select a.manager_employee_id into v_current
    from public.employee_assignments a
    where a.employee_id = v_current
      and a.effective_to is null
      and a.assignment_type = 'primary'
    limit 1;
    v_depth := v_depth + 1;
  end loop;
  return new;
end;
$$;

create trigger trg_assignments_no_cycle
  before insert or update of manager_employee_id on public.employee_assignments
  for each row
  when (new.manager_employee_id is not null)
  execute function app.check_manager_cycle();

-- ---------------------------------------------------------------------------
-- Employee history: one append-only ledger for every movement
-- (equivalent of status/position/manager/transfer history tables)
-- ---------------------------------------------------------------------------
create table public.employee_history (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references public.employees (id) on delete cascade,
  company_id      uuid not null references public.companies (id),
  change_type     text not null check (change_type in
                    ('hired','contract_renewal','position_change','promotion','demotion',
                     'transfer_department','transfer_branch','transfer_company',
                     'manager_change','status_change','suspension','reinstatement',
                     'termination','rehire','acting_appointment','temporary_assignment',
                     'secondment','detail_correction','contact_change','address_change',
                     'emergency_contact_change','archive','restore','other')),
  previous_values jsonb,
  new_values      jsonb,
  effective_date  date not null default current_date,
  reason          text,
  requested_by    uuid references auth.users (id),
  approved_by     uuid references auth.users (id),
  document_id     uuid,                        -- FK added after documents table
  audit_reference uuid,
  created_at      timestamptz not null default now()
);

create index idx_history_employee on public.employee_history (employee_id, effective_date desc);
create index idx_history_company_type on public.employee_history (company_id, change_type, created_at desc);

create trigger trg_employee_history_append_only
  before update or delete on public.employee_history
  for each row execute function app.forbid_change();
