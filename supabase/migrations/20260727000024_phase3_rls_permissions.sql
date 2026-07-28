-- =============================================================================
-- Phase 3 / Migration 24: permissions, RLS for all Phase 3 tables, swap
-- decisions, absence detection, and attendance finalisation
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Permission catalogue additions
-- ---------------------------------------------------------------------------
insert into public.permissions (key, domain, description, is_sensitive) values
  ('leave.admin',              'leave',      'Administer leave: HR review, accruals, reconciliation, opening balances', true),
  ('leave.export',             'leave',      'Export leave data', true),
  ('attendance.self',          'attendance', 'Self check-in/check-out and own attendance view', false),
  ('attendance.admin',         'attendance', 'Administer attendance records and finalisation', true),
  ('attendance.export',        'attendance', 'Export attendance data', true),
  ('attendance.import',        'attendance', 'Run attendance imports', true),
  ('shifts.manage',            'attendance', 'Manage shift templates and patterns', false),
  ('rosters.manage',           'attendance', 'Build and publish rosters', false),
  ('overtime.request',         'attendance', 'Submit own overtime requests', false),
  ('overtime.approve',         'attendance', 'Approve overtime for reports', false),
  ('overtime.admin',           'attendance', 'Administer overtime and TOIL', true),
  ('absences.review_sensitive','attendance', 'View sensitive absence evidence', true)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'super_admin'
  and p.domain in ('leave','attendance')
on conflict do nothing;

select app.grant_role_permissions('group_hr_director', array[
  'leave.admin','leave.export','attendance.admin','attendance.export',
  'attendance.import','shifts.manage','rosters.manage','overtime.admin',
  'absences.review_sensitive']);
select app.grant_role_permissions('group_hr_admin', array[
  'leave.admin','leave.export','attendance.admin','attendance.export',
  'attendance.import','shifts.manage','rosters.manage','overtime.admin']);
select app.grant_role_permissions('company_hr_manager', array[
  'leave.admin','leave.export','attendance.admin','attendance.export',
  'attendance.import','shifts.manage','rosters.manage','overtime.admin',
  'absences.review_sensitive']);
select app.grant_role_permissions('hr_officer', array[
  'attendance.admin','rosters.manage','attendance.import']);
select app.grant_role_permissions('department_manager', array[
  'rosters.manage','overtime.approve','attendance.self']);
select app.grant_role_permissions('line_manager', array[
  'overtime.approve','attendance.self','overtime.request']);
select app.grant_role_permissions('supervisor', array[
  'attendance.self','overtime.request']);
select app.grant_role_permissions('employee', array[
  'attendance.self','overtime.request']);
select app.grant_role_permissions('payroll_manager', array['leave.export']);

-- ---------------------------------------------------------------------------
-- Helper: caller's own employee row matches
-- ---------------------------------------------------------------------------
create or replace function app.is_own_employee(emp uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.employees e
                 where e.id = emp and e.profile_id = auth.uid());
$$;

grant execute on function app.is_own_employee(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Leave configuration tables
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['leave_types','leave_policies'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user())
             and (company_id is null or (select app.in_company_scope(company_id))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (case when company_id is null
               then (select app.has_permission('leave.configure'))
               else (select app.has_permission_in_company('leave.configure', company_id)) end)
      with check (case when company_id is null
               then (select app.has_permission('leave.configure'))
               else (select app.has_permission_in_company('leave.configure', company_id)) end)
    $p$, t, t);
  end loop;
end $$;

alter table public.leave_policy_rules enable row level security;
create policy leave_policy_rules_select on public.leave_policy_rules
  for select to authenticated
  using (exists (select 1 from public.leave_policies p
                 where p.id = policy_id
                   and (p.company_id is null or (select app.in_company_scope(p.company_id)))));
create policy leave_policy_rules_write on public.leave_policy_rules
  for all to authenticated
  using (exists (select 1 from public.leave_policies p
                 where p.id = policy_id
                   and case when p.company_id is null
                     then (select app.has_permission('leave.configure'))
                     else (select app.has_permission_in_company('leave.configure', p.company_id)) end))
  with check (exists (select 1 from public.leave_policies p
                 where p.id = policy_id
                   and case when p.company_id is null
                     then (select app.has_permission('leave.configure'))
                     else (select app.has_permission_in_company('leave.configure', p.company_id)) end));

alter table public.leave_policy_assignments enable row level security;
create policy leave_policy_assignments_select on public.leave_policy_assignments
  for select to authenticated
  using ((select app.is_active_user())
         and (company_id is null or (select app.in_company_scope(company_id))));
create policy leave_policy_assignments_write on public.leave_policy_assignments
  for all to authenticated
  using (case when company_id is null
           then (select app.has_permission('leave.configure'))
           else (select app.has_permission_in_company('leave.configure', company_id)) end)
  with check (case when company_id is null
           then (select app.has_permission('leave.configure'))
           else (select app.has_permission_in_company('leave.configure', company_id)) end);

alter table public.leave_years enable row level security;
create policy leave_years_select on public.leave_years
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));

-- ---------------------------------------------------------------------------
-- Ledger, projections, requests
-- ---------------------------------------------------------------------------
alter table public.leave_ledger enable row level security;
create policy leave_ledger_select on public.leave_ledger
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('leave.read', company_id)));
-- No write policies: definer functions only; append-only trigger stands.

alter table public.leave_balance_projections enable row level security;
create policy leave_projections_select on public.leave_balance_projections
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('leave.read', company_id)));

alter table public.leave_requests enable row level security;
create policy leave_requests_select on public.leave_requests
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or submitted_by = auth.uid()
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('leave.read', company_id)));
-- All writes via submit/decide/cancel definer functions.

alter table public.leave_request_days enable row level security;
create policy leave_request_days_select on public.leave_request_days
  for select to authenticated
  using (exists (select 1 from public.leave_requests r
                 where r.id = request_id
                   and ((select app.is_own_employee(r.employee_id))
                        or r.submitted_by = auth.uid()
                        or (select app.is_manager_of(r.employee_id))
                        or (select app.has_permission_in_company('leave.read', r.company_id)))));

alter table public.leave_cancellations enable row level security;
create policy leave_cancellations_select on public.leave_cancellations
  for select to authenticated
  using (exists (select 1 from public.leave_requests r
                 where r.id = request_id
                   and ((select app.is_own_employee(r.employee_id))
                        or (select app.is_manager_of(r.employee_id))
                        or (select app.has_permission_in_company('leave.read', r.company_id)))));

alter table public.leave_adjustments enable row level security;
create policy leave_adjustments_select on public.leave_adjustments
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('leave.read', company_id)));
create policy leave_adjustments_insert on public.leave_adjustments
  for insert to authenticated
  with check (requested_by = auth.uid()
              and (select app.has_permission_in_company('leave.adjust', company_id)));

alter table public.leave_carry_forwards enable row level security;
create policy leave_carry_forwards_select on public.leave_carry_forwards
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('leave.read', company_id)));

alter table public.leave_encashments enable row level security;
create policy leave_encashments_select on public.leave_encashments
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('leave.read', company_id)));
create policy leave_encashments_insert on public.leave_encashments
  for insert to authenticated
  with check (requested_by = auth.uid()
              and (select app.has_permission_in_company('leave.adjust', company_id)));

-- ---------------------------------------------------------------------------
-- Calendars extension tables
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['shutdown_periods','calendar_special_days'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user()) and (select app.in_company_scope(company_id)))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using ((select app.has_permission_in_company('organisation.manage', company_id)))
      with check ((select app.has_permission_in_company('organisation.manage', company_id)))
    $p$, t, t);
  end loop;
end $$;

alter table public.employee_calendar_assignments enable row level security;
create policy emp_calendar_select on public.employee_calendar_assignments
  for select to authenticated
  using ((select app.can_view_employee(employee_id)));
create policy emp_calendar_write on public.employee_calendar_assignments
  for all to authenticated
  using ((select app.can_manage_employee(employee_id)))
  with check ((select app.can_manage_employee(employee_id)));

-- ---------------------------------------------------------------------------
-- Shifts, patterns, rosters, swaps
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['shift_templates','shift_patterns','overtime_types'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user()) and (select app.in_company_scope(company_id)))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using ((select app.has_permission_in_company(%L, company_id)))
      with check ((select app.has_permission_in_company(%L, company_id)))
    $p$, t, t,
      case when t = 'overtime_types' then 'overtime.admin' else 'shifts.manage' end,
      case when t = 'overtime_types' then 'overtime.admin' else 'shifts.manage' end);
  end loop;
end $$;

alter table public.shift_pattern_days enable row level security;
create policy shift_pattern_days_select on public.shift_pattern_days
  for select to authenticated
  using (exists (select 1 from public.shift_patterns p
                 where p.id = pattern_id and (select app.in_company_scope(p.company_id))));
create policy shift_pattern_days_write on public.shift_pattern_days
  for all to authenticated
  using (exists (select 1 from public.shift_patterns p
                 where p.id = pattern_id
                   and (select app.has_permission_in_company('shifts.manage', p.company_id))))
  with check (exists (select 1 from public.shift_patterns p
                 where p.id = pattern_id
                   and (select app.has_permission_in_company('shifts.manage', p.company_id))));

alter table public.rosters enable row level security;
create policy rosters_select on public.rosters
  for select to authenticated
  using ((select app.has_permission_in_company('rosters.manage', company_id))
         or (status = 'published' and (select app.in_company_scope(company_id))));
create policy rosters_write on public.rosters
  for all to authenticated
  using ((select app.has_permission_in_company('rosters.manage', company_id)))
  with check ((select app.has_permission_in_company('rosters.manage', company_id)));

alter table public.roster_assignments enable row level security;
create policy roster_assignments_select on public.roster_assignments
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or exists (select 1 from public.rosters r
                    where r.id = roster_id
                      and ((select app.has_permission_in_company('rosters.manage', r.company_id))
                           or (r.status = 'published'
                               and (select app.in_company_scope(r.company_id))))));
create policy roster_assignments_write on public.roster_assignments
  for all to authenticated
  using (exists (select 1 from public.rosters r
                 where r.id = roster_id
                   and (select app.has_permission_in_company('rosters.manage', r.company_id))))
  with check (exists (select 1 from public.rosters r
                 where r.id = roster_id
                   and (select app.has_permission_in_company('rosters.manage', r.company_id))));

alter table public.shift_swap_requests enable row level security;
create policy swaps_select on public.shift_swap_requests
  for select to authenticated
  using ((select app.is_own_employee(requested_by_employee))
         or (select app.is_own_employee(target_employee))
         or (select app.is_manager_of(requested_by_employee))
         or (select app.has_permission_in_company('rosters.manage', company_id)));
create policy swaps_insert on public.shift_swap_requests
  for insert to authenticated
  with check ((select app.is_own_employee(requested_by_employee))
              and status = 'pending');
-- Accept/approve/reject through the definer function below only.

-- ---------------------------------------------------------------------------
-- Attendance
-- ---------------------------------------------------------------------------
alter table public.raw_clock_events enable row level security;
create policy clock_events_select on public.raw_clock_events
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('attendance.read', company_id)));
create policy clock_events_insert_bulk on public.raw_clock_events
  for insert to authenticated
  with check (source = 'import'
              and (select app.has_permission_in_company('attendance.import', company_id)));

alter table public.attendance_records enable row level security;
create policy attendance_select on public.attendance_records
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('attendance.read', company_id)));
create policy attendance_write on public.attendance_records
  for all to authenticated
  using ((select app.has_permission_in_company('attendance.admin', company_id)))
  with check ((select app.has_permission_in_company('attendance.admin', company_id)));

alter table public.attendance_breaks enable row level security;
create policy attendance_breaks_select on public.attendance_breaks
  for select to authenticated
  using (exists (select 1 from public.attendance_records ar
                 where ar.id = record_id
                   and ((select app.is_own_employee(ar.employee_id))
                        or (select app.is_manager_of(ar.employee_id))
                        or (select app.has_permission_in_company('attendance.read', ar.company_id)))));
create policy attendance_breaks_write on public.attendance_breaks
  for all to authenticated
  using (exists (select 1 from public.attendance_records ar
                 where ar.id = record_id
                   and (select app.has_permission_in_company('attendance.admin', ar.company_id))))
  with check (exists (select 1 from public.attendance_records ar
                 where ar.id = record_id
                   and (select app.has_permission_in_company('attendance.admin', ar.company_id))));

alter table public.attendance_corrections enable row level security;
create policy corrections_select on public.attendance_corrections
  for select to authenticated
  using (requested_by = auth.uid()
         or exists (select 1 from public.attendance_records ar
                    where ar.id = record_id
                      and ((select app.is_own_employee(ar.employee_id))
                           or (select app.is_manager_of(ar.employee_id))
                           or (select app.has_permission_in_company('attendance.read', ar.company_id)))));
create policy corrections_insert on public.attendance_corrections
  for insert to authenticated
  with check (requested_by = auth.uid() and status = 'pending'
              and exists (select 1 from public.attendance_records ar
                          where ar.id = record_id
                            and ((select app.is_own_employee(ar.employee_id))
                                 or (select app.is_manager_of(ar.employee_id))
                                 or (select app.has_permission_in_company('attendance.admin', ar.company_id)))));

alter table public.absence_records enable row level security;
create policy absences_select on public.absence_records
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('attendance.read', company_id)));
create policy absences_update_review on public.absence_records
  for update to authenticated
  using ((select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('attendance.admin', company_id)))
  with check ((select app.is_manager_of(employee_id))
              or (select app.has_permission_in_company('attendance.admin', company_id)));
create policy absences_insert_admin on public.absence_records
  for insert to authenticated
  with check ((select app.has_permission_in_company('attendance.admin', company_id)));

alter table public.absence_explanations enable row level security;
create policy explanations_select on public.absence_explanations
  for select to authenticated
  using (exists (select 1 from public.absence_records a
                 where a.id = absence_id
                   and ((select app.is_own_employee(a.employee_id))
                        or (select app.is_manager_of(a.employee_id))
                        or (select app.has_permission_in_company('attendance.read', a.company_id)))));
create policy explanations_insert on public.absence_explanations
  for insert to authenticated
  with check (submitted_by = auth.uid()
              and exists (select 1 from public.absence_records a
                          where a.id = absence_id
                            and ((select app.is_own_employee(a.employee_id))
                                 or (select app.is_manager_of(a.employee_id))
                                 or (select app.has_permission_in_company('attendance.admin', a.company_id)))));

alter table public.return_to_work_interviews enable row level security;
create policy rtw_select on public.return_to_work_interviews
  for select to authenticated
  using (exists (select 1 from public.absence_records a
                 where a.id = absence_id
                   and ((select app.is_own_employee(a.employee_id))
                        or (select app.is_manager_of(a.employee_id))
                        or (select app.has_permission_in_company('attendance.read', a.company_id)))));
create policy rtw_insert on public.return_to_work_interviews
  for insert to authenticated
  with check (conducted_by = auth.uid()
              and exists (select 1 from public.absence_records a
                          where a.id = absence_id
                            and ((select app.is_manager_of(a.employee_id))
                                 or (select app.has_permission_in_company('attendance.admin', a.company_id)))));

-- ---------------------------------------------------------------------------
-- Overtime and TOIL
-- ---------------------------------------------------------------------------
alter table public.overtime_requests enable row level security;
create policy ot_requests_select on public.overtime_requests
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('overtime.admin', company_id))
         or (select app.has_permission_in_company('attendance.read', company_id)));
create policy ot_requests_insert on public.overtime_requests
  for insert to authenticated
  with check (requested_by = auth.uid() and status = 'pending'
              and ((select app.is_own_employee(employee_id))
                    and (select app.has_permission('overtime.request'))
                   or (select app.is_manager_of(employee_id))
                   or (select app.has_permission_in_company('overtime.admin', company_id))));

alter table public.overtime_records enable row level security;
create policy ot_records_select on public.overtime_records
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('overtime.admin', company_id))
         or (select app.has_permission_in_company('payroll.read', company_id)));
-- Writes via decide_overtime_request / attendance admin functions only.

-- Payroll lock: approved rows consumed by payroll can never be edited here.
create or replace function app.guard_locked_overtime()
returns trigger
language plpgsql
as $$
begin
  if old.locked_by_payroll then
    raise exception 'This overtime record is locked by payroll' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_overtime_records_lock
  before update or delete on public.overtime_records
  for each row execute function app.guard_locked_overtime();

alter table public.time_off_in_lieu_ledger enable row level security;
create policy toil_select on public.time_off_in_lieu_ledger
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('leave.read', company_id)));

-- ---------------------------------------------------------------------------
-- Attendance imports
-- ---------------------------------------------------------------------------
alter table public.attendance_import_jobs enable row level security;
create policy att_import_jobs_all on public.attendance_import_jobs
  for all to authenticated
  using ((select app.has_permission_in_company('attendance.import', company_id)))
  with check ((select app.has_permission_in_company('attendance.import', company_id))
              and created_by = auth.uid());

alter table public.attendance_import_rows enable row level security;
create policy att_import_rows_all on public.attendance_import_rows
  for all to authenticated
  using (exists (select 1 from public.attendance_import_jobs j
                 where j.id = job_id
                   and (select app.has_permission_in_company('attendance.import', j.company_id))))
  with check (exists (select 1 from public.attendance_import_jobs j
                 where j.id = job_id
                   and (select app.has_permission_in_company('attendance.import', j.company_id))));

-- ---------------------------------------------------------------------------
-- Shift swap decisions (target accepts, then manager approves — atomic swap)
-- ---------------------------------------------------------------------------
create or replace function public.decide_shift_swap(
  p_swap uuid, p_action text, p_note text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_swap public.shift_swap_requests%rowtype;
  v_mine public.roster_assignments%rowtype;
  v_theirs public.roster_assignments%rowtype;
begin
  select * into v_swap from public.shift_swap_requests where id = p_swap for update;
  if not found then raise exception 'Swap not found' using errcode = 'P0002'; end if;

  if p_action = 'accept' then
    if not app.is_own_employee(v_swap.target_employee) then
      raise exception 'Only the swap partner can accept' using errcode = '42501';
    end if;
    if v_swap.status <> 'pending' then
      raise exception 'Swap is %', v_swap.status using errcode = '22000';
    end if;
    update public.shift_swap_requests set status = 'accepted' where id = p_swap;
    return 'accepted';
  end if;

  if p_action = 'cancel' then
    if not app.is_own_employee(v_swap.requested_by_employee) then
      raise exception 'Only the requester can cancel' using errcode = '42501';
    end if;
    if v_swap.status in ('approved','rejected') then
      raise exception 'Swap already decided' using errcode = '22000';
    end if;
    update public.shift_swap_requests set status = 'cancelled' where id = p_swap;
    return 'cancelled';
  end if;

  if p_action not in ('approve','reject') then
    raise exception 'Unknown action' using errcode = '22000';
  end if;
  if app.is_own_employee(v_swap.requested_by_employee)
     or app.is_own_employee(v_swap.target_employee) then
    raise exception 'Swap participants cannot decide the swap' using errcode = '42501';
  end if;
  if not ((app.is_manager_of(v_swap.requested_by_employee)
           and app.has_permission('leave.approve'))
          or app.has_permission_in_company('rosters.manage', v_swap.company_id)) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if v_swap.status <> 'accepted' then
    raise exception 'The swap partner has not accepted yet' using errcode = '22000';
  end if;

  if p_action = 'reject' then
    update public.shift_swap_requests
       set status = 'rejected', decided_by = auth.uid(), decided_at = now()
     where id = p_swap;
    return 'rejected';
  end if;

  select * into v_mine from public.roster_assignments
   where id = v_swap.assignment_id for update;
  if v_mine.status <> 'assigned' then
    raise exception 'The original assignment is no longer active' using errcode = '22000';
  end if;

  -- The counterpart assignment (may be a rest day → simple handover).
  select * into v_theirs from public.roster_assignments
   where employee_id = v_swap.target_employee
     and work_date = v_mine.work_date and status = 'assigned'
   for update;

  -- Leave conflicts for the receiving employee
  if exists (
    select 1 from public.leave_request_days ld
    join public.leave_requests lr on lr.id = ld.request_id
    where lr.employee_id = v_swap.target_employee and lr.status = 'approved'
      and ld.day = v_mine.work_date and ld.chargeable
  ) then
    raise exception 'The swap partner is on approved leave that day' using errcode = '22000';
  end if;

  -- Atomic exchange: retire originals, create swapped rows.
  update public.roster_assignments set status = 'swapped_out' where id = v_mine.id;
  insert into public.roster_assignments (
    roster_id, employee_id, work_date, shift_template_id, status, note, created_by
  ) values (
    v_mine.roster_id, v_swap.target_employee, v_mine.work_date,
    v_mine.shift_template_id, 'assigned', 'Swap in from ' || v_mine.employee_id, auth.uid()
  );
  if v_theirs.id is not null then
    update public.roster_assignments set status = 'swapped_out' where id = v_theirs.id;
    insert into public.roster_assignments (
      roster_id, employee_id, work_date, shift_template_id, status, note, created_by
    ) values (
      v_theirs.roster_id, v_swap.requested_by_employee, v_theirs.work_date,
      v_theirs.shift_template_id, 'assigned', 'Swap in from ' || v_theirs.employee_id, auth.uid()
    );
  end if;

  update public.shift_swap_requests
     set status = 'approved', decided_by = auth.uid(), decided_at = now(),
         counterpart_assignment_id = v_theirs.id
   where id = p_swap;

  perform app.write_audit('shift.swap_approved', 'shift_swap_requests', p_swap,
    v_swap.company_id, null,
    jsonb_build_object('date', v_mine.work_date), p_note);

  return 'approved';
end;
$$;

grant execute on function public.decide_shift_swap(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Detection and finalisation jobs (service role or attendance.admin)
-- ---------------------------------------------------------------------------
create or replace function public.detect_absences(
  p_date date default current_date - 1, p_company uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_created int := 0;
  rec record;
begin
  if auth.uid() is not null and not app.has_permission('attendance.admin') then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  -- Rostered employees with no clock events and no leave that day.
  for rec in
    select ra.employee_id, e.company_id, e.profile_id
    from public.roster_assignments ra
    join public.rosters r on r.id = ra.roster_id and r.status = 'published'
    join public.employees e on e.id = ra.employee_id and e.record_status = 'active'
    where ra.work_date = p_date and ra.status = 'assigned'
      and ra.shift_template_id is not null
      and (p_company is null or e.company_id = p_company)
      and not exists (select 1 from public.raw_clock_events c
                      where c.employee_id = ra.employee_id
                        and c.event_time::date = p_date)
      and not exists (select 1 from public.leave_request_days ld
                      join public.leave_requests lr on lr.id = ld.request_id
                      where lr.employee_id = ra.employee_id
                        and lr.status = 'approved' and ld.day = p_date and ld.chargeable)
      and not exists (select 1 from public.absence_records ab
                      where ab.employee_id = ra.employee_id and ab.absence_date = p_date)
  loop
    perform app.derive_attendance(rec.employee_id, p_date);
    insert into public.absence_records (
      company_id, employee_id, absence_date, status
    ) values (rec.company_id, rec.employee_id, p_date, 'awaiting_explanation')
    on conflict (employee_id, absence_date) do nothing;
    v_created := v_created + 1;

    if rec.profile_id is not null then
      perform app.notify_user(rec.profile_id, 'absence.detected',
        'Please explain your absence',
        'No attendance was recorded on ' || to_char(p_date, 'DD/MM/YYYY'),
        rec.company_id, 'absence_records', null, '/attendance', 'high',
        'absence:' || rec.employee_id || ':' || p_date);
    end if;
  end loop;

  return jsonb_build_object('date', p_date, 'absences_created', v_created);
end;
$$;

grant execute on function public.detect_absences(date, uuid)
  to authenticated, service_role;

create or replace function public.finalise_attendance(
  p_date date, p_company uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_count int;
begin
  if auth.uid() is not null and not app.has_permission('attendance.admin') then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if p_date >= current_date then
    raise exception 'Only past days can be finalised' using errcode = '22000';
  end if;

  update public.attendance_records
     set is_finalised = true
   where work_date = p_date
     and (p_company is null or company_id = p_company)
     and not is_finalised
     and correction_status <> 'pending';
  get diagnostics v_count = row_count;

  return jsonb_build_object('date', p_date, 'finalised', v_count);
end;
$$;

grant execute on function public.finalise_attendance(date, uuid)
  to authenticated, service_role;

-- TOIL balance helper for self-service and leave checks
create or replace function public.toil_balance(p_employee uuid)
returns numeric
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when app.is_own_employee(p_employee)
         or app.is_manager_of(p_employee)
         or exists (select 1 from public.employees e
                    where e.id = p_employee
                      and app.has_permission_in_company('leave.read', e.company_id))
    then coalesce((select sum(case when txn_type in ('credit','reversal') then hours
                                   else -hours end)
                   from public.time_off_in_lieu_ledger
                   where employee_id = p_employee), 0)
    else null end;
$$;

grant execute on function public.toil_balance(uuid) to authenticated;
