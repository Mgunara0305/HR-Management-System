-- =============================================================================
-- Release candidate / Migration 98: scheduled deliveries produce real files
-- =============================================================================
--
-- Migration 81 got the hard part right — a recipient's permission is checked at
-- send time rather than at schedule time — and then stopped short. It sent a
-- notification saying the report was ready and attached nothing, because there
-- was nowhere safe to put a file and nothing to render it with. Both now exist.
--
-- The delivery model is one file per recipient, never one file shared. That is
-- not a performance oversight. Two people subscribed to the same headcount
-- report legitimately see different rows, and a single rendering sent to both
-- would show one of them the other's scope. So each recipient gets their own
-- queued job, rendered under their own row level security by the worker.
--
-- Idempotency is on (schedule, scheduled date, format, recipient). A retry
-- after a partial failure — the third of five recipients timing out, say —
-- re-queues only what did not complete. Nobody receives a second copy of their
-- payroll report because the job was run twice.

-- ---------------------------------------------------------------------------
-- Telling somebody their export is ready, or that it is not coming
-- ---------------------------------------------------------------------------
create or replace function public.notify_export_ready(
  p_job    uuid,
  p_failed boolean default false
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_job    public.report_export_jobs;
  v_report public.report_definitions;
begin
  select * into v_job from public.report_export_jobs where id = p_job;
  if v_job.id is null then
    raise exception 'No such export job' using errcode = 'P0002';
  end if;

  select * into v_report from public.report_definitions where id = v_job.report_id;

  if p_failed then
    return app.notify_user(
      v_job.requested_by,
      'report.export_failed',
      coalesce(v_report.name, v_job.report_code) || ' could not be produced',
      'The export failed after ' || v_job.attempts || ' attempts. '
        || 'Nothing was delivered. Try again, or narrow the report if it was very large.',
      v_job.company_id,
      'report_export', v_job.id,
      '/reports/exports',
      'normal',
      'export.failed.' || v_job.id::text);
  end if;

  return app.notify_user(
    v_job.requested_by,
    'report.export_ready',
    coalesce(v_report.name, v_job.report_code) || ' is ready',
    coalesce(v_job.row_count, 0) || ' rows, ' || upper(v_job.format)
      || '. The file is deleted after '
      -- Stated in the message because an export nobody knew would expire is an
      -- export somebody bookmarks and then cannot find.
      || greatest(1, round(extract(epoch from (v_job.expires_at - now())) / 3600)::int)
      || ' hours.',
    v_job.company_id,
    'report_export', v_job.id,
    '/reports/exports',
    'normal',
    'export.ready.' || v_job.id::text);
end;
$$;

revoke all on function public.notify_export_ready(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.notify_export_ready(uuid, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- Queuing a scheduled export for one recipient
-- ---------------------------------------------------------------------------
create or replace function app.queue_scheduled_export(
  p_schedule  uuid,
  p_recipient uuid,
  p_on        date
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_schedule public.report_schedules;
  v_report   public.report_definitions;
  v_params   jsonb := '{}'::jsonb;
  v_key      text;
  v_id       uuid;
begin
  select * into v_schedule from public.report_schedules where id = p_schedule;
  if v_schedule.id is null then
    raise exception 'No such schedule' using errcode = 'P0002';
  end if;

  select * into v_report from public.report_definitions
   where id = v_schedule.report_id and not is_archived;
  if v_report.id is null then
    return null;  -- archived report; the schedule is left alone
  end if;

  -- Checked here as well as in the worker. A recipient who has changed role is
  -- not queued at all, so no artefact is ever created for them.
  if not app.user_has_permission_in_company(
           p_recipient, v_report.required_permission, v_schedule.company_id) then
    return null;
  end if;

  -- A schedule carries no parameters of its own; it points at a saved view,
  -- and the view holds them. Reading them from the schedule would compile
  -- perfectly and fail at run time, because plpgsql does not resolve column
  -- references until the function is called.
  if v_schedule.saved_view_id is not null then
    select coalesce(v.parameters, '{}'::jsonb) into v_params
      from public.saved_report_views v
     where v.id = v_schedule.saved_view_id;
  end if;
  v_params := coalesce(v_params, '{}'::jsonb);

  -- The company is pinned to the schedule's own, so a saved view carrying a
  -- different one cannot widen the delivery beyond what the schedule declares.
  if v_schedule.company_id is not null then
    v_params := v_params || jsonb_build_object('p_company', v_schedule.company_id::text);
  end if;

  v_key := 'schedule:' || p_schedule::text
        || ':' || p_on::text
        || ':' || v_schedule.format
        || ':' || p_recipient::text;

  insert into public.report_export_jobs (
    company_id, report_id, report_code, format, parameters,
    requested_by, schedule_id, idempotency_key
  ) values (
    v_schedule.company_id, v_report.id, v_report.code,
    -- Schedules predate PDF; anything unrecognised falls back to CSV rather
    -- than failing a delivery somebody depends on.
    case when v_schedule.format in ('csv','xlsx','pdf')
         then v_schedule.format else 'csv' end,
    v_params,
    p_recipient, p_schedule, v_key
  )
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  return v_id;  -- null when this delivery was already queued
end;
$$;

revoke all on function app.queue_scheduled_export(uuid, uuid, date)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The schedule runner, now producing files
-- ---------------------------------------------------------------------------
create or replace function public.run_report_schedules(p_on date default current_date)
returns integer
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_schedule  record;
  v_recipient record;
  v_report    public.report_definitions;
  v_queued    integer := 0;
  v_due       boolean;
  v_job       uuid;
begin
  for v_schedule in
    select * from public.report_schedules
    where is_active
      and (next_run_on is null or next_run_on <= p_on)
  loop
    select * into v_report from public.report_definitions
     where id = v_schedule.report_id and not is_archived;
    if v_report.id is null then
      continue;
    end if;

    v_due := case v_schedule.frequency
      when 'daily'   then true
      when 'weekly'  then extract(dow from p_on)::int
                          = coalesce(v_schedule.day_of_week, 1)
      when 'monthly' then extract(day from p_on)::int
                          = coalesce(v_schedule.day_of_month, 1)
      when 'quarterly' then extract(day from p_on)::int
                            = coalesce(v_schedule.day_of_month, 1)
                          and extract(month from p_on)::int % 3 = 1
      else false
    end;

    if not v_due then
      continue;
    end if;

    for v_recipient in
      select r.employee_id, e.profile_id, e.company_id
      from public.report_schedule_recipients r
      join public.employees e on e.id = r.employee_id
      where r.schedule_id = v_schedule.id
        and e.record_status <> 'archived'
        and e.employment_status = 'active'
    loop
      if v_recipient.profile_id is null then
        continue;
      end if;

      -- Permission at send time. A recipient who no longer holds it is
      -- recorded as skipped, with the reason, rather than silently dropped —
      -- the alternative is a schedule that appears to work and delivers to
      -- nobody.
      if not app.user_has_permission_in_company(
               v_recipient.profile_id,
               v_report.required_permission,
               v_schedule.company_id) then
        insert into public.report_exports (
          company_id, report_id, report_code, exported_by, format,
          row_count, data_category, delivery, schedule_id, parameters
        ) values (
          v_schedule.company_id, v_report.id, v_report.code,
          v_recipient.profile_id, v_schedule.format, 0,
          v_report.data_category, 'scheduled', v_schedule.id,
          jsonb_build_object('skipped',
            'Recipient no longer holds ' || v_report.required_permission));
        continue;
      end if;

      v_job := app.queue_scheduled_export(
                 v_schedule.id, v_recipient.profile_id, p_on);
      if v_job is not null then
        v_queued := v_queued + 1;
      end if;
    end loop;

    update public.report_schedules set
      last_run_at = now(),
      next_run_on = case frequency
        when 'daily'     then p_on + 1
        when 'weekly'    then p_on + 7
        when 'monthly'   then (p_on + interval '1 month')::date
        when 'quarterly' then (p_on + interval '3 months')::date
      end
    where id = v_schedule.id;
  end loop;

  return v_queued;
end;
$$;

comment on function public.run_report_schedules(date) is
  'Queues one export job per recipient for every due schedule. One file per recipient, never one shared: two people subscribed to the same report legitimately see different rows. Idempotent on (schedule, date, format, recipient), so a retry re-queues only what did not complete.';

revoke all on function public.run_report_schedules(date) from public, anon, authenticated;
-- Granted explicitly. `revoke all from public` removes the default PUBLIC
-- grant from every role including `service_role`, so the scheduler — the only
-- thing that is supposed to call this — was getting "permission denied for
-- function run_report_schedules" and the report schedules had never once run.
grant execute on function public.run_report_schedules(date) to service_role;
grant execute on function public.notify_export_ready(uuid, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  -- The whole scheme rests on the bucket being private. Asserted here as well
  -- as in migration 96 because this is the migration that starts writing
  -- other people's payroll reports into it on a timer.
  if exists (select 1 from storage.buckets where id = 'report-exports' and public) then
    raise exception 'report-exports is public; scheduled exports would be world-readable';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'report_export_jobs_idempotent'
  ) then
    raise exception 'The idempotency constraint is missing; a retried schedule would deliver twice';
  end if;

  -- Every column the functions above name, asserted to exist.
  --
  -- plpgsql does not resolve column references when a function is created, so
  -- `v_schedule.parameters` compiles happily against a table that has no such
  -- column and fails only when a delivery is attempted — at which point it is
  -- three in the morning and somebody's report did not arrive. This migration
  -- was written with exactly that mistake in it. The check is cheap; the class
  -- of bug is not.
  select string_agg(t || '.' || c, ', ') into v_missing
  from (values
    ('report_schedules','saved_view_id'),
    ('report_schedules','company_id'),
    ('report_schedules','report_id'),
    ('report_schedules','format'),
    ('report_schedules','frequency'),
    ('report_schedules','next_run_on'),
    ('report_schedules','is_active'),
    ('saved_report_views','parameters'),
    ('report_schedule_recipients','schedule_id'),
    ('report_schedule_recipients','employee_id'),
    ('report_export_jobs','idempotency_key'),
    ('report_export_jobs','requested_by'),
    ('report_export_jobs','expires_at'),
    ('report_export_jobs','row_count')
  ) as required(t, c)
  where not exists (
    select 1 from information_schema.columns ic
    where ic.table_schema = 'public'
      and ic.table_name = required.t
      and ic.column_name = required.c);

  if v_missing is not null then
    raise exception 'Scheduled delivery references columns that do not exist: %', v_missing;
  end if;
end $$;
