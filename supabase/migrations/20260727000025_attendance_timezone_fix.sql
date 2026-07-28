-- =============================================================================
-- Phase 3 / Migration 25: derive_attendance builds schedules in the
-- company's timezone (live verification found schedules were interpreted in
-- UTC, shifting late/early/overtime calculations by the UTC offset).
-- =============================================================================

create or replace function app.derive_attendance(p_employee uuid, p_date date)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_emp public.employees%rowtype;
  v_tz text;
  v_shift public.shift_templates%rowtype;
  v_sched_start timestamptz;
  v_sched_end timestamptz;
  v_in timestamptz;
  v_out timestamptz;
  v_break int := 0;
  v_pair int;
  v_worked int := 0;
  v_late int := 0;
  v_early int := 0;
  v_ot int := 0;
  v_status text;
  v_id uuid;
  v_on_leave boolean;
  v_holiday boolean;
  bs record;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then return null; end if;

  select coalesce(c.timezone, 'Africa/Harare') into v_tz
  from public.companies c where c.id = v_emp.company_id;

  select st.* into v_shift
  from public.roster_assignments ra
  join public.rosters r on r.id = ra.roster_id and r.status = 'published'
  join public.shift_templates st on st.id = ra.shift_template_id
  where ra.employee_id = p_employee and ra.work_date = p_date
    and ra.status = 'assigned'
  limit 1;

  if v_shift.id is not null then
    -- Local wall-clock schedule converted to an absolute instant.
    v_sched_start := (p_date + v_shift.start_time) at time zone v_tz;
    v_sched_end := case when v_shift.crosses_midnight
      then ((p_date + 1) + v_shift.end_time) at time zone v_tz
      else (p_date + v_shift.end_time) at time zone v_tz end;
  end if;

  select min(event_time) into v_in
  from public.raw_clock_events
  where employee_id = p_employee and kind = 'in'
    and event_time >= coalesce(v_sched_start - interval '4 hours',
                               (p_date::timestamp) at time zone v_tz)
    and event_time <  coalesce(v_sched_end + interval '4 hours',
                               ((p_date + 1)::timestamp) at time zone v_tz);

  select max(event_time) into v_out
  from public.raw_clock_events
  where employee_id = p_employee and kind = 'out'
    and event_time >= coalesce(v_sched_start - interval '4 hours',
                               (p_date::timestamp) at time zone v_tz)
    and event_time <  coalesce(v_sched_end + interval '8 hours',
                               ((p_date + 1)::timestamp) at time zone v_tz);

  v_break := 0;
  for bs in
    select event_time from public.raw_clock_events
    where employee_id = p_employee and kind = 'break_start'
      and (event_time at time zone v_tz)::date = p_date
    order by event_time
  loop
    select (extract(epoch from (min(event_time) - bs.event_time)) / 60)::int
      into v_pair
    from public.raw_clock_events
    where employee_id = p_employee and kind = 'break_end'
      and event_time > bs.event_time
      and (event_time at time zone v_tz)::date = p_date;
    if v_pair is not null then
      v_break := v_break + v_pair;
    end if;
  end loop;

  v_on_leave := exists (
    select 1 from public.leave_requests lr
    join public.leave_request_days ld on ld.request_id = lr.id
    where lr.employee_id = p_employee and lr.status = 'approved'
      and ld.day = p_date and ld.chargeable
  );
  v_holiday := exists (
    select 1 from public.public_holidays ph
    where ph.holiday_date = p_date
      and (ph.company_id = v_emp.company_id
           or (ph.company_id is null and ph.organisation_id is not null))
  );

  if v_on_leave then
    v_status := 'on_leave';
  elsif v_emp.employment_status = 'suspended' then
    v_status := 'suspended';
  elsif v_holiday and v_in is null then
    v_status := 'public_holiday';
  elsif v_shift.id is null and v_in is null then
    v_status := 'rest_day';
  elsif v_in is null and v_out is null then
    v_status := 'absent';
  elsif v_in is null then
    v_status := 'missing_clock_in';
  elsif v_out is null then
    v_status := 'missing_clock_out';
  else
    v_worked := greatest(0,
      (extract(epoch from (v_out - v_in)) / 60)::int
      - case when v_shift.id is not null and not v_shift.paid_break
             then greatest(v_break, v_shift.break_minutes)
             else v_break end);
    if v_sched_start is not null then
      v_late := greatest(0, (extract(epoch from (v_in - v_sched_start)) / 60)::int
                            - v_shift.grace_in_minutes);
      v_early := greatest(0, (extract(epoch from (v_sched_end - v_out)) / 60)::int
                             - v_shift.grace_out_minutes);
      if v_shift.overtime_after_minutes is not null then
        v_ot := greatest(0, v_worked
          - (extract(epoch from (v_sched_end - v_sched_start)) / 60)::int
          + case when v_shift.paid_break then 0 else v_shift.break_minutes end);
        if v_ot < v_shift.overtime_after_minutes then v_ot := 0; end if;
      end if;
    end if;
    v_status := case when v_late > 0 then 'late' else 'present' end;
  end if;

  insert into public.attendance_records as ar (
    company_id, employee_id, work_date, shift_template_id,
    scheduled_start, scheduled_end, clock_in, clock_out,
    break_minutes, worked_minutes, overtime_minutes, late_minutes,
    early_minutes, status, source
  ) values (
    v_emp.company_id, p_employee, p_date, v_shift.id,
    v_sched_start, v_sched_end, v_in, v_out,
    v_break, v_worked, v_ot, v_late, v_early, v_status, 'derived'
  )
  on conflict (employee_id, work_date) do update set
    shift_template_id = excluded.shift_template_id,
    scheduled_start = excluded.scheduled_start,
    scheduled_end = excluded.scheduled_end,
    clock_in = excluded.clock_in,
    clock_out = excluded.clock_out,
    break_minutes = excluded.break_minutes,
    worked_minutes = excluded.worked_minutes,
    overtime_minutes = excluded.overtime_minutes,
    late_minutes = excluded.late_minutes,
    early_minutes = excluded.early_minutes,
    status = excluded.status,
    updated_at = now()
  where ar.correction_status <> 'corrected' and not ar.is_finalised
  returning id into v_id;

  return v_id;
end;
$$;
