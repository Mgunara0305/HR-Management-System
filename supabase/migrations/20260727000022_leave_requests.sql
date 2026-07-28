-- =============================================================================
-- Phase 3 / Migration 22: leave requests, approvals, cancellations,
-- adjustments, carry-forward, encashment, and the accrual job
-- =============================================================================

create table public.leave_requests (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  employee_id     uuid not null references public.employees (id),
  leave_type_id   uuid not null references public.leave_types (id),
  policy_rule_id  uuid references public.leave_policy_rules (id),
  leave_year_id   uuid references public.leave_years (id),
  start_date      date not null,
  end_date        date not null,
  start_half      text not null default 'full' check (start_half in ('full','pm')),
  end_half        text not null default 'full' check (end_half in ('full','am')),
  hours           numeric(5,2),                -- hourly leave when policy allows
  total_chargeable numeric(6,2) not null default 0,
  unit            text not null default 'days' check (unit in ('days','hours')),
  reason          text,
  document_id     uuid references public.documents (id),
  status          text not null default 'pending' check (status in
                    ('pending','pending_hr','returned','approved','rejected',
                     'cancel_pending','cancelled')),
  submitted_by    uuid not null references public.profiles (id),
  submitted_at    timestamptz not null default now(),
  decided_by      uuid references public.profiles (id),
  decided_at      timestamptz,
  decision_note   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (end_date >= start_date)
);

create index idx_leave_requests_employee on public.leave_requests (employee_id, start_date desc);
create index idx_leave_requests_company_status on public.leave_requests (company_id, status);
-- Duplicate-submission guard: one live request per employee/type/window.
create unique index uq_leave_requests_live
  on public.leave_requests (employee_id, leave_type_id, start_date, end_date)
  where status in ('pending','pending_hr','approved','cancel_pending');

create trigger trg_leave_requests_updated
  before update on public.leave_requests
  for each row execute function app.set_updated_at();

create table public.leave_request_days (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.leave_requests (id) on delete cascade,
  day         date not null,
  portion     numeric(4,2) not null,
  chargeable  boolean not null,
  exclusion_reason text,
  leave_year_id uuid references public.leave_years (id),
  unique (request_id, day)
);

create index idx_request_days_day on public.leave_request_days (day);

create table public.leave_cancellations (
  id           uuid primary key default gen_random_uuid(),
  request_id   uuid not null references public.leave_requests (id) on delete cascade,
  reason       text not null,
  status       text not null default 'pending'
               check (status in ('pending','approved','rejected')),
  requested_by uuid not null references public.profiles (id),
  requested_at timestamptz not null default now(),
  decided_by   uuid references public.profiles (id),
  decided_at   timestamptz,
  decision_note text
);

create index idx_cancellations_request on public.leave_cancellations (request_id);

create table public.leave_adjustments (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  employee_id  uuid not null references public.employees (id),
  leave_type_id uuid not null references public.leave_types (id),
  kind         text not null check (kind in
                 ('manual_credit','manual_debit','opening_balance','encashment',
                  'termination_adjustment')),
  amount       numeric(6,2) not null check (amount > 0),
  effective_date date not null default current_date,
  reason       text not null,
  status       text not null default 'pending'
               check (status in ('pending','approved','rejected')),
  requested_by uuid not null references public.profiles (id),
  decided_by   uuid references public.profiles (id),
  decided_at   timestamptz,
  ledger_id    uuid references public.leave_ledger (id),
  created_at   timestamptz not null default now()
);

create index idx_adjustments_company on public.leave_adjustments (company_id, status);

create table public.leave_carry_forwards (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id),
  leave_type_id uuid not null references public.leave_types (id),
  from_year_id  uuid not null references public.leave_years (id),
  to_year_id    uuid not null references public.leave_years (id),
  amount        numeric(6,2) not null,
  expiry_date   date,
  ledger_id     uuid references public.leave_ledger (id),
  expired_ledger_id uuid references public.leave_ledger (id),
  created_at    timestamptz not null default now(),
  unique (employee_id, leave_type_id, from_year_id)
);

create table public.leave_encashments (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id),
  leave_type_id uuid not null references public.leave_types (id),
  amount_days   numeric(6,2) not null check (amount_days > 0),
  status        text not null default 'pending'
                check (status in ('pending','approved','rejected','paid')),
  reason        text,
  requested_by  uuid not null references public.profiles (id),
  decided_by    uuid references public.profiles (id),
  decided_at    timestamptz,
  ledger_id     uuid references public.leave_ledger (id),
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Submit: validate, compute charge lines, reserve — one transaction.
-- The request id comes from the caller (pre-generated) so retries collide on
-- the PK / live-window index instead of double-submitting.
-- ---------------------------------------------------------------------------
create or replace function public.submit_leave_request(
  p_request_id uuid,
  p_employee uuid,
  p_leave_type uuid,
  p_start date,
  p_end date,
  p_start_half text default 'full',
  p_end_half text default 'full',
  p_hours numeric default null,
  p_reason text default null,
  p_document uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_emp public.employees%rowtype;
  v_type public.leave_types%rowtype;
  v_rule public.leave_policy_rules%rowtype;
  v_year uuid;
  v_total numeric := 0;
  v_available numeric := 0;
  v_on_behalf boolean;
  d record;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found or v_emp.record_status <> 'active' then
    raise exception 'Employee not found or not active' using errcode = 'P0002';
  end if;

  v_on_behalf := (v_emp.profile_id is distinct from auth.uid());
  if v_on_behalf
     and not app.is_manager_of(p_employee)
     and not app.has_permission_in_company('leave.admin', v_emp.company_id) then
    raise exception 'Not permitted to submit for this employee' using errcode = '42501';
  end if;

  select * into v_type from public.leave_types where id = p_leave_type and not is_archived;
  if not found then
    raise exception 'Unknown leave type' using errcode = 'P0002';
  end if;
  if v_type.gender_restriction is not null
     and v_emp.gender <> v_type.gender_restriction then
    raise exception 'This leave type is not available to this employee'
      using errcode = '22000';
  end if;

  select r.* into v_rule
  from public.leave_policy_rules r
  where r.id = app.resolve_leave_policy_rule(p_employee, p_leave_type, p_start);
  if v_rule.id is null then
    raise exception 'No leave policy applies to this employee for this type'
      using errcode = '22000';
  end if;

  -- Service length
  if v_rule.min_service_months > 0 and v_emp.original_hire_date is not null
     and v_emp.original_hire_date + (v_rule.min_service_months || ' months')::interval > p_start then
    raise exception 'Employee does not yet meet the service requirement'
      using errcode = '22000';
  end if;

  -- Notice / backdating windows
  if p_start < current_date - v_rule.allow_backdate_days then
    raise exception 'Backdating beyond % days is not allowed', v_rule.allow_backdate_days
      using errcode = '22000';
  end if;
  if p_start > current_date + v_rule.max_future_days then
    raise exception 'Requests more than % days ahead are not allowed', v_rule.max_future_days
      using errcode = '22000';
  end if;
  if p_start >= current_date and v_rule.notice_days > 0
     and p_start < current_date + v_rule.notice_days then
    raise exception 'This leave type requires % days notice', v_rule.notice_days
      using errcode = '22000';
  end if;

  -- Half-day / hourly permissions
  if (p_start_half <> 'full' or p_end_half <> 'full') and not v_rule.allow_half_day then
    raise exception 'Half days are not allowed for this leave type' using errcode = '22000';
  end if;
  if p_hours is not null and not v_rule.allow_hourly then
    raise exception 'Hourly leave is not allowed for this leave type' using errcode = '22000';
  end if;

  -- Overlap with live requests
  if exists (
    select 1 from public.leave_requests r
    where r.employee_id = p_employee
      and r.status in ('pending','pending_hr','approved','cancel_pending')
      and r.start_date <= p_end and r.end_date >= p_start
  ) then
    raise exception 'This period overlaps an existing leave request'
      using errcode = '23505';
  end if;

  v_year := app.get_leave_year(v_emp.company_id, p_start);

  insert into public.leave_requests (
    id, company_id, employee_id, leave_type_id, policy_rule_id, leave_year_id,
    start_date, end_date, start_half, end_half, hours, unit, reason,
    document_id, submitted_by
  ) values (
    p_request_id, v_emp.company_id, p_employee, p_leave_type, v_rule.id, v_year,
    p_start, p_end, p_start_half, p_end_half, p_hours,
    case when p_hours is not null then 'hours' else 'days' end,
    p_reason, p_document, auth.uid()
  );

  -- Charge lines (per day; hourly converts via 8-hour day unless configured)
  if p_hours is not null then
    v_total := round(p_hours / coalesce((v_rule.config->>'hours_per_day')::numeric, 8), 2);
    insert into public.leave_request_days (request_id, day, portion, chargeable, leave_year_id)
    values (p_request_id, p_start, v_total, true, v_year);
  else
    for d in select * from public.calc_leave_days(
      p_employee, p_leave_type, p_start, p_end, p_start_half, p_end_half)
    loop
      insert into public.leave_request_days (
        request_id, day, portion, chargeable, exclusion_reason, leave_year_id
      ) values (
        p_request_id, d.day, d.portion, d.chargeable, d.exclusion_reason,
        app.get_leave_year(v_emp.company_id, d.day)
      );
      if d.chargeable then
        v_total := v_total + d.portion;
      end if;
    end loop;
  end if;

  if v_total <= 0 then
    raise exception 'The selected period contains no chargeable days'
      using errcode = '22000';
  end if;
  if v_total < v_rule.min_request_days then
    raise exception 'Minimum request for this type is % days', v_rule.min_request_days
      using errcode = '22000';
  end if;
  if v_rule.max_request_days is not null and v_total > v_rule.max_request_days then
    raise exception 'Maximum request for this type is % days', v_rule.max_request_days
      using errcode = '22000';
  end if;

  -- Supporting document requirement
  if p_document is null and (
       v_rule.document_required
       or (v_rule.document_required_over_days is not null
           and v_total > v_rule.document_required_over_days)
     ) then
    raise exception 'A supporting document is required for this request'
      using errcode = '22000';
  end if;

  -- Balance check (ledger-backed leave types only)
  if v_type.balance_source = 'ledger' and v_rule.accrual_frequency <> 'none' then
    select coalesce(available, 0) into v_available
    from public.leave_balance_projections
    where employee_id = p_employee and leave_type_id = p_leave_type
      and leave_year_id = v_year;
    if coalesce(v_available, 0) - v_total <
       (case when v_rule.allow_negative then -v_rule.max_negative_days else 0 end) then
      raise exception 'Insufficient leave balance (available %.2f, requested %.2f)',
        coalesce(v_available, 0), v_total
        using errcode = '22000';
    end if;
  end if;

  update public.leave_requests
     set total_chargeable = v_total
   where id = p_request_id;

  -- Pending reservation
  if v_rule.reserve_on_pending then
    perform app.post_leave_txn(
      p_employee, p_leave_type, 'pending_reservation', -v_total, p_start,
      'reserve:' || p_request_id, v_rule.id, 'leave_request', p_request_id,
      'Pending reservation');
  end if;

  perform app.write_audit('leave.requested', 'leave_requests', p_request_id,
    v_emp.company_id, null,
    jsonb_build_object('days', v_total, 'type', v_type.code), p_reason);

  -- Notify the line manager
  perform app.notify_user(m.profile_id, 'leave.request.submitted',
      'Leave request awaiting approval',
      v_emp.first_name || ' ' || v_emp.surname || ' requested ' || v_total || ' day(s)',
      v_emp.company_id, 'leave_requests', p_request_id, '/approvals',
      'normal', 'leave-submit:' || p_request_id)
  from public.employee_assignments a
  join public.employees m on m.id = a.manager_employee_id
  where a.employee_id = p_employee and a.effective_to is null
    and a.assignment_type = 'primary' and m.profile_id is not null;

  return jsonb_build_object('request_id', p_request_id, 'total', v_total);
end;
$$;

grant execute on function public.submit_leave_request(uuid, uuid, uuid, date, date, text, text, numeric, text, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Decide: approve / reject / return. Self-approval is refused. Approval
-- releases any reservation and posts exactly one deduction, atomically.
-- ---------------------------------------------------------------------------
create or replace function public.decide_leave_request(
  p_request uuid,
  p_action text,          -- approve | reject | return
  p_note text default null
)
returns text  -- resulting status
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_req public.leave_requests%rowtype;
  v_emp public.employees%rowtype;
  v_rule public.leave_policy_rules%rowtype;
  v_next text;
begin
  if p_action not in ('approve','reject','return') then
    raise exception 'Unknown action' using errcode = '22000';
  end if;

  select * into v_req from public.leave_requests where id = p_request for update;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if v_req.status not in ('pending','pending_hr') then
    raise exception 'Request is % and cannot be decided', v_req.status
      using errcode = '22000';
  end if;

  select * into v_emp from public.employees where id = v_req.employee_id;

  -- Self-approval prevention (always, regardless of permissions)
  if v_emp.profile_id = auth.uid() then
    raise exception 'You cannot decide your own leave request' using errcode = '42501';
  end if;

  -- Authority: manager stage needs hierarchy or leave.admin; HR stage needs leave.admin
  if v_req.status = 'pending' then
    if not (
      (app.is_manager_of(v_req.employee_id) and app.has_permission('leave.approve'))
      or app.has_permission_in_company('leave.admin', v_req.company_id)
    ) then
      raise exception 'Not permitted to decide this request' using errcode = '42501';
    end if;
  else -- pending_hr
    if not app.has_permission_in_company('leave.admin', v_req.company_id) then
      raise exception 'HR verification requires leave administration' using errcode = '42501';
    end if;
  end if;

  select r.* into v_rule from public.leave_policy_rules r where r.id = v_req.policy_rule_id;

  if p_action = 'return' then
    v_next := 'returned';
    -- Release any reservation so the employee can edit and resubmit.
    if v_rule.reserve_on_pending then
      perform app.post_leave_txn(
        v_req.employee_id, v_req.leave_type_id, 'reservation_release',
        v_req.total_chargeable, v_req.start_date,
        'release:' || v_req.id, v_rule.id, 'leave_request', v_req.id,
        'Returned for correction');
    end if;

  elsif p_action = 'reject' then
    v_next := 'rejected';
    if v_rule.reserve_on_pending then
      perform app.post_leave_txn(
        v_req.employee_id, v_req.leave_type_id, 'reservation_release',
        v_req.total_chargeable, v_req.start_date,
        'release:' || v_req.id, v_rule.id, 'leave_request', v_req.id,
        'Rejected');
    end if;

  else -- approve
    if v_req.status = 'pending' and coalesce(v_rule.hr_verification_required, false) then
      v_next := 'pending_hr';
    else
      v_next := 'approved';
      if v_rule.reserve_on_pending then
        perform app.post_leave_txn(
          v_req.employee_id, v_req.leave_type_id, 'reservation_release',
          v_req.total_chargeable, v_req.start_date,
          'release:' || v_req.id, v_rule.id, 'leave_request', v_req.id,
          'Approved — reservation converted');
      end if;
      perform app.post_leave_txn(
        v_req.employee_id, v_req.leave_type_id, 'approved_deduction',
        -v_req.total_chargeable, v_req.start_date,
        'deduct:' || v_req.id, v_rule.id, 'leave_request', v_req.id,
        'Approved leave', auth.uid());
    end if;
  end if;

  update public.leave_requests
     set status = v_next,
         decided_by = case when v_next in ('approved','rejected','returned') then auth.uid() else decided_by end,
         decided_at = case when v_next in ('approved','rejected','returned') then now() else decided_at end,
         decision_note = coalesce(p_note, decision_note)
   where id = p_request;

  perform app.write_audit('leave.' || p_action, 'leave_requests', p_request,
    v_req.company_id, jsonb_build_object('status', v_req.status),
    jsonb_build_object('status', v_next), p_note);

  if v_emp.profile_id is not null then
    perform app.notify_user(v_emp.profile_id, 'leave.request.' || v_next,
      case v_next
        when 'approved' then 'Leave approved'
        when 'rejected' then 'Leave rejected'
        when 'returned' then 'Leave returned for correction'
        else 'Leave pending HR verification' end,
      coalesce(p_note, ''), v_req.company_id, 'leave_requests', p_request,
      '/leave', 'normal', 'leave-decide:' || p_request || ':' || v_next);
  end if;

  return v_next;
end;
$$;

grant execute on function public.decide_leave_request(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Cancellation: separate approval; approved cancellation posts one reversal.
-- ---------------------------------------------------------------------------
create or replace function public.request_leave_cancellation(
  p_request uuid, p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_req public.leave_requests%rowtype;
  v_emp public.employees%rowtype;
  v_id uuid;
begin
  select * into v_req from public.leave_requests where id = p_request for update;
  if not found then raise exception 'Request not found' using errcode = 'P0002'; end if;
  select * into v_emp from public.employees where id = v_req.employee_id;

  if v_emp.profile_id is distinct from auth.uid()
     and not app.is_manager_of(v_req.employee_id)
     and not app.has_permission_in_company('leave.admin', v_req.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_req.status = 'pending' or v_req.status = 'pending_hr' or v_req.status = 'returned' then
    -- Pre-approval: cancel immediately, release any reservation.
    update public.leave_requests set status = 'cancelled' where id = p_request;
    perform app.post_leave_txn(
      v_req.employee_id, v_req.leave_type_id, 'reservation_release',
      v_req.total_chargeable, v_req.start_date,
      'release:' || v_req.id, v_req.policy_rule_id, 'leave_request', v_req.id,
      'Cancelled before approval');
    perform app.write_audit('leave.cancelled', 'leave_requests', p_request,
      v_req.company_id, null, null, p_reason);
    return null;
  end if;

  if v_req.status <> 'approved' then
    raise exception 'Only approved leave needs a cancellation request'
      using errcode = '22000';
  end if;

  update public.leave_requests set status = 'cancel_pending' where id = p_request;
  insert into public.leave_cancellations (request_id, reason, requested_by)
  values (p_request, p_reason, auth.uid())
  returning id into v_id;

  perform app.write_audit('leave.cancellation_requested', 'leave_requests',
    p_request, v_req.company_id, null, null, p_reason);
  return v_id;
end;
$$;

grant execute on function public.request_leave_cancellation(uuid, text) to authenticated;

create or replace function public.decide_leave_cancellation(
  p_cancellation uuid, p_action text, p_note text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_can public.leave_cancellations%rowtype;
  v_req public.leave_requests%rowtype;
  v_emp public.employees%rowtype;
begin
  if p_action not in ('approve','reject') then
    raise exception 'Unknown action' using errcode = '22000';
  end if;

  select * into v_can from public.leave_cancellations where id = p_cancellation for update;
  if not found or v_can.status <> 'pending' then
    raise exception 'Cancellation not found or already decided' using errcode = 'P0002';
  end if;
  select * into v_req from public.leave_requests where id = v_can.request_id for update;
  select * into v_emp from public.employees where id = v_req.employee_id;

  if v_emp.profile_id = auth.uid() then
    raise exception 'You cannot decide your own cancellation' using errcode = '42501';
  end if;
  if not (
    (app.is_manager_of(v_req.employee_id) and app.has_permission('leave.approve'))
    or app.has_permission_in_company('leave.admin', v_req.company_id)
  ) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if p_action = 'approve' then
    update public.leave_requests set status = 'cancelled' where id = v_req.id;
    perform app.post_leave_txn(
      v_req.employee_id, v_req.leave_type_id, 'cancellation_reversal',
      v_req.total_chargeable, v_req.start_date,
      'cancel:' || v_req.id, v_req.policy_rule_id, 'leave_request', v_req.id,
      'Approved cancellation', auth.uid());
  else
    update public.leave_requests set status = 'approved' where id = v_req.id;
  end if;

  update public.leave_cancellations
     set status = case when p_action = 'approve' then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = p_note
   where id = p_cancellation;

  perform app.write_audit('leave.cancellation_' || p_action || 'd',
    'leave_requests', v_req.id, v_req.company_id, null, null, p_note);

  if v_emp.profile_id is not null then
    perform app.notify_user(v_emp.profile_id, 'leave.cancellation.' || p_action,
      case when p_action = 'approve' then 'Leave cancellation approved'
           else 'Leave cancellation rejected — leave stands' end,
      coalesce(p_note, ''), v_req.company_id, 'leave_requests', v_req.id,
      '/leave', 'normal', 'leave-cancel:' || p_cancellation || ':' || p_action);
  end if;

  return p_action;
end;
$$;

grant execute on function public.decide_leave_cancellation(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Manual adjustments (reason + approval + immutable ledger entry)
-- ---------------------------------------------------------------------------
create or replace function public.decide_leave_adjustment(
  p_adjustment uuid, p_action text, p_note text default null
)
returns uuid  -- ledger id when approved
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_adj public.leave_adjustments%rowtype;
  v_ledger uuid;
  v_signed numeric;
begin
  select * into v_adj from public.leave_adjustments where id = p_adjustment for update;
  if not found or v_adj.status <> 'pending' then
    raise exception 'Adjustment not found or already decided' using errcode = 'P0002';
  end if;
  if not app.has_permission_in_company('leave.adjust', v_adj.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if v_adj.requested_by = auth.uid()
     and not app.has_permission_in_company('leave.admin', v_adj.company_id) then
    raise exception 'A different administrator must approve your adjustment'
      using errcode = '42501';
  end if;

  if p_action = 'reject' then
    update public.leave_adjustments
       set status = 'rejected', decided_by = auth.uid(), decided_at = now()
     where id = p_adjustment;
    return null;
  end if;

  v_signed := case when v_adj.kind in ('manual_debit','encashment','termination_adjustment')
                   then -v_adj.amount else v_adj.amount end;

  v_ledger := app.post_leave_txn(
    v_adj.employee_id, v_adj.leave_type_id,
    case v_adj.kind when 'opening_balance' then 'opening_balance'
                    when 'encashment' then 'encashment'
                    when 'termination_adjustment' then 'termination_adjustment'
                    when 'manual_debit' then 'manual_debit'
                    else 'manual_credit' end,
    v_signed, v_adj.effective_date,
    'adjust:' || v_adj.id, null, 'leave_adjustment', v_adj.id,
    v_adj.reason, auth.uid());

  update public.leave_adjustments
     set status = 'approved', decided_by = auth.uid(), decided_at = now(),
         ledger_id = v_ledger
   where id = p_adjustment;

  perform app.write_audit('leave.adjustment_approved', 'leave_adjustments',
    p_adjustment, v_adj.company_id, null,
    jsonb_build_object('kind', v_adj.kind, 'amount', v_adj.amount), v_adj.reason);

  return v_ledger;
end;
$$;

grant execute on function public.decide_leave_adjustment(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Monthly accrual job: one idempotent posting per employee/type/rule/month.
-- ---------------------------------------------------------------------------
create or replace function public.run_leave_accrual(
  p_period date,               -- any date inside the month being accrued
  p_company uuid default null, -- null = all companies the job may see
  p_dry_run boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_month_start date := date_trunc('month', p_period)::date;
  v_month_end   date := (date_trunc('month', p_period) + interval '1 month' - interval '1 day')::date;
  v_processed int := 0;
  v_skipped int := 0;
  v_amount numeric;
  v_key text;
  emp record;
  v_rule public.leave_policy_rules%rowtype;
  v_type record;
begin
  -- Guard: HR administrators or the service role (cron).
  if auth.uid() is not null
     and not app.has_permission('leave.admin') then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if v_month_end >= current_date then
    raise exception 'Only completed months can be accrued' using errcode = '22000';
  end if;

  for emp in
    select e.* from public.employees e
    where e.record_status = 'active'
      and (p_company is null or e.company_id = p_company)
  loop
    for v_type in
      select lt.* from public.leave_types lt
      where not lt.is_archived and lt.balance_source = 'ledger'
        and (lt.company_id is null or lt.company_id = emp.company_id)
    loop
      select r.* into v_rule
      from public.leave_policy_rules r
      where r.id = app.resolve_leave_policy_rule(emp.id, v_type.id, v_month_end);
      if v_rule.id is null or v_rule.accrual_frequency <> 'monthly' then
        continue;
      end if;

      -- Eligibility for the month
      if emp.original_hire_date is null or emp.original_hire_date > v_month_end then
        v_skipped := v_skipped + 1; continue;
      end if;
      if v_rule.min_service_months > 0
         and emp.original_hire_date + (v_rule.min_service_months || ' months')::interval
             > v_month_end then
        v_skipped := v_skipped + 1; continue;
      end if;
      if emp.employment_status = 'probation' and not v_rule.accrue_during_probation then
        v_skipped := v_skipped + 1; continue;
      end if;
      if emp.employment_status = 'suspended' and not v_rule.accrue_during_suspension then
        v_skipped := v_skipped + 1; continue;
      end if;

      -- Completed vs partial month
      if emp.original_hire_date > v_month_start then
        v_amount := case v_rule.partial_month_treatment
          when 'full' then v_rule.accrual_amount
          when 'half' then round(v_rule.accrual_amount / 2, 2)
          when 'pro_rata_days' then round(
            v_rule.accrual_amount
            * (v_month_end - emp.original_hire_date + 1)::numeric
            / (v_month_end - v_month_start + 1)::numeric, 2)
          else 0 end;
      else
        v_amount := v_rule.accrual_amount;
      end if;

      if v_amount <= 0 then
        v_skipped := v_skipped + 1; continue;
      end if;

      -- Maximum balance cap
      if v_rule.max_balance_days is not null then
        declare v_avail numeric;
        begin
          select available into v_avail from public.leave_balance_projections
          where employee_id = emp.id and leave_type_id = v_type.id
            and leave_year_id = app.get_leave_year(emp.company_id, v_month_end);
          if coalesce(v_avail, 0) + v_amount > v_rule.max_balance_days then
            v_amount := greatest(0, v_rule.max_balance_days - coalesce(v_avail, 0));
          end if;
        end;
      end if;
      if v_amount <= 0 then v_skipped := v_skipped + 1; continue; end if;

      v_key := 'accrual:' || emp.id || ':' || v_type.id || ':' || v_rule.id || ':'
               || to_char(v_month_start, 'YYYY-MM');
      if p_dry_run then
        if exists (select 1 from public.leave_ledger where idempotency_key = v_key) then
          v_skipped := v_skipped + 1;
        else
          v_processed := v_processed + 1;
        end if;
      else
        if exists (select 1 from public.leave_ledger where idempotency_key = v_key) then
          v_skipped := v_skipped + 1;
        else
          perform app.post_leave_txn(
            emp.id, v_type.id, 'accrual', v_amount, v_month_end, v_key, v_rule.id,
            'accrual_job', null, 'Monthly accrual ' || to_char(v_month_start, 'YYYY-MM'));
          v_processed := v_processed + 1;
        end if;
      end if;
    end loop;
  end loop;

  return jsonb_build_object(
    'period', to_char(v_month_start, 'YYYY-MM'),
    'processed', v_processed, 'skipped', v_skipped, 'dry_run', p_dry_run);
end;
$$;

grant execute on function public.run_leave_accrual(date, uuid, boolean)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Carry-forward and expiry jobs
-- ---------------------------------------------------------------------------
create or replace function public.run_leave_carry_forward(
  p_from_year uuid, p_dry_run boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_year public.leave_years%rowtype;
  v_to_year uuid;
  v_processed int := 0;
  v_skipped int := 0;
  bal record;
  v_rule public.leave_policy_rules%rowtype;
  v_amount numeric;
  v_expiry date;
  v_ledger uuid;
begin
  select * into v_year from public.leave_years where id = p_from_year;
  if not found then raise exception 'Leave year not found' using errcode = 'P0002'; end if;
  if auth.uid() is not null
     and not app.has_permission_in_company('leave.admin', v_year.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  v_to_year := app.get_leave_year(v_year.company_id, v_year.end_date + 1);

  for bal in
    select pr.* from public.leave_balance_projections pr
    join public.employees e on e.id = pr.employee_id and e.record_status = 'active'
    where pr.leave_year_id = p_from_year and pr.available > 0
  loop
    select r.* into v_rule
    from public.leave_policy_rules r
    where r.id = app.resolve_leave_policy_rule(bal.employee_id, bal.leave_type_id, v_year.end_date);
    if v_rule.id is null or v_rule.carry_forward_max_days <= 0 then
      v_skipped := v_skipped + 1; continue;
    end if;

    v_amount := least(bal.available, v_rule.carry_forward_max_days);
    if v_amount <= 0 then v_skipped := v_skipped + 1; continue; end if;
    v_expiry := case when v_rule.carry_forward_expiry_months is not null
      then (v_year.end_date + 1 + (v_rule.carry_forward_expiry_months || ' months')::interval)::date
      end;

    if p_dry_run then
      v_processed := v_processed + 1; continue;
    end if;

    v_ledger := app.post_leave_txn(
      bal.employee_id, bal.leave_type_id, 'carry_forward', v_amount,
      v_year.end_date + 1,
      'cf:' || bal.employee_id || ':' || bal.leave_type_id || ':' || p_from_year,
      v_rule.id, 'carry_forward', p_from_year,
      'Carry-forward from ' || v_year.label);

    insert into public.leave_carry_forwards (
      company_id, employee_id, leave_type_id, from_year_id, to_year_id,
      amount, expiry_date, ledger_id
    ) values (
      v_year.company_id, bal.employee_id, bal.leave_type_id, p_from_year,
      v_to_year, v_amount, v_expiry, v_ledger
    )
    on conflict (employee_id, leave_type_id, from_year_id) do nothing;

    v_processed := v_processed + 1;
  end loop;

  return jsonb_build_object('processed', v_processed, 'skipped', v_skipped,
                            'dry_run', p_dry_run);
end;
$$;

grant execute on function public.run_leave_carry_forward(uuid, boolean)
  to authenticated, service_role;

create or replace function public.run_carry_forward_expiry(p_as_of date default current_date)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_processed int := 0;
  cf record;
  v_taken_since numeric;
  v_expire numeric;
begin
  if auth.uid() is not null and not app.has_permission('leave.admin') then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  for cf in
    select * from public.leave_carry_forwards
    where expiry_date is not null and expiry_date < p_as_of
      and expired_ledger_id is null
  loop
    -- Days taken since the new year began count against carry-forward first.
    select coalesce(-sum(amount), 0) into v_taken_since
    from public.leave_ledger
    where employee_id = cf.employee_id and leave_type_id = cf.leave_type_id
      and leave_year_id = cf.to_year_id and txn_type = 'approved_deduction';

    v_expire := greatest(0, cf.amount - v_taken_since);
    if v_expire > 0 then
      update public.leave_carry_forwards
         set expired_ledger_id = app.post_leave_txn(
           cf.employee_id, cf.leave_type_id, 'carry_forward_expiry', -v_expire,
           cf.expiry_date, 'cfexp:' || cf.id, null, 'carry_forward', cf.id,
           'Unused carry-forward expired')
       where id = cf.id;
      v_processed := v_processed + 1;
    else
      update public.leave_carry_forwards
         set expired_ledger_id = ledger_id  -- nothing to expire; mark handled
       where id = cf.id;
    end if;
  end loop;

  return jsonb_build_object('expired', v_processed);
end;
$$;

grant execute on function public.run_carry_forward_expiry(date)
  to authenticated, service_role;
