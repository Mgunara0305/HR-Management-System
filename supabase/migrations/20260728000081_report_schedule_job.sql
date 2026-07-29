-- =============================================================================
-- Phase 8 / Migration 81: running due report schedules
-- =============================================================================
--
-- A scheduled report is the one place in the system where data leaves on a
-- timer rather than because somebody asked for it. That makes two things
-- important.
--
-- First, the recipient's permission is checked **at send time, not at schedule
-- time**. Somebody who could see a report in March may have changed role by
-- June, and a schedule set up months ago must not keep delivering to them. A
-- recipient who no longer holds the permission is skipped and the skip is
-- recorded, rather than the schedule silently continuing or silently dying.
--
-- Second, the delivery is recorded in the same append-only export log as a
-- manual download, marked `scheduled`, so "what left the system and when" is
-- one question with one answer rather than two.
--
-- This function computes and records. It does not attach a file: the actual
-- rendering happens in the application, which can run the report as each
-- recipient. That distinction matters — one file rendered once and sent to
-- several people would leak across their different scopes.

create or replace function public.run_report_schedules(p_on date default current_date)
returns integer
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_schedule record;
  v_recipient record;
  v_report public.report_definitions;
  v_sent integer := 0;
  v_due boolean;
begin
  for v_schedule in
    select * from public.report_schedules
    where is_active
      and (next_run_on is null or next_run_on <= p_on)
  loop
    select * into v_report from public.report_definitions
     where id = v_schedule.report_id and not is_archived;
    if v_report.id is null then
      continue;  -- the report was archived; leave the schedule alone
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
      select r.employee_id, e.profile_id, e.company_id,
             trim(e.first_name || ' ' || e.surname) as name
      from public.report_schedule_recipients r
      join public.employees e on e.id = r.employee_id
      where r.schedule_id = v_schedule.id
        and e.record_status <> 'archived'
        and e.employment_status = 'active'
    loop
      -- Checked now, not when the schedule was created.
      if v_recipient.profile_id is null
         or not app.user_has_permission_in_company(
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
            'Recipient no longer holds ' || v_report.required_permission)
        );
        continue;
      end if;

      perform app.notify_user(
        v_recipient.profile_id,
        'report.scheduled',
        v_report.name || ' is ready',
        'Your scheduled ' || lower(v_schedule.frequency) || ' report is available.',
        v_schedule.company_id,
        'report', v_report.id,
        '/reports/' || v_report.code,
        'normal',
        'report.' || v_schedule.id::text || '.' || p_on::text);

      v_sent := v_sent + 1;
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

  return v_sent;
end;
$$;

comment on function public.run_report_schedules(date) is
  'Runs due report schedules. A recipient''s permission is checked at send time rather than at schedule time, and a recipient who no longer holds it is skipped with the reason recorded in the export log — a schedule set up months ago must not keep delivering to somebody who has since changed role.';

-- The permission check needs to be asked about a specific user rather than the
-- caller, because the job runs as the scheduler, not as the recipient.
create or replace function app.user_has_permission_in_company(
  p_user_id uuid,
  p_permission text,
  p_company_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    where ur.user_id = p_user_id
      and p.key = p_permission
      and (ur.company_id is null or ur.company_id = p_company_id)
  );
$$;

comment on function app.user_has_permission_in_company(uuid, text, uuid) is
  'Whether a named user holds a permission in a company. Used by scheduled jobs, which run as the scheduler rather than as the person the work is for, so `app.has_permission_in_company` (which asks about the caller) cannot answer the question.';

revoke all on function public.run_report_schedules(date) from public, anon, authenticated;
revoke all on function app.user_has_permission_in_company(uuid, text, uuid)
  from public, anon, authenticated;
