-- =============================================================================
-- Phase 5 / Migration 35: workforce requests and headcount approval, vacancies,
-- job postings, candidates, applications, and talent pools (REC-001)
-- =============================================================================
--
-- Candidate records hold personal data about people who do not work here and
-- may never do. They are treated as confidential throughout: RLS restricts them
-- to recruitment holders, and every table carries a company for scoping.

-- ---------------------------------------------------------------------------
-- Workforce requests — a vacancy may only exist against approved headcount
-- ---------------------------------------------------------------------------
create table public.workforce_requests (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  reference       text,
  department_id   uuid references public.departments (id),
  branch_id       uuid references public.branches (id),
  position_id     uuid references public.positions (id),
  grade_id        uuid references public.job_grades (id),
  job_title       text not null,
  headcount       integer not null default 1 check (headcount > 0),
  employment_type text not null default 'permanent'
                  check (employment_type in
                    ('permanent','fixed_term','contract','temporary','intern','consultant')),
  request_type    text not null default 'new'
                  check (request_type in ('new','replacement','conversion')),
  replacing_employee_id uuid references public.employees (id),
  justification   text not null,
  is_budgeted     boolean not null default false,
  budget_reference text,
  budget_amount   numeric(16,2),
  currency_code   text,
  required_by     date,
  status          text not null default 'draft'
                  check (status in
                    ('draft','submitted','approved','rejected','cancelled','fulfilled')),
  requested_by    uuid references auth.users (id),
  submitted_at    timestamptz,
  decided_by      uuid references auth.users (id),
  decided_at      timestamptz,
  decision_note   text,
  created_by      uuid references auth.users (id),
  updated_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_workforce_requests_company on public.workforce_requests (company_id, status);

create trigger trg_workforce_requests_updated
  before update on public.workforce_requests
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Vacancies
-- ---------------------------------------------------------------------------
create table public.vacancies (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id),
  workforce_request_id uuid references public.workforce_requests (id),
  reference        text,
  title            text not null,
  position_id      uuid references public.positions (id),
  department_id    uuid references public.departments (id),
  branch_id        uuid references public.branches (id),
  grade_id         uuid references public.job_grades (id),
  employment_type  text not null default 'permanent'
                   check (employment_type in
                     ('permanent','fixed_term','contract','temporary','intern','consultant')),
  headcount        integer not null default 1 check (headcount > 0),
  filled_count     integer not null default 0 check (filled_count >= 0),
  hiring_manager_id uuid references public.employees (id),
  recruiter_id     uuid references public.employees (id),
  summary          text,
  responsibilities text,
  requirements     text,
  min_salary       numeric(16,2),
  max_salary       numeric(16,2),
  salary_currency  text,
  salary_visible   boolean not null default false,
  opened_on        date,
  target_start_date date,
  closed_on        date,
  status           text not null default 'open'
                   check (status in ('draft','open','on_hold','filled','closed','cancelled')),
  close_reason     text,
  created_by       uuid references auth.users (id),
  updated_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (company_id, reference),
  check (max_salary is null or min_salary is null or max_salary >= min_salary)
);

create index idx_vacancies_company on public.vacancies (company_id, status);
create index idx_vacancies_request on public.vacancies (workforce_request_id);

create trigger trg_vacancies_updated
  before update on public.vacancies
  for each row execute function app.set_updated_at();

-- A vacancy may not be opened against a request that was never approved.
create or replace function app.guard_vacancy_headcount()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_status text;
  v_approved integer;
  v_used integer;
begin
  if new.workforce_request_id is null then
    -- Vacancies without a request are allowed only in draft; opening one
    -- requires approved headcount to point at.
    if new.status in ('open','filled') then
      raise exception 'A vacancy can only be opened against an approved workforce request.'
        using errcode = '22000';
    end if;
    return new;
  end if;

  select status, headcount into v_status, v_approved
  from public.workforce_requests where id = new.workforce_request_id;

  if v_status is distinct from 'approved' and new.status in ('open','filled') then
    raise exception 'Workforce request is % — headcount must be approved before a vacancy opens.',
      coalesce(v_status, 'missing') using errcode = '22000';
  end if;

  select coalesce(sum(headcount), 0) into v_used
  from public.vacancies
  where workforce_request_id = new.workforce_request_id
    and status not in ('cancelled','closed')
    and id <> new.id;

  if v_used + new.headcount > v_approved then
    raise exception 'Vacancies would exceed the approved headcount of % on this request.',
      v_approved using errcode = '22000';
  end if;

  return new;
end;
$$;

create trigger trg_vacancies_headcount
  before insert or update on public.vacancies
  for each row execute function app.guard_vacancy_headcount();

-- ---------------------------------------------------------------------------
-- Job postings — one vacancy may be advertised on several channels
-- ---------------------------------------------------------------------------
create table public.job_postings (
  id           uuid primary key default gen_random_uuid(),
  vacancy_id   uuid not null references public.vacancies (id) on delete cascade,
  channel      text not null default 'internal'
               check (channel in ('internal','external','both','agency','referral')),
  channel_name text,
  advert_title text,
  advert_body  text,
  opens_on     date,
  closes_on    date,
  is_published boolean not null default false,
  published_at timestamptz,
  published_by uuid references auth.users (id),
  external_url text,
  created_by   uuid references auth.users (id),
  updated_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (closes_on is null or opens_on is null or closes_on >= opens_on)
);

create index idx_job_postings_vacancy on public.job_postings (vacancy_id);

create trigger trg_job_postings_updated
  before update on public.job_postings
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Candidates — confidential personal data
-- ---------------------------------------------------------------------------
create table public.candidates (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies (id),
  reference         text,
  first_name        text not null,
  surname           text not null,
  email             citext,
  phone             text,
  national_id       text,
  date_of_birth     date,
  gender            text check (gender in ('male','female','other','unspecified')),
  nationality       text,
  address           text,
  current_employer  text,
  current_job_title text,
  notice_period     text,
  highest_qualification text,
  years_experience  numeric(4,1),
  linkedin_url      text,
  source            text not null default 'direct'
                    check (source in
                      ('direct','referral','agency','job_board','internal','walk_in','other')),
  referred_by_employee_id uuid references public.employees (id),
  -- An internal applicant is linked to their employee record so the pipeline
  -- can respect employee visibility rules rather than duplicating identity.
  employee_id       uuid references public.employees (id),
  is_internal       boolean not null default false,
  consent_given     boolean not null default false,
  consent_at        timestamptz,
  retention_until   date,
  do_not_hire       boolean not null default false,
  do_not_hire_reason text,
  notes             text,
  created_by        uuid references auth.users (id),
  updated_by        uuid references auth.users (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_candidates_company on public.candidates (company_id);
create index idx_candidates_email on public.candidates (company_id, email);
create index idx_candidates_employee on public.candidates (employee_id);

create trigger trg_candidates_updated
  before update on public.candidates
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Pipeline stages — configurable, not hardcoded
-- ---------------------------------------------------------------------------
create table public.recruitment_stages (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references public.companies (id),   -- null = group default
  code        text not null,
  name        text not null,
  stage_order integer not null,
  stage_kind  text not null default 'other'
              check (stage_kind in
                ('applied','screening','assessment','interview','check','offer','hired','rejected','other')),
  is_terminal boolean not null default false,
  requires_score boolean not null default false,
  is_archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index uq_recruitment_stages_scope_code
  on public.recruitment_stages
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_recruitment_stages_updated
  before update on public.recruitment_stages
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Applications
-- ---------------------------------------------------------------------------
create table public.applications (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  vacancy_id     uuid not null references public.vacancies (id),
  candidate_id   uuid not null references public.candidates (id),
  reference      text,
  stage_id       uuid references public.recruitment_stages (id),
  status         text not null default 'active'
                 check (status in
                   ('active','offered','hired','rejected','withdrawn','on_hold')),
  applied_at     timestamptz not null default now(),
  cover_note     text,
  cv_document_id uuid references public.documents (id),
  screening_score numeric(6,2),
  overall_score  numeric(6,2),
  rejection_reason text,
  rejected_at    timestamptz,
  rejected_by    uuid references auth.users (id),
  withdrawn_at   timestamptz,
  converted_employee_id uuid references public.employees (id),
  created_by     uuid references auth.users (id),
  updated_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (company_id, reference),
  -- One application per candidate per vacancy: re-applying reuses the record.
  unique (vacancy_id, candidate_id)
);

create index idx_applications_vacancy on public.applications (vacancy_id, status);
create index idx_applications_candidate on public.applications (candidate_id);

create trigger trg_applications_updated
  before update on public.applications
  for each row execute function app.set_updated_at();

-- Stage movements are append-only: the pipeline history cannot be rewritten.
create table public.application_stage_history (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  from_stage_id  uuid references public.recruitment_stages (id),
  to_stage_id    uuid references public.recruitment_stages (id),
  from_status    text,
  to_status      text,
  note           text,
  moved_by       uuid references auth.users (id),
  moved_at       timestamptz not null default now()
);

create index idx_application_stage_history_app
  on public.application_stage_history (application_id, moved_at);

create trigger trg_application_stage_history_immutable
  before update or delete on public.application_stage_history
  for each row execute function app.forbid_change();

-- Record every stage or status movement automatically, so the trail cannot be
-- forgotten by a caller that updates the row directly.
create or replace function app.log_application_movement()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.stage_id is distinct from old.stage_id
     or new.status is distinct from old.status then
    insert into public.application_stage_history
      (application_id, from_stage_id, to_stage_id, from_status, to_status, moved_by)
    values (new.id, old.stage_id, new.stage_id, old.status, new.status, auth.uid());
  end if;
  return new;
end;
$$;

create trigger trg_applications_movement
  after update on public.applications
  for each row execute function app.log_application_movement();

-- ---------------------------------------------------------------------------
-- Talent pools
-- ---------------------------------------------------------------------------
create table public.talent_pools (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  name        text not null,
  description text,
  is_archived boolean not null default false,
  created_by  uuid references auth.users (id),
  updated_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, name)
);

create trigger trg_talent_pools_updated
  before update on public.talent_pools
  for each row execute function app.set_updated_at();

create table public.talent_pool_members (
  id           uuid primary key default gen_random_uuid(),
  pool_id      uuid not null references public.talent_pools (id) on delete cascade,
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  added_by     uuid references auth.users (id),
  added_at     timestamptz not null default now(),
  note         text,
  unique (pool_id, candidate_id)
);

create index idx_talent_pool_members_candidate
  on public.talent_pool_members (candidate_id);

-- ---------------------------------------------------------------------------
-- Workforce request decision — separation of duties
-- ---------------------------------------------------------------------------
create or replace function public.decide_workforce_request(
  p_request uuid,
  p_action  text,           -- 'approve' | 'reject'
  p_note    text default null
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_req public.workforce_requests;
  v_new text;
begin
  select * into v_req from public.workforce_requests where id = p_request;
  if not found then
    raise exception 'Workforce request not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('recruitment.approve', v_req.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_req.status <> 'submitted' then
    raise exception 'Only a submitted request can be decided (this one is %).',
      v_req.status using errcode = '22000';
  end if;

  -- The person who asked for the headcount cannot grant it.
  if v_req.requested_by is not null and v_req.requested_by = auth.uid() then
    raise exception 'The person who raised a workforce request cannot approve it'
      using errcode = '42501';
  end if;

  if p_action = 'approve' then
    v_new := 'approved';
  elsif p_action = 'reject' then
    if coalesce(length(trim(p_note)), 0) < 5 then
      raise exception 'A rejection must record a reason' using errcode = '22000';
    end if;
    v_new := 'rejected';
  else
    raise exception 'Unknown action %', p_action using errcode = '22000';
  end if;

  update public.workforce_requests
     set status = v_new,
         decided_by = auth.uid(),
         decided_at = now(),
         decision_note = p_note
   where id = p_request;

  perform app.write_audit(
    p_action, 'workforce_request', p_request, v_req.company_id,
    jsonb_build_object('status', v_req.status),
    jsonb_build_object('status', v_new, 'headcount', v_req.headcount,
                       'job_title', v_req.job_title),
    p_note);

  return v_new;
end;
$$;

comment on function public.decide_workforce_request(uuid, text, text) is
  'Approves or rejects a workforce request. The requester cannot approve their own.';
