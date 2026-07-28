-- =============================================================================
-- Phase 6 / Migration 54: disciplinary cases, investigations, hearings,
-- sanctions, warnings with expiry, and appeals (REL-001)
-- =============================================================================
--
-- A disciplinary record can end someone's employment, so the process controls
-- are the point of this file, not decoration on top of it:
--
--   * The employee must be told the allegation before a hearing is held.
--   * A sanction cannot be imposed without a hearing the employee could attend
--     (or a recorded decision that they declined to).
--   * The investigator cannot be the person who decides the outcome.
--   * The decision-maker cannot hear the appeal against their own decision.
--   * A warning that has expired stops counting towards escalation.
--   * The case record is append-only where it matters: allegations, hearing
--     minutes and decisions cannot be quietly rewritten afterwards.

create table public.disciplinary_cases (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  reference      text,
  employee_id    uuid not null references public.employees (id) on delete cascade,
  category       text not null default 'conduct'
                 check (category in
                   ('conduct','performance','attendance','safety','dishonesty',
                    'harassment','substance','other')),
  severity       text not null default 'minor'
                 check (severity in ('minor','serious','gross')),
  summary        text not null,
  reported_by    uuid references auth.users (id),
  reported_on    date not null default current_date,
  incident_date  date,
  status         text not null default 'open'
                 check (status in
                   ('open','under_investigation','awaiting_hearing','heard',
                    'decided','appealed','closed','withdrawn')),
  -- Roles in the process, kept apart deliberately.
  investigator_employee_id uuid references public.employees (id),
  chair_employee_id        uuid references public.employees (id),
  hr_adviser_employee_id   uuid references public.employees (id),
  suspension_start   date,
  suspension_end     date,
  suspension_is_paid boolean,
  outcome_summary text,
  closed_at      timestamptz,
  closed_by      uuid references auth.users (id),
  withdrawn_reason text,
  created_by     uuid references auth.users (id),
  updated_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_disciplinary_cases_employee
  on public.disciplinary_cases (employee_id, status);
create index idx_disciplinary_cases_company
  on public.disciplinary_cases (company_id, status);

create trigger trg_disciplinary_cases_updated
  before update on public.disciplinary_cases
  for each row execute function app.set_updated_at();

-- The investigator and the chair must be different people, and neither may be
-- the employee facing the case.
create or replace function app.guard_disciplinary_roles()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.investigator_employee_id is not null
     and new.investigator_employee_id = new.employee_id then
    raise exception 'An employee cannot investigate their own case'
      using errcode = '22000';
  end if;
  if new.chair_employee_id is not null
     and new.chair_employee_id = new.employee_id then
    raise exception 'An employee cannot chair their own hearing'
      using errcode = '22000';
  end if;
  if new.investigator_employee_id is not null
     and new.chair_employee_id is not null
     and new.investigator_employee_id = new.chair_employee_id then
    raise exception 'The investigator cannot also chair the hearing that decides the case'
      using errcode = '22000';
  end if;
  return new;
end;
$$;

create trigger trg_disciplinary_cases_roles
  before insert or update on public.disciplinary_cases
  for each row execute function app.guard_disciplinary_roles();

-- ---------------------------------------------------------------------------
-- Allegations — what the employee is answering
-- ---------------------------------------------------------------------------
create table public.disciplinary_allegations (
  id          uuid primary key default gen_random_uuid(),
  case_id     uuid not null references public.disciplinary_cases (id) on delete cascade,
  allegation  text not null,
  policy_version_id uuid references public.policy_versions (id),
  policy_clause text,
  detail      text,
  -- Was the employee actually told, and when?
  notified_at timestamptz,
  notified_method text,
  employee_response text,
  responded_at timestamptz,
  finding     text check (finding in ('upheld','not_upheld','partially_upheld','withdrawn')),
  finding_reason text,
  sort_order  integer not null default 100,
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index idx_disciplinary_allegations_case
  on public.disciplinary_allegations (case_id, sort_order);

create trigger trg_disciplinary_allegations_updated
  before update on public.disciplinary_allegations
  for each row execute function app.set_updated_at();

-- Once a finding is recorded the allegation text is fixed: an employee must be
-- able to see exactly what they answered.
create or replace function app.guard_decided_allegation()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if old.finding is not null
     and (new.allegation is distinct from old.allegation
          or new.detail is distinct from old.detail
          or new.employee_response is distinct from old.employee_response) then
    raise exception 'This allegation has been determined — its wording and the employee''s response cannot be changed.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_disciplinary_allegations_decided
  before update on public.disciplinary_allegations
  for each row execute function app.guard_decided_allegation();

-- ---------------------------------------------------------------------------
-- Investigation
-- ---------------------------------------------------------------------------
create table public.disciplinary_investigations (
  id            uuid primary key default gen_random_uuid(),
  case_id       uuid not null references public.disciplinary_cases (id) on delete cascade,
  investigator_employee_id uuid references public.employees (id),
  started_on    date not null default current_date,
  completed_on  date,
  terms_of_reference text,
  findings      text,
  recommendation text check (recommendation in
                  ('no_action','informal_action','formal_hearing','further_investigation')),
  report_document_id uuid references public.documents (id),
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_disciplinary_investigations_case
  on public.disciplinary_investigations (case_id);

create trigger trg_disciplinary_investigations_updated
  before update on public.disciplinary_investigations
  for each row execute function app.set_updated_at();

create table public.investigation_evidence (
  id            uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.disciplinary_investigations (id) on delete cascade,
  evidence_type text not null default 'statement'
                check (evidence_type in
                  ('statement','document','cctv','system_log','physical','photo','other')),
  title         text not null,
  detail        text,
  -- A witness may be a colleague or someone outside the business.
  witness_employee_id uuid references public.employees (id),
  witness_name  text,
  collected_on  date not null default current_date,
  document_id   uuid references public.documents (id),
  -- Some statements are given in confidence; the flag is honoured when the
  -- pack is disclosed to the employee.
  is_confidential boolean not null default false,
  confidentiality_reason text,
  collected_by  uuid references auth.users (id),
  created_at    timestamptz not null default now()
);

create index idx_investigation_evidence_investigation
  on public.investigation_evidence (investigation_id);

create trigger trg_investigation_evidence_immutable
  before update or delete on public.investigation_evidence
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Hearings
-- ---------------------------------------------------------------------------
create table public.disciplinary_hearings (
  id            uuid primary key default gen_random_uuid(),
  case_id       uuid not null references public.disciplinary_cases (id) on delete cascade,
  hearing_number integer not null default 1,
  scheduled_for timestamptz not null,
  location      text,
  chair_employee_id uuid references public.employees (id),
  hr_present_employee_id uuid references public.employees (id),
  -- The right to be accompanied is part of a fair hearing, so it is recorded.
  employee_notified_at timestamptz,
  notice_document_id uuid references public.documents (id),
  companion_offered boolean not null default true,
  companion_name text,
  employee_attended boolean,
  non_attendance_reason text,
  proceeded_in_absence boolean not null default false,
  absence_justification text,
  minutes       text,
  minutes_document_id uuid references public.documents (id),
  status        text not null default 'scheduled'
                check (status in
                  ('scheduled','held','adjourned','cancelled','postponed')),
  adjourned_reason text,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (case_id, hearing_number)
);

create index idx_disciplinary_hearings_case
  on public.disciplinary_hearings (case_id, scheduled_for);

create trigger trg_disciplinary_hearings_updated
  before update on public.disciplinary_hearings
  for each row execute function app.set_updated_at();

-- A hearing cannot be held before the employee has been told the allegations,
-- and proceeding without them must be justified in writing.
create or replace function app.guard_hearing_fairness()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_unnotified int;
begin
  if new.status <> 'held' or old.status = 'held' then
    return new;
  end if;

  select count(*) into v_unnotified
  from public.disciplinary_allegations
  where case_id = new.case_id and notified_at is null;

  if v_unnotified > 0 then
    raise exception
      '% allegation(s) have not been put to the employee. A hearing cannot be held on an allegation they have not seen.',
      v_unnotified using errcode = '22000';
  end if;

  if new.employee_notified_at is null then
    raise exception 'Record when the employee was given notice of this hearing before marking it held.'
      using errcode = '22000';
  end if;

  if coalesce(new.employee_attended, false) = false
     and not new.proceeded_in_absence then
    raise exception 'The employee did not attend. Either record an adjournment, or set proceeded_in_absence with a justification.'
      using errcode = '22000';
  end if;

  if new.proceeded_in_absence
     and coalesce(length(trim(new.absence_justification)), 0) < 10 then
    raise exception 'Proceeding in the employee''s absence must be justified in writing.'
      using errcode = '22000';
  end if;

  return new;
end;
$$;

create trigger trg_disciplinary_hearings_fairness
  before update on public.disciplinary_hearings
  for each row execute function app.guard_hearing_fairness();

-- Minutes of a held hearing are a record of what happened.
create or replace function app.guard_held_hearing()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if old.status = 'held'
     and (new.minutes is distinct from old.minutes
          or new.scheduled_for is distinct from old.scheduled_for
          or new.chair_employee_id is distinct from old.chair_employee_id) then
    raise exception 'This hearing has been held — its minutes and record cannot be rewritten.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_disciplinary_hearings_held_guard
  before update on public.disciplinary_hearings
  for each row execute function app.guard_held_hearing();

-- ---------------------------------------------------------------------------
-- Sanctions and warnings, with expiry
-- ---------------------------------------------------------------------------
create table public.sanction_types (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  code          text not null,
  name          text not null,
  description   text,
  -- How long this sanction stays "live" for escalation purposes. Configuration,
  -- because it varies by jurisdiction and agreement.
  default_validity_months integer,
  severity_rank integer not null default 1,
  ends_employment boolean not null default false,
  requires_hearing boolean not null default true,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index uq_sanction_types_scope_code
  on public.sanction_types
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_sanction_types_updated
  before update on public.sanction_types
  for each row execute function app.set_updated_at();

create table public.disciplinary_sanctions (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  case_id       uuid not null references public.disciplinary_cases (id) on delete cascade,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  sanction_type_id uuid not null references public.sanction_types (id),
  hearing_id    uuid references public.disciplinary_hearings (id),
  issued_on     date not null default current_date,
  effective_from date not null default current_date,
  expires_on    date,
  reason        text not null,
  decided_by_employee_id uuid references public.employees (id),
  decided_by    uuid references auth.users (id),
  document_id   uuid references public.documents (id),
  employee_acknowledged_at timestamptz,
  status        text not null default 'active'
                check (status in ('active','expired','revoked','superseded_on_appeal')),
  revoked_reason text,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (expires_on is null or expires_on >= effective_from)
);

create index idx_disciplinary_sanctions_employee
  on public.disciplinary_sanctions (employee_id, status);
create index idx_disciplinary_sanctions_expiry
  on public.disciplinary_sanctions (expires_on) where expires_on is not null;

create trigger trg_disciplinary_sanctions_updated
  before update on public.disciplinary_sanctions
  for each row execute function app.set_updated_at();

-- A sanction requires a hearing the employee could answer, and the person who
-- decides it cannot be the one who investigated.
create or replace function app.guard_sanction()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_case public.disciplinary_cases;
  v_type public.sanction_types;
  v_heard int;
begin
  select * into v_case from public.disciplinary_cases where id = new.case_id;
  select * into v_type from public.sanction_types where id = new.sanction_type_id;

  if v_type.requires_hearing then
    select count(*) into v_heard
    from public.disciplinary_hearings
    where case_id = new.case_id and status = 'held';

    if v_heard = 0 then
      raise exception
        'A % cannot be imposed without a hearing the employee had the chance to answer.',
        lower(v_type.name) using errcode = '22000';
    end if;
  end if;

  if new.decided_by_employee_id is not null
     and v_case.investigator_employee_id is not null
     and new.decided_by_employee_id = v_case.investigator_employee_id then
    raise exception 'The person who investigated the case cannot decide its outcome'
      using errcode = '42501';
  end if;

  -- Default the expiry from the sanction type when none was given.
  if new.expires_on is null and v_type.default_validity_months is not null then
    new.expires_on := new.effective_from
                      + (v_type.default_validity_months || ' months')::interval;
  end if;

  return new;
end;
$$;

create trigger trg_disciplinary_sanctions_guard
  before insert on public.disciplinary_sanctions
  for each row execute function app.guard_sanction();

-- ---------------------------------------------------------------------------
-- Live sanctions: an expired warning stops counting
-- ---------------------------------------------------------------------------
create or replace function public.live_sanctions(p_employee uuid)
returns table (
  sanction_id   uuid,
  sanction_name text,
  severity_rank integer,
  issued_on     date,
  expires_on    date,
  days_remaining integer
)
language sql
stable
security invoker
as $$
  select
    s.id, t.name, t.severity_rank, s.issued_on, s.expires_on,
    case when s.expires_on is null then null
         else (s.expires_on - current_date) end
  from public.disciplinary_sanctions s
  join public.sanction_types t on t.id = s.sanction_type_id
  where s.employee_id = p_employee
    and s.status = 'active'
    and s.effective_from <= current_date
    and (s.expires_on is null or s.expires_on >= current_date)
  order by t.severity_rank desc, s.issued_on desc;
$$;

comment on function public.live_sanctions(uuid) is
  'REL-001: sanctions still in force for an employee. An expired warning is excluded, so it cannot be counted towards escalation.';

-- ---------------------------------------------------------------------------
-- Appeals — heard by someone other than the original decision-maker
-- ---------------------------------------------------------------------------
create table public.disciplinary_appeals (
  id            uuid primary key default gen_random_uuid(),
  case_id       uuid not null references public.disciplinary_cases (id) on delete cascade,
  sanction_id   uuid references public.disciplinary_sanctions (id),
  lodged_on     date not null default current_date,
  grounds       text not null,
  lodged_by     uuid references auth.users (id),
  hearing_date  timestamptz,
  chair_employee_id uuid references public.employees (id),
  status        text not null default 'lodged'
                check (status in
                  ('lodged','scheduled','heard','upheld','partially_upheld',
                   'dismissed','withdrawn','out_of_time')),
  outcome       text,
  outcome_reason text,
  decided_at    timestamptz,
  decided_by    uuid references auth.users (id),
  document_id   uuid references public.documents (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_disciplinary_appeals_case on public.disciplinary_appeals (case_id);

create trigger trg_disciplinary_appeals_updated
  before update on public.disciplinary_appeals
  for each row execute function app.set_updated_at();

-- The chair of an appeal cannot be the person whose decision is appealed.
create or replace function app.guard_appeal_chair()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_decider uuid;
  v_case_employee uuid;
begin
  if new.chair_employee_id is null then
    return new;
  end if;

  select employee_id into v_case_employee
  from public.disciplinary_cases where id = new.case_id;

  if new.chair_employee_id = v_case_employee then
    raise exception 'An employee cannot chair the appeal against their own sanction'
      using errcode = '22000';
  end if;

  if new.sanction_id is not null then
    select decided_by_employee_id into v_decider
    from public.disciplinary_sanctions where id = new.sanction_id;

    if v_decider is not null and v_decider = new.chair_employee_id then
      raise exception 'An appeal cannot be heard by the person who made the decision being appealed'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_disciplinary_appeals_chair
  before insert or update on public.disciplinary_appeals
  for each row execute function app.guard_appeal_chair();

-- Upholding an appeal removes the sanction rather than hiding it.
create or replace function public.decide_disciplinary_appeal(
  p_appeal  uuid,
  p_outcome text,          -- 'upheld' | 'partially_upheld' | 'dismissed'
  p_reason  text
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_appeal public.disciplinary_appeals;
  v_case   public.disciplinary_cases;
begin
  select * into v_appeal from public.disciplinary_appeals where id = p_appeal;
  if not found then
    raise exception 'Appeal not found' using errcode = '22000';
  end if;

  select * into v_case from public.disciplinary_cases where id = v_appeal.case_id;

  if not app.has_permission_in_company('discipline.manage', v_case.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if coalesce(length(trim(p_reason)), 0) < 10 then
    raise exception 'An appeal decision must record its reasoning' using errcode = '22000';
  end if;

  if p_outcome not in ('upheld','partially_upheld','dismissed') then
    raise exception 'Unknown outcome %', p_outcome using errcode = '22000';
  end if;

  update public.disciplinary_appeals
     set status = p_outcome, outcome = p_outcome, outcome_reason = p_reason,
         decided_at = now(), decided_by = auth.uid()
   where id = p_appeal;

  if p_outcome = 'upheld' and v_appeal.sanction_id is not null then
    update public.disciplinary_sanctions
       set status = 'superseded_on_appeal',
           revoked_reason = 'Appeal upheld: ' || p_reason,
           revoked_at = now()
     where id = v_appeal.sanction_id;
  end if;

  perform app.write_audit(
    'appeal_' || p_outcome, 'disciplinary_appeal', p_appeal, v_case.company_id,
    jsonb_build_object('status', v_appeal.status),
    jsonb_build_object('status', p_outcome, 'case_id', v_appeal.case_id),
    p_reason);

  return p_outcome;
end;
$$;

comment on function public.decide_disciplinary_appeal(uuid, text, text) is
  'Decides an appeal with mandatory reasoning; upholding it supersedes the sanction rather than deleting the record.';

-- ---------------------------------------------------------------------------
-- Expire sanctions that have run their course
-- ---------------------------------------------------------------------------
create or replace function public.expire_disciplinary_sanctions()
returns jsonb
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_expired int;
begin
  update public.disciplinary_sanctions
     set status = 'expired'
   where status = 'active'
     and expires_on is not null
     and expires_on < current_date;
  get diagnostics v_expired = row_count;

  return jsonb_build_object('expired', v_expired);
end;
$$;

comment on function public.expire_disciplinary_sanctions() is
  'Marks sanctions whose validity period has passed as expired so they stop counting towards escalation.';
