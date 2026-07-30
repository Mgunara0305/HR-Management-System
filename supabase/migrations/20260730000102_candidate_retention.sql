-- =============================================================================
-- Release candidate / Migration 102: candidate data retention
-- =============================================================================
--
-- Recruitment accumulates personal data about people who never worked here and
-- have no relationship with the organisation at all. Names, national IDs, dates
-- of birth, addresses, current employers, CVs. Keeping it indefinitely is the
-- default behaviour of every system that does not deliberately do otherwise,
-- and it is the wrong default: Zimbabwe's Data Protection Act requires personal
-- data not be kept longer than necessary, and an unsuccessful applicant from
-- four years ago is not necessary for anything.
--
-- Automated deletion is also the most dangerous thing in this codebase. Payroll
-- can be re-run; a purged candidate cannot be un-purged. So the design is built
-- around the deletions that must NOT happen, and everything else follows.
--
-- **Nothing is deleted without two people.** A run is requested by one person
-- and approved by another, and the database enforces that they are different.
-- The approver sees exactly what will happen before it happens.
--
-- **The preview is frozen, and then ignored.** The approver approves a specific
-- list. At execution, every exemption is re-evaluated from scratch. A legal
-- hold placed in the hour between approval and execution wins, and the record
-- is skipped with the reason recorded. Trusting the frozen list would mean a
-- hold placed at 09:05 does nothing about a purge approved at 09:00.
--
-- **Archive before purge.** The full record is written to an append-only
-- archive first. If the archive write fails the purge does not happen.
--
-- **Anonymise by default, purge only when the policy says so.** Removing a
-- candidate row destroys the recruitment statistics that show whether hiring is
-- fair — how many applied, how the pipeline converted, the gender split.
-- Anonymisation keeps the shape of the history without keeping the person.

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
create table if not exists public.retention_policies (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  record_class  text not null default 'candidate'
                check (record_class in ('candidate')),

  -- Months from the decision point, not from creation. A candidate rejected
  -- last week has a different clock from one rejected three years ago, even if
  -- both records were created on the same day by an import.
  retain_months integer not null check (retain_months between 1 and 240),

  action        text not null default 'anonymise'
                check (action in ('anonymise','purge')),

  -- Why this period. A retention period with no stated basis is a number
  -- somebody guessed, and it is the first thing a regulator asks about.
  legal_basis   text not null,

  -- Authorisation. A retention policy decides that personal data is destroyed;
  -- that is not a configuration setting somebody sets on a Tuesday.
  approved_by_name text not null,
  approved_by_role text not null,
  approved_on   date not null,
  policy_reference text not null,

  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  created_by    uuid references auth.users (id),

  constraint retention_policy_basis_meaningful
    check (length(trim(legal_basis)) >= 20),
  unique (company_id, record_class)
);

comment on table public.retention_policies is
  'How long candidate records are kept and what happens then. Requires a stated legal basis and a named approver: a retention period with neither is a number somebody guessed.';

-- ---------------------------------------------------------------------------
-- Holds
-- ---------------------------------------------------------------------------
--
-- A hold makes a record undeletable. Placing one is cheap and reversible;
-- getting a deletion wrong is neither.
create table if not exists public.retention_holds (
  id            uuid primary key default gen_random_uuid(),
  candidate_id  uuid not null references public.candidates (id) on delete cascade,
  hold_type     text not null
                check (hold_type in
                  ('legal','dispute','investigation','regulatory','other')),
  reason        text not null,
  placed_by     uuid references auth.users (id),
  placed_by_name text not null,
  placed_at     timestamptz not null default now(),

  -- A hold with an end date still holds until that date passes. Null means
  -- until somebody releases it, which is the safer default.
  expires_on    date,
  released_at   timestamptz,
  released_by   uuid references auth.users (id),
  release_reason text,

  constraint retention_hold_reason_meaningful
    check (length(trim(reason)) >= 10)
);

create index if not exists idx_retention_holds_candidate
  on public.retention_holds (candidate_id)
  where released_at is null;

comment on table public.retention_holds is
  'Marks a candidate record as undeletable. Placing a hold is cheap and reversible; an incorrect deletion is neither.';

-- ---------------------------------------------------------------------------
-- Runs
-- ---------------------------------------------------------------------------
create table if not exists public.retention_runs (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  record_class  text not null default 'candidate',

  status        text not null default 'draft'
                check (status in
                  ('draft','pending_approval','approved','executing',
                   'completed','rejected','cancelled')),

  as_of         date not null default current_date,

  requested_by  uuid references auth.users (id),
  requested_by_name text,
  requested_at  timestamptz not null default now(),

  approved_by   uuid references auth.users (id),
  approved_by_name text,
  approved_at   timestamptz,
  approval_note text,

  executed_at   timestamptz,
  -- Counts, filled at execution. `skipped_at_execution` is the interesting one:
  -- it is how many records became exempt between approval and execution.
  eligible_count integer not null default 0,
  exempt_count   integer not null default 0,
  anonymised_count integer not null default 0,
  purged_count   integer not null default 0,
  skipped_at_execution integer not null default 0,

  error         text,
  -- One run per company per day per class. A retry finds the existing run
  -- rather than building a second list of people to delete.
  idempotency_key text unique
);

comment on column public.retention_runs.skipped_at_execution is
  'Records that were approved for deletion and then exempted before it happened — usually a hold placed in between. Every one of these is a deletion that would have been wrong.';

create table if not exists public.retention_run_items (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null references public.retention_runs (id) on delete cascade,
  candidate_id  uuid not null references public.candidates (id) on delete cascade,

  -- What the preview decided.
  decision      text not null check (decision in ('eligible','exempt')),
  exempt_reason text,

  -- What actually happened, filled at execution. Null while the run is a
  -- preview, which is how a dry run stays a dry run.
  outcome       text check (outcome in ('anonymised','purged','skipped','failed')),
  outcome_reason text,
  outcome_at    timestamptz,

  unique (run_id, candidate_id)
);

create index if not exists idx_retention_run_items_run
  on public.retention_run_items (run_id, decision);

-- ---------------------------------------------------------------------------
-- The archive
-- ---------------------------------------------------------------------------
--
-- Written before anything is destroyed. Append-only, and deliberately holds the
-- whole record as JSON rather than a tidy subset: the point of an archive is
-- the question nobody thought to ask yet.
create table if not exists public.retention_archives (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid references public.retention_runs (id),
  candidate_id  uuid not null,
  company_id    uuid,
  record_class  text not null default 'candidate',
  archived_at   timestamptz not null default now(),
  action_taken  text not null check (action_taken in ('anonymise','purge')),
  snapshot      jsonb not null
);

create index if not exists idx_retention_archives_candidate
  on public.retention_archives (candidate_id);

comment on table public.retention_archives is
  'The record as it was, written before anything is destroyed. Append-only. Holds the whole row as JSON because the point of an archive is the question nobody has thought to ask yet.';

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['retention_policies','retention_holds',
                           'retention_runs','retention_run_items',
                           'retention_archives']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- Visible to people who administer recruitment. Deliberately not restricted to
-- the requester: a pending deletion of other people's data is exactly the thing
-- that should be visible to more than one person.
create policy retention_policies_read on public.retention_policies
  for select to authenticated
  using ((select app.has_permission('recruitment.manage')));
create policy retention_holds_read on public.retention_holds
  for select to authenticated
  using ((select app.has_permission('recruitment.manage')));
create policy retention_runs_read on public.retention_runs
  for select to authenticated
  using ((select app.has_permission('recruitment.manage')));
create policy retention_run_items_read on public.retention_run_items
  for select to authenticated
  using ((select app.has_permission('recruitment.manage')));
create policy retention_archives_read on public.retention_archives
  for select to authenticated
  using ((select app.has_permission('recruitment.manage')));

drop trigger if exists trg_retention_archives_immutable on public.retention_archives;
create trigger trg_retention_archives_immutable
  before update or delete on public.retention_archives
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Eligibility
-- ---------------------------------------------------------------------------
--
-- One function, used by the preview, by the approval screen and by the
-- executor. Three copies of this logic that drift apart is how a record gets
-- shown as exempt and then deleted anyway.
--
-- Every branch returns a REASON, not just a boolean, because "why is this
-- person still here" and "why was this person deleted" are both questions
-- somebody will ask.
create or replace function public.candidate_retention_status(
  p_candidate uuid,
  p_as_of     date default current_date
) returns table (eligible boolean, reason text)
language plpgsql
stable
security definer
set search_path = public, app, pg_temp
as $$
declare
  c public.candidates;
  v_policy public.retention_policies;
  v_last_decision date;
  v_open_apps integer;
begin
  select * into c from public.candidates where id = p_candidate;
  if c.id is null then
    return query select false, 'Candidate does not exist'::text;
    return;
  end if;

  -- 1. A hold beats everything, including an expired retention period.
  if exists (
    select 1 from public.retention_holds h
    where h.candidate_id = p_candidate
      and h.released_at is null
      and (h.expires_on is null or h.expires_on >= p_as_of)
  ) then
    return query select false,
      'Under a retention hold'::text;
    return;
  end if;

  -- 2. Hired. They are an employee now; the recruitment record is part of their
  --    employment history and is governed by employee retention, not this.
  if c.employee_id is not null
     or exists (select 1 from public.applications a
                 where a.candidate_id = p_candidate
                   and a.converted_employee_id is not null) then
    return query select false,
      'Candidate was hired; governed by employee retention'::text;
    return;
  end if;

  -- 3. Live in a pipeline somewhere. Deleting somebody mid-process is the most
  --    obviously wrong deletion available.
  select count(*) into v_open_apps
  from public.applications a
  where a.candidate_id = p_candidate
    and a.status in ('active','offered','on_hold');
  if v_open_apps > 0 then
    return query select false,
      ('In active recruitment (' || v_open_apps || ' open application(s))')::text;
    return;
  end if;

  -- 4. Marked do-not-hire. The organisation has to be able to remember this;
  --    deleting it means the same decision gets made again from scratch.
  if c.do_not_hire then
    return query select false,
      'Marked do-not-hire; the decision must remain findable'::text;
    return;
  end if;

  -- 5. An explicit retention date on the record wins over the policy. Set when
  --    a candidate consented to being kept on file for a stated period.
  if c.retention_until is not null and c.retention_until >= p_as_of then
    return query select false,
      ('Retained by consent until ' || c.retention_until)::text;
    return;
  end if;

  -- 6. The policy. No policy means nothing is deleted — the absence of a rule
  --    is not permission to destroy personal data.
  select * into v_policy from public.retention_policies
   where company_id = c.company_id and record_class = 'candidate' and is_active;
  if v_policy.id is null then
    return query select false,
      'No active retention policy for this company'::text;
    return;
  end if;

  -- 7. The clock runs from the last decision, not from record creation. An
  --    import that created every row on one day must not make every candidate
  --    expire on the same day.
  select max(coalesce(a.rejected_at, a.withdrawn_at, a.updated_at))::date
    into v_last_decision
  from public.applications a
  where a.candidate_id = p_candidate;

  v_last_decision := coalesce(v_last_decision, c.updated_at::date, c.created_at::date);

  if v_last_decision + make_interval(months => v_policy.retain_months) > p_as_of then
    return query select false,
      ('Retention period has not expired (until '
       || (v_last_decision + make_interval(months => v_policy.retain_months))::date
       || ')')::text;
    return;
  end if;

  return query select true,
    ('Retention period expired on '
     || (v_last_decision + make_interval(months => v_policy.retain_months))::date
     || '; policy action is ' || v_policy.action)::text;
end;
$$;

comment on function public.candidate_retention_status(uuid, date) is
  'Whether a candidate record may be destroyed, and why or why not. One implementation shared by the preview, the approval screen and the executor — three copies of this that drift apart is how a record is shown as exempt and deleted anyway.';

revoke all on function public.candidate_retention_status(uuid, date) from public, anon;
grant execute on function public.candidate_retention_status(uuid, date)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The dry run
-- ---------------------------------------------------------------------------
create or replace function public.preview_candidate_retention(
  p_company uuid,
  p_as_of   date default current_date
) returns table (
  candidate_id uuid,
  candidate    text,
  eligible     boolean,
  reason       text,
  last_activity date
)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select
    c.id,
    -- Initials only. A preview of who is about to be deleted does not need to
    -- restate their full name and national ID on a screen somebody will
    -- screenshot; the id is there for anybody who needs to look one up.
    left(c.first_name, 1) || '. ' || c.surname,
    s.eligible,
    s.reason,
    greatest(c.updated_at::date, c.created_at::date)
  from public.candidates c
  cross join lateral public.candidate_retention_status(c.id, p_as_of) s
  where c.company_id = p_company
    and app.has_permission_in_company('recruitment.manage', c.company_id)
  order by s.eligible desc, c.surname;
$$;

revoke all on function public.preview_candidate_retention(uuid, date) from public, anon;
grant execute on function public.preview_candidate_retention(uuid, date)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Requesting a run
-- ---------------------------------------------------------------------------
create or replace function public.request_retention_run(
  p_company uuid,
  p_as_of   date default current_date
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_run uuid;
  v_key text;
  v_name text;
  v_eligible integer;
  v_exempt integer;
begin
  if not app.has_permission_in_company('recruitment.manage', p_company) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if not exists (select 1 from public.retention_policies
                  where company_id = p_company and record_class = 'candidate'
                    and is_active) then
    raise exception
      'No active retention policy for this company. Agree and record one before deleting anything.'
      using errcode = '22023';
  end if;

  v_key := 'candidate:' || p_company::text || ':' || p_as_of::text;

  select id into v_run from public.retention_runs where idempotency_key = v_key;
  if v_run is not null then
    return v_run;
  end if;

  select coalesce(full_name, email) into v_name
    from public.profiles where id = auth.uid();

  insert into public.retention_runs
    (company_id, record_class, status, as_of, requested_by, requested_by_name,
     idempotency_key)
  values
    (p_company, 'candidate', 'pending_approval', p_as_of, auth.uid(),
     coalesce(v_name, 'unknown'), v_key)
  returning id into v_run;

  insert into public.retention_run_items (run_id, candidate_id, decision, exempt_reason)
  select v_run, p.candidate_id,
         case when p.eligible then 'eligible' else 'exempt' end,
         case when p.eligible then null else p.reason end
  from public.preview_candidate_retention(p_company, p_as_of) p;

  select count(*) filter (where decision = 'eligible'),
         count(*) filter (where decision = 'exempt')
    into v_eligible, v_exempt
  from public.retention_run_items where run_id = v_run;

  update public.retention_runs
     set eligible_count = v_eligible, exempt_count = v_exempt
   where id = v_run;

  perform app.write_audit(
    'request', 'retention_run', v_run, p_company, null,
    jsonb_build_object('eligible', v_eligible, 'exempt', v_exempt,
                       'as_of', p_as_of));

  return v_run;
end;
$$;

revoke all on function public.request_retention_run(uuid, date) from public, anon;
grant execute on function public.request_retention_run(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Approving a run
-- ---------------------------------------------------------------------------
create or replace function public.approve_retention_run(
  p_run  uuid,
  p_note text default null
) returns void
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  r public.retention_runs;
  v_name text;
begin
  select * into r from public.retention_runs where id = p_run;
  if r.id is null then
    raise exception 'No such retention run' using errcode = 'P0002';
  end if;
  if r.status <> 'pending_approval' then
    raise exception 'Run is %, not pending approval', r.status using errcode = '22023';
  end if;
  if not app.has_permission_in_company('recruitment.manage', r.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  -- The one rule that makes the approval mean anything.
  if r.requested_by = auth.uid() then
    raise exception
      'The person who requested a deletion cannot approve it. A second person must review the list.'
      using errcode = '42501';
  end if;

  select coalesce(full_name, email) into v_name
    from public.profiles where id = auth.uid();

  update public.retention_runs
     set status = 'approved', approved_by = auth.uid(),
         approved_by_name = coalesce(v_name, 'unknown'),
         approved_at = now(), approval_note = p_note
   where id = p_run;

  perform app.write_audit(
    'approve', 'retention_run', p_run, r.company_id, null,
    jsonb_build_object('eligible', r.eligible_count, 'note', p_note));
end;
$$;

revoke all on function public.approve_retention_run(uuid, text) from public, anon;
grant execute on function public.approve_retention_run(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Executing
-- ---------------------------------------------------------------------------
--
-- Service role only: this is the job, not a button. And every exemption is
-- re-evaluated here from scratch rather than trusting what the approver saw.
create or replace function public.execute_retention_run(p_run uuid)
returns table (anonymised integer, purged integer, skipped integer)
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  r          public.retention_runs;
  v_policy   public.retention_policies;
  item       record;
  st         record;
  c          public.candidates;
  v_anon     integer := 0;
  v_purge    integer := 0;
  v_skip     integer := 0;
begin
  select * into r from public.retention_runs where id = p_run;
  if r.id is null then
    raise exception 'No such retention run' using errcode = 'P0002';
  end if;

  -- Idempotent: a completed run does nothing on a second call.
  if r.status = 'completed' then
    return query select r.anonymised_count, r.purged_count, r.skipped_at_execution;
    return;
  end if;
  if r.status <> 'approved' then
    raise exception 'Run is %, not approved', r.status using errcode = '22023';
  end if;

  select * into v_policy from public.retention_policies
   where company_id = r.company_id and record_class = 'candidate' and is_active;
  if v_policy.id is null then
    raise exception 'The retention policy was withdrawn after approval; nothing was deleted'
      using errcode = '22023';
  end if;

  update public.retention_runs set status = 'executing' where id = p_run;

  for item in
    select * from public.retention_run_items
     where run_id = p_run and decision = 'eligible' and outcome is null
  loop
    -- Re-evaluated now, not trusted from the preview. A hold placed in the hour
    -- between approval and execution wins.
    select * into st from public.candidate_retention_status(item.candidate_id, r.as_of);

    if not st.eligible then
      update public.retention_run_items
         set outcome = 'skipped',
             outcome_reason = 'Exempt at execution: ' || st.reason,
             outcome_at = now()
       where id = item.id;
      v_skip := v_skip + 1;
      continue;
    end if;

    select * into c from public.candidates where id = item.candidate_id;
    if c.id is null then
      update public.retention_run_items
         set outcome = 'skipped', outcome_reason = 'Already gone', outcome_at = now()
       where id = item.id;
      v_skip := v_skip + 1;
      continue;
    end if;

    -- Archive first. If this fails the transaction aborts and nothing is
    -- destroyed, which is the whole reason it is first.
    insert into public.retention_archives
      (run_id, candidate_id, company_id, record_class, action_taken, snapshot)
    values
      (p_run, c.id, c.company_id, 'candidate', v_policy.action,
       jsonb_build_object(
         'candidate', to_jsonb(c),
         'applications', coalesce((
           select jsonb_agg(to_jsonb(a))
           from public.applications a where a.candidate_id = c.id), '[]'::jsonb)));

    if v_policy.action = 'anonymise' then
      -- The person goes; the shape of the history stays. Recruitment
      -- statistics — how many applied, how the pipeline converted, the gender
      -- split — are how anybody shows the hiring process was fair, and they
      -- are destroyed by deleting the rows.
      update public.candidates set
        first_name = 'Redacted',
        surname    = 'Candidate ' || right(c.id::text, 8),
        email      = null,
        phone      = null,
        national_id = null,
        date_of_birth = null,
        address    = null,
        current_employer = null,
        current_job_title = null,
        linkedin_url = null,
        notes      = null,
        reference  = null,
        highest_qualification = null,
        referred_by_employee_id = null,
        consent_given = false,
        consent_at = null,
        retention_until = null,
        updated_at = now()
      where id = c.id;

      update public.retention_run_items
         set outcome = 'anonymised', outcome_at = now(),
             outcome_reason = 'Identifying fields cleared; statistics retained'
       where id = item.id;
      v_anon := v_anon + 1;
    else
      delete from public.candidates where id = c.id;
      update public.retention_run_items
         set outcome = 'purged', outcome_at = now(),
             outcome_reason = 'Record removed; archived first'
       where id = item.id;
      v_purge := v_purge + 1;
    end if;
  end loop;

  update public.retention_runs set
    status = 'completed', executed_at = now(),
    anonymised_count = v_anon, purged_count = v_purge,
    skipped_at_execution = v_skip
  where id = p_run;

  perform app.write_audit(
    'execute', 'retention_run', p_run, r.company_id, null,
    jsonb_build_object('anonymised', v_anon, 'purged', v_purge,
                       'skipped_at_execution', v_skip,
                       'approved_by', r.approved_by_name));

  return query select v_anon, v_purge, v_skip;
end;
$$;

comment on function public.execute_retention_run(uuid) is
  'Carries out an approved retention run. Every exemption is re-evaluated at execution rather than trusted from the preview, so a hold placed between approval and execution wins. Archives before destroying. Idempotent.';

revoke all on function public.execute_retention_run(uuid) from public, anon, authenticated;
grant execute on function public.execute_retention_run(uuid) to service_role;

-- The job drains approved runs. Separate from execution so the function above
-- stays testable on one run.
create or replace function public.run_retention_sweep()
returns jsonb
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  r record;
  v_total jsonb := jsonb_build_object('runs', 0, 'anonymised', 0, 'purged', 0, 'skipped', 0);
  v_out record;
begin
  for r in select id from public.retention_runs
            where status = 'approved' order by approved_at
  loop
    select * into v_out from public.execute_retention_run(r.id);
    v_total := jsonb_build_object(
      'runs',       (v_total->>'runs')::int + 1,
      'anonymised', (v_total->>'anonymised')::int + v_out.anonymised,
      'purged',     (v_total->>'purged')::int + v_out.purged,
      'skipped',    (v_total->>'skipped')::int + v_out.skipped);
  end loop;
  return v_total;
end;
$$;

revoke all on function public.run_retention_sweep() from public, anon, authenticated;
grant execute on function public.run_retention_sweep() to service_role;

-- ---------------------------------------------------------------------------
-- Placing and releasing holds
-- ---------------------------------------------------------------------------
create or replace function public.place_retention_hold(
  p_candidate uuid,
  p_type      text,
  p_reason    text,
  p_expires   date default null
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare v_id uuid; v_company uuid; v_name text;
begin
  select company_id into v_company from public.candidates where id = p_candidate;
  if v_company is null then
    raise exception 'No such candidate' using errcode = 'P0002';
  end if;
  if not app.has_permission_in_company('recruitment.manage', v_company) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  select coalesce(full_name, email) into v_name
    from public.profiles where id = auth.uid();

  insert into public.retention_holds
    (candidate_id, hold_type, reason, placed_by, placed_by_name, expires_on)
  values
    (p_candidate, p_type, p_reason, auth.uid(),
     coalesce(v_name, 'unknown'), p_expires)
  returning id into v_id;

  perform app.write_audit('hold', 'candidate', p_candidate, v_company, null,
    jsonb_build_object('hold_type', p_type, 'expires_on', p_expires));

  return v_id;
end;
$$;

revoke all on function public.place_retention_hold(uuid, text, text, date) from public, anon;
grant execute on function public.place_retention_hold(uuid, text, text, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
do $$
declare
  v_bad text;
begin
  -- The executor must be unreachable from a browser: it destroys personal data
  -- and its only legitimate caller is the job.
  if has_function_privilege('authenticated', 'public.execute_retention_run(uuid)', 'execute')
     or has_function_privilege('anon', 'public.execute_retention_run(uuid)', 'execute') then
    raise exception 'execute_retention_run is reachable from a browser';
  end if;

  -- Columns the anonymiser clears, asserted to exist. plpgsql resolves none of
  -- them at creation, and an UPDATE naming a column that was renamed fails at
  -- the moment it is destroying data.
  select string_agg(c, ', ') into v_bad
  from unnest(array['first_name','surname','email','phone','national_id',
                    'date_of_birth','address','current_employer',
                    'current_job_title','linkedin_url','notes','reference',
                    'highest_qualification','referred_by_employee_id',
                    'consent_given','consent_at','retention_until']) as c
  where not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'candidates'
      and column_name = c);

  if v_bad is not null then
    raise exception 'Anonymiser names columns that do not exist on candidates: %', v_bad;
  end if;

  -- And nothing may be deleted without a policy on file.
  if exists (
    select 1 from public.retention_runs r
    where r.status in ('approved','executing')
      and not exists (
        select 1 from public.retention_policies p
        where p.company_id = r.company_id and p.is_active)
  ) then
    raise exception 'An approved retention run exists with no active policy behind it';
  end if;
end $$;
