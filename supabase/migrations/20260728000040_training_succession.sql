-- =============================================================================
-- Phase 5 / Migration 40: skills and gaps, training plans, budgets, providers,
-- sessions, attendance, results, certificates and expiry (TRN-001); critical
-- roles, successors, readiness, career paths and retention risk (SUC-001)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Skills
-- ---------------------------------------------------------------------------
-- Phase 2 (migration 14) already defined `skills` and `employee_skills` for
-- the employee talent tab: a group-wide catalogue keyed on name, with a fixed
-- 1..5 `proficiency`. Phase 5 needs a company-scoped catalogue, a configurable
-- rating scale, certification and expiry, so it supersedes them under the same
-- names — two catalogues of "skills" would record the same fact twice and
-- drift. Migration 43 restores what Phase 2 relied on (`years_experience`, an
-- automatic company, name-only creation) on top of the Phase 5 shape.
--
-- Dropping the superseded tables has to happen here rather than being assumed.
-- It was missing until the Phase 9 migration rehearsal: the development
-- database had these tables dropped by hand during Phase 5, so this migration
-- worked there and failed on a replay from nothing — taking ten later
-- migrations down with it, including the one that revokes `assets.read` from
-- every role. A fresh deployment would have produced a database that was both
-- broken and less secure than the one it was tested on.
--
-- The guard is on the Phase 2 `proficiency` column so this only ever removes
-- the superseded shape, never a populated Phase 5 table.
do $supersede$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'employee_skills'
      and column_name = 'proficiency'
  ) then
    drop table if exists public.employee_skills cascade;
    drop table if exists public.skills cascade;
  end if;
end
$supersede$;

create table public.skills (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid references public.companies (id),   -- null = group catalogue
  code         text not null,
  name         text not null,
  description  text,
  category     text,
  -- Proficiency is expressed on a configurable scale, like every other rating.
  rating_scale_id uuid references public.rating_scales (id),
  is_certifiable boolean not null default false,
  expires_after_months integer,
  is_archived  boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create unique index uq_skills_scope_code
  on public.skills (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_skills_updated
  before update on public.skills
  for each row execute function app.set_updated_at();

-- What a role needs, so a gap is a difference between two recorded facts
-- rather than an opinion.
create table public.role_skill_requirements (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references public.companies (id),
  skill_id    uuid not null references public.skills (id) on delete cascade,
  position_id uuid references public.positions (id),
  grade_id    uuid references public.job_grades (id),
  department_id uuid references public.departments (id),
  required_level numeric(6,2) not null,
  is_mandatory boolean not null default true,
  created_at  timestamptz not null default now()
);

create index idx_role_skill_requirements_skill
  on public.role_skill_requirements (skill_id);

create table public.employee_skills (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  employee_id  uuid not null references public.employees (id) on delete cascade,
  skill_id     uuid not null references public.skills (id),
  current_level numeric(6,2),
  assessed_by  uuid references public.employees (id),
  assessed_on  date,
  assessment_method text
               check (assessment_method in
                 ('self','manager','test','certification','observation','other')),
  evidence_note text,
  certificate_number text,
  certified_on date,
  expires_on   date,
  document_id  uuid references public.documents (id),
  created_by   uuid references auth.users (id),
  updated_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (employee_id, skill_id)
);

create index idx_employee_skills_employee on public.employee_skills (employee_id);
create index idx_employee_skills_expiry on public.employee_skills (expires_on)
  where expires_on is not null;

create trigger trg_employee_skills_updated
  before update on public.employee_skills
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Training providers, courses, budgets
-- ---------------------------------------------------------------------------
create table public.training_providers (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid references public.companies (id),
  name         text not null,
  contact_name text,
  contact_email citext,
  contact_phone text,
  is_accredited boolean not null default false,
  accreditation_body text,
  notes        text,
  is_archived  boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger trg_training_providers_updated
  before update on public.training_providers
  for each row execute function app.set_updated_at();

create table public.training_courses (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid references public.companies (id),
  provider_id    uuid references public.training_providers (id),
  code           text not null,
  title          text not null,
  description    text,
  delivery_mode  text not null default 'classroom'
                 check (delivery_mode in
                   ('classroom','online','blended','on_the_job','coaching','conference')),
  duration_hours numeric(6,2),
  cost_per_participant numeric(16,2),
  currency_code  text,
  is_certifiable boolean not null default false,
  certificate_valid_months integer,
  is_mandatory   boolean not null default false,
  is_archived    boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create unique index uq_training_courses_scope_code
  on public.training_courses
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_training_courses_updated
  before update on public.training_courses
  for each row execute function app.set_updated_at();

create table public.training_course_skills (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references public.training_courses (id) on delete cascade,
  skill_id   uuid not null references public.skills (id) on delete cascade,
  target_level numeric(6,2),
  unique (course_id, skill_id)
);

create table public.training_budgets (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  department_id uuid references public.departments (id),
  financial_year integer not null,
  budget_amount numeric(16,2) not null check (budget_amount >= 0),
  currency_code text not null,
  committed_amount numeric(16,2) not null default 0,
  spent_amount  numeric(16,2) not null default 0,
  notes         text,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- One budget per department per year; the group-level budget (no department)
-- is a single row, which a plain UNIQUE cannot express because NULLs differ.
create unique index uq_training_budgets_scope_year
  on public.training_budgets
     (company_id,
      coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid),
      financial_year);

create trigger trg_training_budgets_updated
  before update on public.training_budgets
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Training plans (the intent) and sessions (the delivery)
-- ---------------------------------------------------------------------------
create table public.training_plans (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid references public.employees (id) on delete cascade,
  department_id uuid references public.departments (id),
  financial_year integer not null,
  title         text not null,
  rationale     text,
  source        text not null default 'gap_analysis'
                check (source in
                  ('gap_analysis','performance_review','improvement_plan',
                   'succession','statutory','request','other')),
  source_review_id uuid references public.performance_reviews (id),
  status        text not null default 'draft'
                check (status in ('draft','submitted','approved','rejected','completed','cancelled')),
  estimated_cost numeric(16,2),
  currency_code text,
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  decision_note text,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_training_plans_employee on public.training_plans (employee_id, status);

create trigger trg_training_plans_updated
  before update on public.training_plans
  for each row execute function app.set_updated_at();

create table public.training_plan_items (
  id         uuid primary key default gen_random_uuid(),
  plan_id    uuid not null references public.training_plans (id) on delete cascade,
  course_id  uuid references public.training_courses (id),
  skill_id   uuid references public.skills (id),
  description text,
  target_quarter text,
  estimated_cost numeric(16,2),
  priority   text not null default 'medium'
             check (priority in ('low','medium','high','critical')),
  status     text not null default 'planned'
             check (status in ('planned','scheduled','completed','cancelled')),
  created_at timestamptz not null default now()
);

create index idx_training_plan_items_plan on public.training_plan_items (plan_id);

create table public.training_sessions (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  course_id     uuid not null references public.training_courses (id),
  provider_id   uuid references public.training_providers (id),
  reference     text,
  starts_at     timestamptz not null,
  ends_at       timestamptz,
  location      text,
  trainer_name  text,
  max_participants integer check (max_participants > 0),
  cost_total    numeric(16,2),
  currency_code text,
  budget_id     uuid references public.training_budgets (id),
  status        text not null default 'scheduled'
                check (status in ('scheduled','in_progress','completed','cancelled','postponed')),
  cancellation_reason text,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, reference),
  check (ends_at is null or ends_at >= starts_at)
);

create index idx_training_sessions_company
  on public.training_sessions (company_id, starts_at);

create trigger trg_training_sessions_updated
  before update on public.training_sessions
  for each row execute function app.set_updated_at();

create table public.training_enrolments (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references public.training_sessions (id) on delete cascade,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  plan_item_id  uuid references public.training_plan_items (id),
  status        text not null default 'nominated'
                check (status in
                  ('nominated','confirmed','waitlisted','attended','partially_attended',
                   'absent','cancelled','withdrawn')),
  nominated_by  uuid references auth.users (id),
  nominated_at  timestamptz not null default now(),
  confirmed_at  timestamptz,
  attendance_note text,
  -- Results
  result        text check (result in ('pass','fail','distinction','merit','incomplete')),
  score         numeric(6,2),
  completed_on  date,
  certificate_number text,
  certificate_expires_on date,
  certificate_document_id uuid references public.documents (id),
  -- Effectiveness, assessed after the fact rather than assumed
  effectiveness_rating numeric(6,2),
  effectiveness_note text,
  effectiveness_assessed_on date,
  cost_charged  numeric(16,2),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (session_id, employee_id)
);

create index idx_training_enrolments_employee
  on public.training_enrolments (employee_id, status);
create index idx_training_enrolments_cert_expiry
  on public.training_enrolments (certificate_expires_on)
  where certificate_expires_on is not null;

create trigger trg_training_enrolments_updated
  before update on public.training_enrolments
  for each row execute function app.set_updated_at();

-- A session cannot be over-filled beyond its stated capacity.
create or replace function app.guard_training_capacity()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_max int;
  v_taken int;
begin
  if new.status in ('cancelled','withdrawn','waitlisted') then return new; end if;

  select max_participants into v_max from public.training_sessions where id = new.session_id;
  if v_max is null then return new; end if;

  select count(*) into v_taken
  from public.training_enrolments
  where session_id = new.session_id
    and status not in ('cancelled','withdrawn','waitlisted')
    and id <> new.id;

  if v_taken >= v_max then
    raise exception 'This session is full (% of % places taken). Waitlist instead.',
      v_taken, v_max using errcode = '22000';
  end if;

  return new;
end;
$$;

create trigger trg_training_enrolments_capacity
  before insert or update on public.training_enrolments
  for each row execute function app.guard_training_capacity();

-- Completing a course that teaches a skill updates the skill record, so the
-- skills matrix reflects training without anyone re-keying it.
create or replace function app.apply_training_to_skills()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_company uuid;
  r_skill record;
begin
  if new.result not in ('pass','distinction','merit')
     or old.result is not distinct from new.result then
    return new;
  end if;

  select s.company_id into v_company
  from public.training_sessions s where s.id = new.session_id;

  for r_skill in
    select cs.skill_id, cs.target_level
    from public.training_course_skills cs
    join public.training_sessions s on s.course_id = cs.course_id
    where s.id = new.session_id and cs.target_level is not null
  loop
    insert into public.employee_skills
      (company_id, employee_id, skill_id, current_level, assessed_on,
       assessment_method, evidence_note, certificate_number,
       certified_on, expires_on)
    values
      (v_company, new.employee_id, r_skill.skill_id, r_skill.target_level,
       coalesce(new.completed_on, current_date), 'certification',
       'Achieved through training', new.certificate_number,
       new.completed_on, new.certificate_expires_on)
    on conflict (employee_id, skill_id) do update
      set current_level = greatest(
            coalesce(employee_skills.current_level, 0), excluded.current_level),
          assessed_on = excluded.assessed_on,
          assessment_method = excluded.assessment_method,
          certificate_number = coalesce(excluded.certificate_number,
                                        employee_skills.certificate_number),
          certified_on = coalesce(excluded.certified_on, employee_skills.certified_on),
          expires_on = coalesce(excluded.expires_on, employee_skills.expires_on);
  end loop;

  return new;
end;
$$;

create trigger trg_training_enrolments_skills
  after update on public.training_enrolments
  for each row execute function app.apply_training_to_skills();

-- ---------------------------------------------------------------------------
-- Skill gap analysis — computed, never stored as an opinion
-- ---------------------------------------------------------------------------
create or replace function public.analyse_skill_gaps(p_employee uuid)
returns table (
  skill_id       uuid,
  skill_name     text,
  required_level numeric,
  current_level  numeric,
  gap            numeric,
  is_mandatory   boolean,
  certificate_expires_on date,
  status         text
)
language sql
stable
security invoker
as $$
  with assignment as (
    -- The employee's current primary assignment decides which role
    -- requirements apply to them.
    select ea.position_id, ea.job_grade_id, ea.department_id
    from public.employee_assignments ea
    where ea.employee_id = p_employee
      and ea.assignment_type = 'primary'
      and ea.effective_to is null
    order by ea.effective_from desc
    limit 1
  ),
  requirements as (
    select r.*
    from public.role_skill_requirements r, assignment a
    where (r.position_id is not null and r.position_id = a.position_id)
       or (r.grade_id is not null and r.grade_id = a.job_grade_id)
       or (r.department_id is not null and r.department_id = a.department_id)
  )
  select
    s.id,
    s.name,
    r.required_level,
    coalesce(es.current_level, 0),
    greatest(r.required_level - coalesce(es.current_level, 0), 0),
    r.is_mandatory,
    es.expires_on,
    case
      when es.expires_on is not null and es.expires_on < current_date then 'expired'
      when coalesce(es.current_level, 0) >= r.required_level then 'met'
      when es.current_level is null then 'missing'
      else 'below_required'
    end
  from requirements r
  join public.skills s on s.id = r.skill_id
  left join public.employee_skills es
    on es.employee_id = p_employee and es.skill_id = r.skill_id
  order by r.is_mandatory desc,
           greatest(r.required_level - coalesce(es.current_level, 0), 0) desc;
$$;

comment on function public.analyse_skill_gaps(uuid) is
  'TRN-001: computes the difference between a role''s recorded skill requirements and the employee''s recorded levels.';

-- ---------------------------------------------------------------------------
-- Succession (SUC-001)
-- ---------------------------------------------------------------------------
create table public.critical_roles (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  position_id   uuid references public.positions (id),
  employee_id   uuid references public.employees (id),
  title         text not null,
  department_id uuid references public.departments (id),
  criticality   text not null default 'high'
                check (criticality in ('medium','high','critical')),
  reason        text,
  impact_if_vacant text,
  vacancy_risk  text not null default 'low'
                check (vacancy_risk in ('low','medium','high')),
  minimum_successors integer not null default 2,
  review_due    date,
  is_archived   boolean not null default false,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_critical_roles_company on public.critical_roles (company_id, criticality);

create trigger trg_critical_roles_updated
  before update on public.critical_roles
  for each row execute function app.set_updated_at();

create table public.succession_candidates (
  id             uuid primary key default gen_random_uuid(),
  critical_role_id uuid not null references public.critical_roles (id) on delete cascade,
  employee_id    uuid not null references public.employees (id) on delete cascade,
  readiness      text not null default 'developing'
                 check (readiness in
                   ('ready_now','ready_1_2_years','ready_3_5_years','developing','not_ready')),
  readiness_note text,
  -- The reasoning behind a nomination, so succession is explainable too.
  strengths      text,
  development_needs text,
  supporting_review_id uuid references public.performance_reviews (id),
  nominated_by   uuid references auth.users (id),
  nominated_at   timestamptz not null default now(),
  last_reviewed_on date,
  status         text not null default 'active'
                 check (status in ('active','appointed','withdrawn','declined')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (critical_role_id, employee_id)
);

create index idx_succession_candidates_employee
  on public.succession_candidates (employee_id);

create trigger trg_succession_candidates_updated
  before update on public.succession_candidates
  for each row execute function app.set_updated_at();

create table public.career_paths (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  name           text not null,
  description    text,
  from_position_id uuid references public.positions (id),
  to_position_id uuid references public.positions (id),
  from_grade_id  uuid references public.job_grades (id),
  to_grade_id    uuid references public.job_grades (id),
  typical_years  numeric(4,1),
  requirements   text,
  is_archived    boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger trg_career_paths_updated
  before update on public.career_paths
  for each row execute function app.set_updated_at();

create table public.employee_career_interests (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees (id) on delete cascade,
  career_path_id uuid references public.career_paths (id),
  target_position_id uuid references public.positions (id),
  aspiration   text,
  mobility     text check (mobility in ('none','same_city','national','regional','international')),
  expressed_on date not null default current_date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index idx_employee_career_interests_employee
  on public.employee_career_interests (employee_id);

create trigger trg_employee_career_interests_updated
  before update on public.employee_career_interests
  for each row execute function app.set_updated_at();

-- Retention risk is a judgement recorded by a person, with the reasoning
-- attached. It is deliberately not computed from a formula: a number that
-- labels someone a flight risk without a stated basis is exactly the kind of
-- automated inference this system should not make.
create table public.retention_assessments (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  employee_id  uuid not null references public.employees (id) on delete cascade,
  assessed_on  date not null default current_date,
  risk_level   text not null check (risk_level in ('low','medium','high')),
  impact_level text not null default 'medium'
               check (impact_level in ('low','medium','high','critical')),
  reasoning    text not null,
  retention_actions text,
  assessed_by  uuid references auth.users (id),
  review_due   date,
  created_at   timestamptz not null default now(),
  check (length(trim(reasoning)) >= 10)
);

create index idx_retention_assessments_employee
  on public.retention_assessments (employee_id, assessed_on);
