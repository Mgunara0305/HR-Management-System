-- =============================================================================
-- Phase 5 / Migration 36: screening, interviews, scorecards, background checks,
-- offers, and conversion of an accepted candidate into an employee (REC-002)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Scoring criteria — configurable per company, never hardcoded
-- ---------------------------------------------------------------------------
create table public.interview_criteria (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references public.companies (id),  -- null = group catalogue
  code        text not null,
  name        text not null,
  description text,
  weight      numeric(6,2) not null default 1 check (weight >= 0),
  max_score   numeric(6,2) not null default 5 check (max_score > 0),
  sort_order  integer not null default 100,
  is_archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index uq_interview_criteria_scope_code
  on public.interview_criteria
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_interview_criteria_updated
  before update on public.interview_criteria
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Screening
-- ---------------------------------------------------------------------------
create table public.application_screenings (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  screened_by    uuid references auth.users (id),
  screened_at    timestamptz not null default now(),
  meets_minimum  boolean not null default false,
  score          numeric(6,2),
  notes          text,
  outcome        text not null default 'pending'
                 check (outcome in ('pending','shortlisted','rejected','hold')),
  reject_reason  text,
  created_at     timestamptz not null default now()
);

create index idx_application_screenings_app
  on public.application_screenings (application_id);

-- ---------------------------------------------------------------------------
-- Interviews and scorecards
-- ---------------------------------------------------------------------------
create table public.interviews (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references public.applications (id) on delete cascade,
  stage_id        uuid references public.recruitment_stages (id),
  round_number    integer not null default 1 check (round_number > 0),
  interview_type  text not null default 'panel'
                  check (interview_type in
                    ('phone','video','panel','technical','competency','final','other')),
  scheduled_start timestamptz,
  scheduled_end   timestamptz,
  location        text,
  meeting_link    text,
  status          text not null default 'scheduled'
                  check (status in
                    ('scheduled','completed','cancelled','no_show','rescheduled')),
  outcome         text check (outcome in ('proceed','reject','hold')),
  overall_score   numeric(6,2),
  summary         text,
  created_by      uuid references auth.users (id),
  updated_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (scheduled_end is null or scheduled_start is null
         or scheduled_end > scheduled_start)
);

create index idx_interviews_application on public.interviews (application_id);

create trigger trg_interviews_updated
  before update on public.interviews
  for each row execute function app.set_updated_at();

create table public.interview_panellists (
  id           uuid primary key default gen_random_uuid(),
  interview_id uuid not null references public.interviews (id) on delete cascade,
  employee_id  uuid references public.employees (id),
  external_name text,
  is_lead      boolean not null default false,
  has_submitted boolean not null default false,
  unique (interview_id, employee_id),
  check (employee_id is not null or external_name is not null)
);

-- One scorecard per panellist per interview; scores are per criterion so the
-- overall figure can always be explained rather than merely asserted.
create table public.interview_scorecards (
  id            uuid primary key default gen_random_uuid(),
  interview_id  uuid not null references public.interviews (id) on delete cascade,
  panellist_id  uuid references public.interview_panellists (id) on delete cascade,
  submitted_by  uuid references auth.users (id),
  submitted_at  timestamptz not null default now(),
  recommendation text check (recommendation in ('strong_yes','yes','neutral','no','strong_no')),
  strengths     text,
  concerns      text,
  weighted_score numeric(8,4),
  created_at    timestamptz not null default now(),
  unique (interview_id, panellist_id)
);

create table public.interview_scores (
  id           uuid primary key default gen_random_uuid(),
  scorecard_id uuid not null references public.interview_scorecards (id) on delete cascade,
  criterion_id uuid not null references public.interview_criteria (id),
  score        numeric(6,2) not null,
  comment      text,
  unique (scorecard_id, criterion_id)
);

-- A score outside the criterion's own range is a data error, not a judgement.
create or replace function app.guard_interview_score()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_max numeric;
begin
  select max_score into v_max from public.interview_criteria where id = new.criterion_id;
  if new.score < 0 or new.score > v_max then
    raise exception 'Score % is outside the range 0..% for this criterion.',
      new.score, v_max using errcode = '22000';
  end if;
  return new;
end;
$$;

create trigger trg_interview_scores_range
  before insert or update on public.interview_scores
  for each row execute function app.guard_interview_score();

-- Recompute the scorecard's weighted score whenever a line changes, so the
-- stored figure can never drift from the lines that justify it.
create or replace function app.recalc_scorecard()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_card uuid := coalesce(new.scorecard_id, old.scorecard_id);
  v_weighted numeric;
begin
  select case when sum(c.weight * c.max_score) > 0
              then round(sum(s.score * c.weight) / sum(c.weight * c.max_score) * 100, 4)
              else null end
    into v_weighted
  from public.interview_scores s
  join public.interview_criteria c on c.id = s.criterion_id
  where s.scorecard_id = v_card;

  update public.interview_scorecards set weighted_score = v_weighted where id = v_card;

  update public.interviews i
     set overall_score = (
       select round(avg(sc.weighted_score), 2)
       from public.interview_scorecards sc
       where sc.interview_id = i.id and sc.weighted_score is not null)
   where i.id = (select interview_id from public.interview_scorecards where id = v_card);

  return coalesce(new, old);
end;
$$;

create trigger trg_interview_scores_recalc
  after insert or update or delete on public.interview_scores
  for each row execute function app.recalc_scorecard();

-- ---------------------------------------------------------------------------
-- Background and reference checks
-- ---------------------------------------------------------------------------
create table public.background_checks (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  check_type     text not null
                 check (check_type in
                   ('reference','qualification','criminal','credit','medical',
                    'identity','employment_history','other')),
  provider       text,
  requested_at   timestamptz,
  completed_at   timestamptz,
  status         text not null default 'pending'
                 check (status in ('pending','in_progress','clear','flagged','failed','waived')),
  outcome_note   text,
  document_id    uuid references public.documents (id),
  recorded_by    uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index idx_background_checks_app on public.background_checks (application_id);

create trigger trg_background_checks_updated
  before update on public.background_checks
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Offers
-- ---------------------------------------------------------------------------
create table public.job_offers (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  application_id uuid not null references public.applications (id),
  reference      text,
  version        integer not null default 1,
  job_title      text not null,
  position_id    uuid references public.positions (id),
  grade_id       uuid references public.job_grades (id),
  department_id  uuid references public.departments (id),
  branch_id      uuid references public.branches (id),
  employment_type text not null default 'permanent'
                  check (employment_type in
                    ('permanent','fixed_term','contract','temporary','intern','consultant')),
  basic_salary   numeric(16,2),
  currency_code  text,
  pay_frequency  text,
  probation_months integer,
  proposed_start_date date,
  contract_end_date date,
  benefits_summary text,
  conditions     text,
  status         text not null default 'draft'
                 check (status in
                   ('draft','pending_approval','approved','issued','accepted',
                    'declined','withdrawn','expired','superseded')),
  approved_by    uuid references auth.users (id),
  approved_at    timestamptz,
  issued_at      timestamptz,
  expires_on     date,
  responded_at   timestamptz,
  decline_reason text,
  document_id    uuid references public.documents (id),
  prepared_by    uuid references auth.users (id),
  created_by     uuid references auth.users (id),
  updated_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_job_offers_application on public.job_offers (application_id, status);

-- Only one live offer per application; superseded versions are kept.
create unique index uq_job_offers_live
  on public.job_offers (application_id)
  where status in ('draft','pending_approval','approved','issued','accepted');

create trigger trg_job_offers_updated
  before update on public.job_offers
  for each row execute function app.set_updated_at();

-- Salary figures on an offer are pay data: freeze them once the offer has been
-- issued, so what the candidate accepted is what the record says.
create or replace function app.guard_issued_offer()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if old.status in ('issued','accepted','declined','withdrawn','expired','superseded')
     and (new.basic_salary is distinct from old.basic_salary
          or new.currency_code is distinct from old.currency_code
          or new.job_title is distinct from old.job_title
          or new.proposed_start_date is distinct from old.proposed_start_date) then
    raise exception 'Offer % has been issued — raise a new version instead of editing its terms.',
      coalesce(old.reference, old.id::text) using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_job_offers_issued_guard
  before update on public.job_offers
  for each row execute function app.guard_issued_offer();

-- ---------------------------------------------------------------------------
-- Offer approval — separation of duties
-- ---------------------------------------------------------------------------
create or replace function public.decide_job_offer(
  p_offer  uuid,
  p_action text,            -- 'approve' | 'reject' | 'issue' | 'accept' | 'decline' | 'withdraw'
  p_note   text default null
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_offer public.job_offers;
  v_new   text;
begin
  select * into v_offer from public.job_offers where id = p_offer;
  if not found then
    raise exception 'Offer not found' using errcode = '22000';
  end if;

  if p_action in ('approve','reject','withdraw') then
    if not app.has_permission_in_company('recruitment.approve', v_offer.company_id) then
      raise exception 'Not permitted' using errcode = '42501';
    end if;
  elsif not app.has_permission_in_company('recruitment.manage', v_offer.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if p_action = 'approve' then
    if v_offer.status <> 'pending_approval' then
      raise exception 'Only an offer awaiting approval can be approved (this one is %).',
        v_offer.status using errcode = '22000';
    end if;
    if v_offer.prepared_by is not null and v_offer.prepared_by = auth.uid() then
      raise exception 'The person who prepared an offer cannot approve it'
        using errcode = '42501';
    end if;
    v_new := 'approved';
    update public.job_offers
       set status = v_new, approved_by = auth.uid(), approved_at = now()
     where id = p_offer;

  elsif p_action = 'reject' then
    if coalesce(length(trim(p_note)), 0) < 5 then
      raise exception 'A rejection must record a reason' using errcode = '22000';
    end if;
    v_new := 'draft';
    update public.job_offers set status = v_new where id = p_offer;

  elsif p_action = 'issue' then
    if v_offer.status <> 'approved' then
      raise exception 'Only an approved offer can be issued (this one is %).',
        v_offer.status using errcode = '22000';
    end if;
    v_new := 'issued';
    update public.job_offers set status = v_new, issued_at = now() where id = p_offer;
    update public.applications set status = 'offered' where id = v_offer.application_id;

  elsif p_action = 'accept' then
    if v_offer.status <> 'issued' then
      raise exception 'Only an issued offer can be accepted (this one is %).',
        v_offer.status using errcode = '22000';
    end if;
    v_new := 'accepted';
    update public.job_offers set status = v_new, responded_at = now() where id = p_offer;

  elsif p_action = 'decline' then
    if v_offer.status <> 'issued' then
      raise exception 'Only an issued offer can be declined (this one is %).',
        v_offer.status using errcode = '22000';
    end if;
    v_new := 'declined';
    update public.job_offers
       set status = v_new, responded_at = now(), decline_reason = p_note
     where id = p_offer;
    update public.applications set status = 'rejected', rejection_reason = 'Offer declined'
     where id = v_offer.application_id;

  elsif p_action = 'withdraw' then
    v_new := 'withdrawn';
    update public.job_offers set status = v_new, decline_reason = p_note where id = p_offer;

  else
    raise exception 'Unknown action %', p_action using errcode = '22000';
  end if;

  perform app.write_audit(
    'offer_' || p_action, 'job_offer', p_offer, v_offer.company_id,
    jsonb_build_object('status', v_offer.status),
    jsonb_build_object('status', v_new), p_note);

  return v_new;
end;
$$;

comment on function public.decide_job_offer(uuid, text, text) is
  'Moves a job offer through its lifecycle. The preparer cannot approve their own offer.';

-- ---------------------------------------------------------------------------
-- REC-002: convert an accepted candidate into an employee without re-keying
-- ---------------------------------------------------------------------------
create or replace function public.convert_candidate_to_employee(
  p_application uuid
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_app   public.applications;
  v_cand  public.candidates;
  v_offer public.job_offers;
  v_employee uuid := gen_random_uuid();   -- ADR-011: never INSERT…RETURNING here
begin
  select * into v_app from public.applications where id = p_application;
  if not found then
    raise exception 'Application not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('employees.create', v_app.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_app.converted_employee_id is not null then
    raise exception 'This application has already been converted to employee %.',
      v_app.converted_employee_id using errcode = '22000';
  end if;

  select * into v_offer from public.job_offers
   where application_id = p_application and status = 'accepted'
   order by version desc limit 1;
  if not found then
    raise exception 'Only a candidate with an accepted offer can be converted'
      using errcode = '22000';
  end if;

  select * into v_cand from public.candidates where id = v_app.candidate_id;

  insert into public.employees (
    id, company_id, record_status, first_name, surname, gender, date_of_birth,
    nationality, personal_email, phone, employment_type, employment_status,
    original_hire_date, current_start_date, created_by
  ) values (
    v_employee, v_app.company_id, 'draft', v_cand.first_name, v_cand.surname,
    coalesce(v_cand.gender, 'unspecified'), v_cand.date_of_birth,
    v_cand.nationality, v_cand.email, v_cand.phone,
    v_offer.employment_type, 'probation',
    v_offer.proposed_start_date, v_offer.proposed_start_date, auth.uid()
  );

  update public.applications
     set status = 'hired', converted_employee_id = v_employee
   where id = p_application;

  update public.vacancies
     set filled_count = filled_count + 1,
         status = case when filled_count + 1 >= headcount then 'filled' else status end
   where id = v_app.vacancy_id;

  -- The candidate is now a person we employ; link the records rather than
  -- keeping two disconnected identities.
  update public.candidates
     set employee_id = v_employee, is_internal = true
   where id = v_cand.id;

  perform app.write_audit(
    'convert', 'application', p_application, v_app.company_id, null,
    jsonb_build_object('employee_id', v_employee, 'vacancy_id', v_app.vacancy_id),
    'Candidate converted to employee record');

  return v_employee;
end;
$$;

comment on function public.convert_candidate_to_employee(uuid) is
  'Creates a draft employee record from an accepted offer, links the records, and fills the vacancy. Requires employees.create.';
