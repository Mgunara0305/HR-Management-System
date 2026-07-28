-- =============================================================================
-- Phase 6 / Migration 55: grievances, whistleblowing and anonymous reports
-- (REL-002)
-- =============================================================================
--
-- Anonymity here has to be real, not a display setting. An anonymous report
-- stores **no link to the reporter at all** — no employee id, no profile id, no
-- created_by. There is nothing in the row for an administrator, a database
-- dump, or a subpoena to resolve back to a person.
--
-- That has a consequence the design has to accept: the reporter cannot log in
-- and see their report, because the system genuinely does not know it is
-- theirs. Instead they receive a reference and a one-time access code; only a
-- bcrypt hash of that code is stored, so possession of the code is the only
-- way to reach the report, and even a full read of the table does not reveal
-- who holds it.
--
-- The person a report is *about* never sees who raised it, whatever their
-- permissions.

-- ---------------------------------------------------------------------------
-- Grievances — raised by a named employee
-- ---------------------------------------------------------------------------
create table public.grievances (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  reference      text,
  raised_by_employee_id uuid not null references public.employees (id) on delete cascade,
  category       text not null default 'other'
                 check (category in
                   ('management','colleague','harassment','discrimination',
                    'bullying','pay','conditions','safety','workload','other')),
  -- Who or what the grievance concerns. Kept separate from the reporter so the
  -- subject's own access can be restricted without hiding it from HR.
  about_employee_id uuid references public.employees (id),
  about_department_id uuid references public.departments (id),
  summary        text not null,
  detail         text,
  desired_outcome text,
  raised_on      date not null default current_date,
  is_confidential boolean not null default true,
  stage          text not null default 'informal'
                 check (stage in ('informal','formal','appeal','closed')),
  status         text not null default 'open'
                 check (status in
                   ('open','acknowledged','under_investigation','meeting_held',
                    'resolved','not_upheld','withdrawn','escalated','closed')),
  acknowledged_at timestamptz,
  handler_employee_id uuid references public.employees (id),
  target_resolution_date date,
  outcome        text,
  outcome_reason text,
  resolved_at    timestamptz,
  resolved_by    uuid references auth.users (id),
  employee_satisfied boolean,
  document_id    uuid references public.documents (id),
  created_by     uuid references auth.users (id),
  updated_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_grievances_raiser on public.grievances (raised_by_employee_id, status);
create index idx_grievances_company on public.grievances (company_id, status);

create trigger trg_grievances_updated
  before update on public.grievances
  for each row execute function app.set_updated_at();

-- The person a grievance is about cannot also be the one handling it.
create or replace function app.guard_grievance_handler()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.handler_employee_id is not null then
    if new.handler_employee_id = new.about_employee_id then
      raise exception 'A grievance cannot be handled by the person it is about'
        using errcode = '42501';
    end if;
    if new.handler_employee_id = new.raised_by_employee_id then
      raise exception 'A grievance cannot be handled by the person who raised it'
        using errcode = '22000';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_grievances_handler
  before insert or update on public.grievances
  for each row execute function app.guard_grievance_handler();

create table public.grievance_meetings (
  id           uuid primary key default gen_random_uuid(),
  grievance_id uuid not null references public.grievances (id) on delete cascade,
  meeting_number integer not null default 1,
  held_at      timestamptz not null,
  location     text,
  chair_employee_id uuid references public.employees (id),
  companion_offered boolean not null default true,
  companion_name text,
  employee_attended boolean,
  notes        text,
  document_id  uuid references public.documents (id),
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  unique (grievance_id, meeting_number)
);

create index idx_grievance_meetings_grievance
  on public.grievance_meetings (grievance_id);

create table public.grievance_actions (
  id           uuid primary key default gen_random_uuid(),
  grievance_id uuid not null references public.grievances (id) on delete cascade,
  action       text not null,
  owner_employee_id uuid references public.employees (id),
  due_date     date,
  completed_on date,
  status       text not null default 'open'
               check (status in ('open','in_progress','completed','cancelled')),
  note         text,
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index idx_grievance_actions_grievance
  on public.grievance_actions (grievance_id, status);

create trigger trg_grievance_actions_updated
  before update on public.grievance_actions
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Whistleblowing reports
--
-- `is_anonymous` reports carry no reporter columns populated at all. The guard
-- below enforces that rather than trusting callers.
-- ---------------------------------------------------------------------------
create table public.whistleblowing_reports (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid references public.companies (id),
  reference      text not null,
  is_anonymous   boolean not null default true,
  -- Populated ONLY when the reporter chose to identify themselves.
  reporter_employee_id uuid references public.employees (id),
  reporter_contact text,
  -- Access for an anonymous reporter: they present the reference plus a code.
  -- Only the hash is stored, so the row cannot be used to find or impersonate
  -- them, and a database read does not yield a working code.
  access_code_hash text,
  category       text not null default 'other'
                 check (category in
                   ('fraud','theft','corruption','safety','environmental',
                    'harassment','discrimination','data_protection',
                    'malpractice','other')),
  summary        text not null,
  detail         text,
  concerns_employee_id uuid references public.employees (id),
  concerns_department_id uuid references public.departments (id),
  received_on    date not null default current_date,
  channel        text not null default 'in_app'
                 check (channel in ('in_app','email','hotline','letter','in_person','other')),
  status         text not null default 'received'
                 check (status in
                   ('received','triaged','under_investigation','substantiated',
                    'unsubstantiated','referred','closed')),
  triage_note    text,
  assigned_to_employee_id uuid references public.employees (id),
  outcome        text,
  outcome_summary text,
  closed_at      timestamptz,
  closed_by      uuid references auth.users (id),
  -- Retaliation against a reporter is the main risk a scheme like this carries.
  retaliation_check_due date,
  retaliation_reported boolean not null default false,
  retaliation_note text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_whistleblowing_status
  on public.whistleblowing_reports (company_id, status);

create trigger trg_whistleblowing_reports_updated
  before update on public.whistleblowing_reports
  for each row execute function app.set_updated_at();

-- Anonymity is structural: nothing identifying may be stored on an anonymous
-- report, and a report cannot be de-anonymised later by filling the columns in.
create or replace function app.guard_report_anonymity()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.is_anonymous then
    if new.reporter_employee_id is not null or new.reporter_contact is not null then
      raise exception 'An anonymous report cannot carry reporter details.'
        using errcode = '22000';
    end if;
  end if;

  if tg_op = 'UPDATE' and old.is_anonymous and not new.is_anonymous then
    raise exception 'An anonymous report cannot be de-anonymised.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger trg_whistleblowing_anonymity
  before insert or update on public.whistleblowing_reports
  for each row execute function app.guard_report_anonymity();

-- Correspondence with an anonymous reporter, in both directions.
create table public.whistleblowing_messages (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.whistleblowing_reports (id) on delete cascade,
  direction   text not null check (direction in ('from_reporter','to_reporter','internal')),
  body        text not null,
  -- Only set for internal notes and replies; a message from an anonymous
  -- reporter has no author, by design.
  author_user_id uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

create index idx_whistleblowing_messages_report
  on public.whistleblowing_messages (report_id, created_at);

create trigger trg_whistleblowing_messages_immutable
  before update or delete on public.whistleblowing_messages
  for each row execute function app.forbid_change();

create or replace function app.guard_reporter_message()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.direction = 'from_reporter' and new.author_user_id is not null then
    if exists (select 1 from public.whistleblowing_reports
               where id = new.report_id and is_anonymous) then
      raise exception 'A message from an anonymous reporter cannot record an author.'
        using errcode = '22000';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_whistleblowing_messages_anonymity
  before insert on public.whistleblowing_messages
  for each row execute function app.guard_reporter_message();

create table public.whistleblowing_investigations (
  id            uuid primary key default gen_random_uuid(),
  report_id     uuid not null references public.whistleblowing_reports (id) on delete cascade,
  investigator_employee_id uuid references public.employees (id),
  is_external   boolean not null default false,
  external_firm text,
  started_on    date not null default current_date,
  completed_on  date,
  terms_of_reference text,
  findings      text,
  recommendation text,
  report_document_id uuid references public.documents (id),
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_whistleblowing_investigations_report
  on public.whistleblowing_investigations (report_id);

create trigger trg_whistleblowing_investigations_updated
  before update on public.whistleblowing_investigations
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Lodging an anonymous report and returning a one-time access code
-- ---------------------------------------------------------------------------
create or replace function public.submit_anonymous_report(
  p_company   uuid,
  p_category  text,
  p_summary   text,
  p_detail    text default null,
  p_channel   text default 'in_app'
) returns jsonb
language plpgsql
security definer
set search_path = public, app, extensions, pg_temp
as $$
declare
  v_id        uuid := gen_random_uuid();
  v_reference text;
  v_code      text;
begin
  if coalesce(length(trim(p_summary)), 0) < 10 then
    raise exception 'Please describe the concern in at least a sentence.'
      using errcode = '22000';
  end if;

  -- A reference the reporter can quote, and a code only they will hold.
  v_reference := 'WB-' || to_char(now(), 'YYYY') || '-' ||
                 upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8));
  v_code := upper(encode(extensions.gen_random_bytes(9), 'base64'));
  v_code := replace(replace(replace(v_code, '/', ''), '+', ''), '=', '');

  insert into public.whistleblowing_reports (
    id, company_id, reference, is_anonymous, access_code_hash,
    category, summary, detail, channel, status
  ) values (
    v_id, p_company, v_reference, true,
    extensions.crypt(v_code, extensions.gen_salt('bf')),
    p_category, p_summary, p_detail, p_channel, 'received'
  );

  -- Deliberately not audited against a user: writing "who submitted report X"
  -- to the audit log would undo the anonymity this function exists to provide.
  perform app.write_audit(
    'submit', 'whistleblowing_report', v_id, p_company, null,
    jsonb_build_object('reference', v_reference, 'category', p_category,
                       'anonymous', true),
    'Anonymous report received');

  -- The code is returned once and never stored in recoverable form.
  return jsonb_build_object('reference', v_reference, 'access_code', v_code);
end;
$$;

comment on function public.submit_anonymous_report(uuid, text, text, text, text) is
  'REL-002: records an anonymous concern with no link to the reporter, returning a reference and a one-time access code whose bcrypt hash alone is stored.';

-- Reaching a report with the reference and code, without logging in as anyone.
create or replace function public.open_anonymous_report(
  p_reference text,
  p_code      text
) returns jsonb
language plpgsql
security definer
set search_path = public, app, extensions, pg_temp
as $$
declare
  v_report public.whistleblowing_reports;
begin
  select * into v_report
  from public.whistleblowing_reports
  where reference = p_reference and is_anonymous;

  if not found or v_report.access_code_hash is null
     or extensions.crypt(p_code, v_report.access_code_hash) <> v_report.access_code_hash then
    -- One message for both cases: distinguishing them would let someone probe
    -- which references exist.
    raise exception 'That reference and code do not match a report.'
      using errcode = '42501';
  end if;

  return jsonb_build_object(
    'reference', v_report.reference,
    'status', v_report.status,
    'received_on', v_report.received_on,
    'category', v_report.category,
    'summary', v_report.summary,
    'outcome_summary', v_report.outcome_summary,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
               'direction', m.direction, 'body', m.body, 'at', m.created_at)
             order by m.created_at)
      from public.whistleblowing_messages m
      where m.report_id = v_report.id
        and m.direction in ('from_reporter','to_reporter')), '[]'::jsonb));
end;
$$;

comment on function public.open_anonymous_report(text, text) is
  'Returns an anonymous report to whoever holds its reference and access code. Internal notes are never included.';

grant execute on function public.open_anonymous_report(text, text) to anon, authenticated;
grant execute on function public.submit_anonymous_report(uuid, text, text, text, text)
  to anon, authenticated;
