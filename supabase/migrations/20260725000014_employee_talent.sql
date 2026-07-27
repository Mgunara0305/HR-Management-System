-- =============================================================================
-- Phase 2 / Migration 14: qualifications, skills, languages, memberships,
-- work experience, and employee notes
-- =============================================================================

create table public.employee_qualifications (
  id                 uuid primary key default gen_random_uuid(),
  employee_id        uuid not null references public.employees (id) on delete cascade,
  qualification_type text not null default 'certificate'
                     check (qualification_type in
                       ('degree','diploma','certificate','professional','school','licence','other')),
  name               text not null,
  institution        text,
  year_obtained      integer check (year_obtained is null or year_obtained between 1940 and 2100),
  grade              text,
  expiry_date        date,
  document_id        uuid,                     -- FK added after documents table
  created_by         uuid references auth.users (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index idx_qualifications_employee on public.employee_qualifications (employee_id);
create index idx_qualifications_expiry
  on public.employee_qualifications (expiry_date) where expiry_date is not null;

create trigger trg_employee_qualifications_updated
  before update on public.employee_qualifications
  for each row execute function app.set_updated_at();

-- Group-wide skills catalogue; employee links carry proficiency.
create table public.skills (
  id         uuid primary key default gen_random_uuid(),
  name       citext not null unique,
  category   text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.employee_skills (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees (id) on delete cascade,
  skill_id     uuid not null references public.skills (id) on delete cascade,
  proficiency  smallint not null default 3 check (proficiency between 1 and 5),
  years_experience numeric(4,1),
  created_at   timestamptz not null default now(),
  unique (employee_id, skill_id)
);

create index idx_employee_skills_skill on public.employee_skills (skill_id);

create table public.employee_languages (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  language    text not null,
  spoken_level  text not null default 'fluent'
                check (spoken_level in ('basic','conversational','fluent','native')),
  written_level text not null default 'fluent'
                check (written_level in ('basic','conversational','fluent','native')),
  created_at  timestamptz not null default now(),
  unique (employee_id, language)
);

create table public.professional_memberships (
  id                uuid primary key default gen_random_uuid(),
  employee_id       uuid not null references public.employees (id) on delete cascade,
  professional_body text not null,
  membership_number text,
  member_since_year integer,
  expiry_date       date,
  document_id       uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index idx_memberships_employee on public.professional_memberships (employee_id);

create trigger trg_professional_memberships_updated
  before update on public.professional_memberships
  for each row execute function app.set_updated_at();

create table public.work_experience (
  id               uuid primary key default gen_random_uuid(),
  employee_id      uuid not null references public.employees (id) on delete cascade,
  employer         text not null,
  job_title        text not null,
  start_date       date,
  end_date         date,
  responsibilities text,
  reference_name   text,
  reference_phone  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create index idx_work_experience_employee on public.work_experience (employee_id);

create trigger trg_work_experience_updated
  before update on public.work_experience
  for each row execute function app.set_updated_at();

-- HR notes; confidential notes carry a separate permission gate in RLS.
create table public.employee_notes (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references public.employees (id) on delete cascade,
  company_id      uuid not null references public.companies (id),
  author_id       uuid not null references public.profiles (id),
  note            text not null,
  is_confidential boolean not null default false,
  is_archived     boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index idx_notes_employee on public.employee_notes (employee_id, created_at desc);

create trigger trg_employee_notes_updated
  before update on public.employee_notes
  for each row execute function app.set_updated_at();
