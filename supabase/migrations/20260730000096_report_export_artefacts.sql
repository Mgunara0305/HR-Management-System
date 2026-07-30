-- =============================================================================
-- Release candidate / Migration 96: export artefacts and the export queue
-- =============================================================================
--
-- Until now an export was produced and streamed back in the same request. That
-- works for a screenful and fails for a payroll register: the request times
-- out, and the user has no way of knowing whether the file was too big or the
-- system was broken.
--
-- This adds the missing half — a queue, a private artefact store, and an
-- expiry — with three properties that matter more than the convenience.
--
-- **The file is not the authorisation.** A rendered export sits in a private
-- bucket under a random path. Knowing the path grants nothing; every download
-- goes through a check that the job belongs to the person asking, and only then
-- is a short-lived signed URL minted. A path has never been a permission in
-- this system and is not becoming one here.
--
-- **The file expires.** An export is a snapshot of what somebody could read on
-- the morning they asked. Left lying around it becomes a copy of last quarter's
-- salaries that outlives the access rights of the person who made it. Artefacts
-- carry an expiry, and the sweeper deletes the bytes rather than just hiding
-- the row.
--
-- **A queued export is still an export.** The append-only log in
-- `report_exports` records the artefact when it completes, so "what left the
-- system" remains one question with one answer whether the file was streamed
-- inline, produced by a background job, or delivered on a schedule.

-- ---------------------------------------------------------------------------
-- The artefact bucket
-- ---------------------------------------------------------------------------
-- Private, like employee-documents. There is no client policy on it at all:
-- the anon and authenticated roles cannot list, read or write. Every byte
-- moves through the service role after an application-side check.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'report-exports', 'report-exports', false, 104857600,
  array[
    'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/pdf'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- The queue
-- ---------------------------------------------------------------------------
create table public.report_export_jobs (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid references public.companies (id),
  report_id      uuid references public.report_definitions (id),
  report_code    text not null,
  format         text not null check (format in ('csv','xlsx','pdf')),
  parameters     jsonb not null default '{}'::jsonb,

  -- Who the export is *for*. The renderer runs the report as this person, so
  -- the rows in the file are the rows they were entitled to — never the
  -- scheduler's, which would be a company-wide leak dressed up as a delivery.
  requested_by   uuid not null references auth.users (id),
  requested_at   timestamptz not null default now(),

  status         text not null default 'queued'
                 check (status in ('queued','running','succeeded','failed','expired')),
  attempts       integer not null default 0,
  max_attempts   integer not null default 3,
  started_at     timestamptz,
  finished_at    timestamptz,

  row_count      integer,
  byte_size      bigint,
  storage_path   text,
  -- Set when the artefact is written, not when the job is queued: a job that
  -- sat in the queue for an hour should still give its owner the full window.
  expires_at     timestamptz,
  downloaded_at  timestamptz,
  download_count integer not null default 0,

  error          text,

  -- Scheduled delivery. Null for an interactive export.
  schedule_id    uuid references public.report_schedules (id) on delete set null,
  -- The idempotency key for a scheduled run: schedule, period, format and
  -- recipient. A retry after a partial failure finds the existing row instead
  -- of rendering and delivering somebody's payroll report a second time.
  idempotency_key text,

  export_id      uuid references public.report_exports (id),

  constraint report_export_jobs_idempotent unique (idempotency_key)
);

comment on table public.report_export_jobs is
  'Queue and ledger for report exports. The file is rendered as `requested_by`, so it contains what that person could read and nothing else. Artefacts expire and are swept.';

comment on column public.report_export_jobs.idempotency_key is
  'Unique per (schedule, period, format, recipient). A retried scheduled delivery reuses the row rather than sending a second copy.';

create index idx_report_export_jobs_owner
  on public.report_export_jobs (requested_by, requested_at desc);
create index idx_report_export_jobs_pending
  on public.report_export_jobs (status, requested_at)
  where status in ('queued','running');
create index idx_report_export_jobs_sweep
  on public.report_export_jobs (expires_at)
  where storage_path is not null and status = 'succeeded';

-- ---------------------------------------------------------------------------
-- Artefact columns on the export log
-- ---------------------------------------------------------------------------
alter table public.report_exports
  add column if not exists job_id       uuid references public.report_export_jobs (id),
  add column if not exists storage_path text,
  add column if not exists byte_size    bigint,
  add column if not exists expires_at   timestamptz;

comment on column public.report_exports.storage_path is
  'Where the artefact was written. Retained after the object is swept so the log still records that a file existed and when it was removed.';

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.report_export_jobs enable row level security;
alter table public.report_export_jobs force row level security;

-- You see your own exports. Not your team's, not your company's — an export
-- job row carries the report code and parameters, which for something like
-- `disciplinary_cases_by_outcome` is itself disclosive.
create policy report_export_jobs_own_select on public.report_export_jobs
  for select to authenticated
  using (requested_by = auth.uid());

-- Everything off first, then exactly what is needed back on.
--
-- Revoking only insert/update/delete is not enough, and this table proved it.
-- Supabase's default privileges grant ALL on every newly created table in
-- `public` to `anon` and `authenticated` — which includes TRUNCATE, TRIGGER
-- and REFERENCES. Migration 82 stripped those from every table that existed at
-- the time; it cannot strip them from a table created afterwards. So each new
-- table has to do it for itself, and this one arrived with `anon` holding
-- TRUNCATE on it. RLS does not restrain TRUNCATE.
revoke all on public.report_export_jobs from anon, authenticated;

-- Queuing goes through `request_report_export`, which checks the permission on
-- the report first. A hand-crafted row naming a report you cannot run would
-- otherwise be picked up and rendered by the worker under your identity, so
-- there is no direct insert.
grant select on public.report_export_jobs to authenticated;

-- ---------------------------------------------------------------------------
-- Queuing an export
-- ---------------------------------------------------------------------------
--
-- The permission is checked here, before anything is read and before the job
-- exists. A job that should not have been queued never reaches the worker.
create or replace function public.request_report_export(
  p_report_code text,
  p_company     uuid,
  p_format      text,
  p_parameters  jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_report public.report_definitions;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select * into v_report from public.report_definitions
   where code = p_report_code and not is_archived;
  if v_report.id is null then
    raise exception 'No such report' using errcode = 'P0002';
  end if;

  if p_format not in ('csv','xlsx','pdf') then
    raise exception 'Unsupported format' using errcode = '22023';
  end if;

  -- Before data retrieval, not after. The worker re-runs the report under the
  -- requester's own RLS, so this is belt and braces — but a queue that accepts
  -- work it should refuse is a queue that will eventually be drained by
  -- something less careful.
  if not app.has_permission_in_company(v_report.required_permission, p_company) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  insert into public.report_export_jobs (
    company_id, report_id, report_code, format, parameters, requested_by
  ) values (
    p_company, v_report.id, v_report.code, p_format,
    coalesce(p_parameters, '{}'::jsonb), auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.request_report_export(text, uuid, text, jsonb) is
  'Queues an export after checking the caller holds the report''s permission in the company. Returns the job id.';

revoke all on function public.request_report_export(text, uuid, text, jsonb) from public, anon;
grant execute on function public.request_report_export(text, uuid, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Claiming work
-- ---------------------------------------------------------------------------
--
-- `for update skip locked` so two workers running at once take different jobs
-- rather than both rendering the same payroll register.
create or replace function public.claim_export_jobs(p_limit integer default 5)
returns setof public.report_export_jobs
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  return query
  with claimed as (
    select j.id
    from public.report_export_jobs j
    where j.status = 'queued'
      and j.attempts < j.max_attempts
    order by j.requested_at
    for update skip locked
    limit greatest(p_limit, 1)
  )
  update public.report_export_jobs j
     set status = 'running',
         attempts = j.attempts + 1,
         started_at = now()
    from claimed
   where j.id = claimed.id
  returning j.*;
end;
$$;

revoke all on function public.claim_export_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_export_jobs(integer) to service_role;

-- ---------------------------------------------------------------------------
-- Completing a job
-- ---------------------------------------------------------------------------
--
-- Writes the artefact details onto the job and the export record into the
-- append-only log in one transaction. `record_report_export` cannot be reused
-- here: it asks about `auth.uid()`, and the worker is the scheduler, not the
-- person the export is for.
create or replace function public.complete_export_job(
  p_job          uuid,
  p_storage_path text,
  p_row_count    integer,
  p_byte_size    bigint,
  p_ttl_seconds  integer default 86400
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_job public.report_export_jobs;
  v_export_id uuid := gen_random_uuid();
  v_expires timestamptz := now() + make_interval(secs => greatest(p_ttl_seconds, 60));
  v_category text;
begin
  select * into v_job from public.report_export_jobs where id = p_job;
  if v_job.id is null then
    raise exception 'No such export job' using errcode = 'P0002';
  end if;

  select data_category into v_category
    from public.report_definitions where id = v_job.report_id;

  insert into public.report_exports (
    id, company_id, report_id, report_code, exported_by, format,
    parameters, row_count, data_category, delivery, schedule_id,
    job_id, storage_path, byte_size, expires_at
  ) values (
    v_export_id, v_job.company_id, v_job.report_id, v_job.report_code,
    v_job.requested_by, v_job.format, v_job.parameters, p_row_count,
    v_category,
    case when v_job.schedule_id is null then 'download' else 'scheduled' end,
    v_job.schedule_id, v_job.id, p_storage_path, p_byte_size, v_expires
  );

  update public.report_export_jobs set
    status = 'succeeded',
    finished_at = now(),
    row_count = p_row_count,
    byte_size = p_byte_size,
    storage_path = p_storage_path,
    expires_at = v_expires,
    export_id = v_export_id,
    error = null
  where id = p_job;

  perform app.write_audit(
    'export', 'report', v_export_id, v_job.company_id, null,
    jsonb_build_object(
      'report', v_job.report_code,
      'format', v_job.format,
      'rows', p_row_count,
      'bytes', p_byte_size,
      'delivery', case when v_job.schedule_id is null then 'download' else 'scheduled' end,
      'expires_at', v_expires));

  return v_export_id;
end;
$$;

revoke all on function public.complete_export_job(uuid, text, integer, bigint, integer)
  from public, anon, authenticated;
grant execute on function public.complete_export_job(uuid, text, integer, bigint, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Failing a job
-- ---------------------------------------------------------------------------
--
-- Back to `queued` while attempts remain, so a transient failure retries; to
-- `failed` once they are exhausted, so a broken report stops consuming the
-- worker. The error is kept on the job for the owner to see — a job that
-- silently disappears is worse than one that says it failed.
create or replace function public.fail_export_job(p_job uuid, p_error text)
returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_job public.report_export_jobs;
  v_status text;
begin
  select * into v_job from public.report_export_jobs where id = p_job;
  if v_job.id is null then
    raise exception 'No such export job' using errcode = 'P0002';
  end if;

  v_status := case when v_job.attempts >= v_job.max_attempts
                   then 'failed' else 'queued' end;

  update public.report_export_jobs set
    status = v_status,
    finished_at = case when v_status = 'failed' then now() else null end,
    -- Truncated deliberately. A driver error can carry a fragment of the row
    -- that broke it, and this column is readable by the requester.
    error = left(coalesce(p_error, 'unknown'), 500)
  where id = p_job;

  return v_status;
end;
$$;

revoke all on function public.fail_export_job(uuid, text) from public, anon, authenticated;
grant execute on function public.fail_export_job(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Sweeping expired artefacts
-- ---------------------------------------------------------------------------
--
-- Returns the paths whose bytes should now be deleted. The caller does the
-- storage delete, because Postgres cannot; marking the row first means a
-- crash between the two leaves an orphaned object rather than a live artefact
-- the register believes is gone.
create or replace function public.expire_export_artefacts(p_limit integer default 500)
returns table (id uuid, storage_path text)
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  return query
  update public.report_export_jobs j
     set status = 'expired'
   where j.id in (
     select k.id from public.report_export_jobs k
      where k.status = 'succeeded'
        and k.storage_path is not null
        and k.expires_at < now()
      order by k.expires_at
      limit greatest(p_limit, 1)
   )
  returning j.id, j.storage_path;
end;
$$;

revoke all on function public.expire_export_artefacts(integer) from public, anon, authenticated;
grant execute on function public.expire_export_artefacts(integer) to service_role;

-- ---------------------------------------------------------------------------
-- Recording a download
-- ---------------------------------------------------------------------------
--
-- A signed URL is minted per download rather than stored, so this is the only
-- record that the file was actually fetched — and it is the difference between
-- "an export was produced" and "an export was taken".
create or replace function public.record_export_download(p_job uuid)
returns void
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare v_job public.report_export_jobs;
begin
  select * into v_job from public.report_export_jobs where id = p_job;
  if v_job.id is null or v_job.requested_by <> auth.uid() then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  update public.report_export_jobs
     set downloaded_at = now(),
         download_count = download_count + 1
   where id = p_job;

  perform app.write_audit(
    'download', 'report_export', v_job.export_id, v_job.company_id, null,
    jsonb_build_object('report', v_job.report_code, 'format', v_job.format));
end;
$$;

revoke all on function public.record_export_download(uuid) from public, anon;
grant execute on function public.record_export_download(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
do $$
declare v_public boolean;
begin
  select b.public into v_public from storage.buckets b where b.id = 'report-exports';
  if v_public is null then
    raise exception 'report-exports bucket was not created';
  end if;
  if v_public then
    raise exception 'report-exports bucket is public; rendered exports would be readable by anyone with the URL';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and qual like '%report-exports%'
  ) then
    raise exception 'A storage policy exposes report-exports to client roles; downloads must go through the application';
  end if;
end $$;
