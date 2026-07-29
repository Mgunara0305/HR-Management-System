-- =============================================================================
-- Phase 7 / Migration 67: offboarding — clearances, final leave and pay,
-- assets, handover, access removal, exit interviews and archive (OFF-001)
-- =============================================================================
--
-- Offboarding is where every other module has to settle up, and where things
-- go wrong quietly: an ex-employee still holding a laptop, an account still
-- live three months later, a final payment made before anyone checked what was
-- owed in either direction.
--
-- So clearance items are generated from what the other modules actually say is
-- outstanding — assets still issued, leave balance, live loans — rather than
-- typed into a checklist someone ticks. And final pay cannot be released while
-- a mandatory clearance is open.
--
-- The exit interview is deliberately separated from the rest: it is the one
-- part where somebody says what they really think, and it is restricted.

create table public.offboarding_cases (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  reference     text,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  reason        text not null
                check (reason in
                  ('resignation','dismissal','redundancy','retirement',
                   'end_of_contract','death','abscondment','mutual','other')),
  reason_detail text,
  notice_given_on date,
  last_working_day date not null,
  termination_date date not null,
  notice_period_days integer,
  notice_worked boolean,
  payment_in_lieu boolean not null default false,
  -- Whether the person may be re-engaged is a judgement with consequences,
  -- so it carries its reasoning.
  eligible_for_rehire boolean,
  rehire_note   text,
  handover_to_employee_id uuid references public.employees (id),
  handover_notes text,
  status        text not null default 'initiated'
                check (status in
                  ('initiated','in_progress','clearance_complete','final_pay_pending',
                   'completed','cancelled')),
  initiated_by  uuid references auth.users (id),
  initiated_at  timestamptz not null default now(),
  completed_at  timestamptz,
  completed_by  uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, reference),
  check (termination_date >= last_working_day - 365),
  check (last_working_day <= termination_date + 365)
);

create index idx_offboarding_cases_employee
  on public.offboarding_cases (employee_id);
create index idx_offboarding_cases_company
  on public.offboarding_cases (company_id, status);

create unique index uq_offboarding_active
  on public.offboarding_cases (employee_id)
  where status not in ('cancelled','completed');

create trigger trg_offboarding_cases_updated
  before update on public.offboarding_cases
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Clearance
-- ---------------------------------------------------------------------------
create table public.clearance_items (
  id            uuid primary key default gen_random_uuid(),
  offboarding_id uuid not null references public.offboarding_cases (id) on delete cascade,
  area          text not null
                check (area in
                  ('assets','it_access','finance','payroll','hr','line_manager',
                   'facilities','security','library','other')),
  item          text not null,
  detail        text,
  -- Where the item came from, so a clearance list is evidence rather than a
  -- form someone filled in.
  source        text not null default 'manual'
                check (source in ('manual','asset','leave','loan','payroll','access')),
  source_id     uuid,
  is_mandatory  boolean not null default true,
  owner_employee_id uuid references public.employees (id),
  status        text not null default 'outstanding'
                check (status in ('outstanding','in_progress','cleared','waived','not_applicable')),
  cleared_by    uuid references auth.users (id),
  cleared_at    timestamptz,
  clearance_note text,
  waiver_reason text,
  amount_outstanding numeric(16,2),
  currency_code text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_clearance_items_case
  on public.clearance_items (offboarding_id, status);

create trigger trg_clearance_items_updated
  before update on public.clearance_items
  for each row execute function app.set_updated_at();

create or replace function app.guard_clearance_item()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.status = 'cleared' and old.status is distinct from 'cleared' then
    new.cleared_at := coalesce(new.cleared_at, now());
    new.cleared_by := coalesce(new.cleared_by, auth.uid());
  end if;

  if new.status = 'waived' and coalesce(length(trim(new.waiver_reason)), 0) < 5 then
    raise exception 'Waiving a clearance item requires a reason'
      using errcode = '22000';
  end if;

  return new;
end;
$$;

create trigger trg_clearance_items_guard
  before update on public.clearance_items
  for each row execute function app.guard_clearance_item();

-- ---------------------------------------------------------------------------
-- Building the clearance list from what the other modules actually say
-- ---------------------------------------------------------------------------
create or replace function public.generate_clearance_list(p_case uuid)
returns integer
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_case public.offboarding_cases;
  v_added int := 0;
  r record;
  v_leave numeric;
begin
  select * into v_case from public.offboarding_cases where id = p_case;
  if not found then
    raise exception 'Offboarding case not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('offboarding.manage', v_case.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  -- Assets still issued, one item each, named so the person clearing it knows
  -- exactly what to look for.
  for r in select * from public.outstanding_assets(v_case.employee_id) loop
    insert into public.clearance_items
      (offboarding_id, area, item, detail, source, source_id, is_mandatory)
    values
      (p_case, 'assets',
       'Return ' || r.asset_name || ' (' || r.asset_tag || ')',
       'Issued on ' || to_char(r.issued_on, 'DD Mon YYYY'),
       'asset', r.assignment_id, true)
    on conflict do nothing;
    v_added := v_added + 1;
  end loop;

  -- An outstanding loan balance is money owed and has to be settled or
  -- recovered from the final payment.
  for r in
    select l.id, l.balance, l.currency_code, t.name
    from public.employee_loans l
    join public.loan_types t on t.id = l.loan_type_id
    where l.employee_id = v_case.employee_id
      and l.status = 'active' and l.balance > 0
  loop
    insert into public.clearance_items
      (offboarding_id, area, item, detail, source, source_id, is_mandatory,
       amount_outstanding, currency_code)
    values
      (p_case, 'finance', 'Settle outstanding ' || r.name,
       'Balance to recover from the final payment.',
       'loan', r.id, true, r.balance, r.currency_code)
    on conflict do nothing;
    v_added := v_added + 1;
  end loop;

  -- The leave balance is either paid out or already overdrawn. Either way it
  -- belongs in the final calculation, so it is stated rather than assumed.
  select coalesce(sum(balance_days), 0) into v_leave
  from public.leave_balances
  where employee_id = v_case.employee_id;

  insert into public.clearance_items
    (offboarding_id, area, item, detail, source, is_mandatory)
  values
    (p_case, 'payroll', 'Settle the leave balance',
     'Recorded balance at initiation: ' || round(v_leave, 2) || ' day(s).',
     'leave', true)
  on conflict do nothing;
  v_added := v_added + 1;

  -- The standard items every leaver needs, whatever else is outstanding.
  for r in
    select * from (values
      ('it_access', 'Disable system accounts and revoke access', true),
      ('it_access', 'Recover email and redirect where agreed', true),
      ('security',  'Return access card and keys', true),
      ('hr',        'Complete the handover', true),
      ('hr',        'Offer an exit interview', false),
      ('payroll',   'Calculate and approve the final payment', true)
    ) as v(area, item, mandatory)
  loop
    insert into public.clearance_items
      (offboarding_id, area, item, source, is_mandatory)
    values (p_case, r.area, r.item, 'manual', r.mandatory)
    on conflict do nothing;
    v_added := v_added + 1;
  end loop;

  update public.offboarding_cases set status = 'in_progress' where id = p_case;

  perform app.write_audit(
    'generate_clearance', 'offboarding_case', p_case, v_case.company_id, null,
    jsonb_build_object('items', v_added));

  return v_added;
end;
$$;

comment on function public.generate_clearance_list(uuid) is
  'OFF-001: builds the clearance list from what the asset, loan and leave records actually show is outstanding, plus the standard items.';

-- ---------------------------------------------------------------------------
-- Final settlement
-- ---------------------------------------------------------------------------
create table public.final_settlements (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  offboarding_id uuid not null references public.offboarding_cases (id) on delete cascade,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  -- Every component stated separately, because a single "final pay" figure is
  -- impossible for the person receiving it to check.
  outstanding_salary numeric(16,2) not null default 0,
  leave_days_paid numeric(8,2) not null default 0,
  leave_payment numeric(16,2) not null default 0,
  notice_payment numeric(16,2) not null default 0,
  severance_payment numeric(16,2) not null default 0,
  other_payments numeric(16,2) not null default 0,
  other_payments_note text,
  loan_recovery numeric(16,2) not null default 0,
  advance_recovery numeric(16,2) not null default 0,
  asset_recovery numeric(16,2) not null default 0,
  other_deductions numeric(16,2) not null default 0,
  other_deductions_note text,
  gross_payable numeric(16,2) not null default 0,
  total_deductions numeric(16,2) not null default 0,
  net_payable   numeric(16,2) not null default 0,
  currency_code text not null,
  calculation_note text,
  status        text not null default 'draft'
                check (status in ('draft','calculated','approved','paid','cancelled')),
  calculated_at timestamptz,
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  payroll_run_id uuid references public.payroll_runs (id),
  paid_on       date,
  payment_reference text,
  employee_acknowledged_at timestamptz,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (offboarding_id)
);

create index idx_final_settlements_employee
  on public.final_settlements (employee_id);

create trigger trg_final_settlements_updated
  before update on public.final_settlements
  for each row execute function app.set_updated_at();

-- Totals are derived, never typed.
create or replace function app.compute_final_settlement()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  new.gross_payable := new.outstanding_salary + new.leave_payment
                     + new.notice_payment + new.severance_payment
                     + new.other_payments;
  new.total_deductions := new.loan_recovery + new.advance_recovery
                        + new.asset_recovery + new.other_deductions;
  new.net_payable := new.gross_payable - new.total_deductions;
  return new;
end;
$$;

create trigger trg_final_settlements_compute
  before insert or update on public.final_settlements
  for each row execute function app.compute_final_settlement();

-- Final pay cannot be approved while a mandatory clearance is open, and an
-- approved settlement's figures are frozen.
create or replace function public.approve_final_settlement(
  p_settlement uuid,
  p_note       text default null
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_s public.final_settlements;
  v_open int;
begin
  select * into v_s from public.final_settlements where id = p_settlement;
  if not found then
    raise exception 'Settlement not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('offboarding.approve', v_s.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_s.status <> 'calculated' then
    raise exception 'Only a calculated settlement can be approved (this one is %).',
      v_s.status using errcode = '22000';
  end if;

  select count(*) into v_open
  from public.clearance_items
  where offboarding_id = v_s.offboarding_id
    and is_mandatory
    and status in ('outstanding','in_progress');

  if v_open > 0 then
    raise exception
      '% mandatory clearance item(s) are still open. Final pay cannot be approved until they are settled or waived with a reason.',
      v_open using errcode = '22000';
  end if;

  update public.final_settlements
     set status = 'approved', approved_by = auth.uid(), approved_at = now(),
         calculation_note = coalesce(p_note, calculation_note)
   where id = p_settlement;

  update public.offboarding_cases
     set status = 'final_pay_pending'
   where id = v_s.offboarding_id;

  perform app.write_audit(
    'approve', 'final_settlement', p_settlement, v_s.company_id,
    jsonb_build_object('status', v_s.status),
    jsonb_build_object('status', 'approved', 'net_payable', v_s.net_payable),
    p_note);

  return 'approved';
end;
$$;

comment on function public.approve_final_settlement(uuid, text) is
  'OFF-001: approves a final settlement only once every mandatory clearance item is cleared or waived with a reason.';

create or replace function app.guard_approved_settlement()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if old.status in ('approved','paid')
     and (new.gross_payable is distinct from old.gross_payable
          or new.total_deductions is distinct from old.total_deductions
          or new.net_payable is distinct from old.net_payable) then
    raise exception 'This settlement has been approved — its figures cannot be changed.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_final_settlements_approved
  before update on public.final_settlements
  for each row execute function app.guard_approved_settlement();

-- ---------------------------------------------------------------------------
-- Exit interview — restricted, because it is where people are candid
-- ---------------------------------------------------------------------------
create table public.exit_interviews (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  offboarding_id uuid not null references public.offboarding_cases (id) on delete cascade,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  conducted_on  date,
  conducted_by_employee_id uuid references public.employees (id),
  declined      boolean not null default false,
  primary_reason text,
  would_recommend boolean,
  would_return  boolean,
  what_worked   text,
  what_did_not  text,
  management_feedback text,
  suggestions   text,
  -- Feedback naming a manager is the most sensitive part of the record; the
  -- flag lets reporting exclude it from anything the manager could read.
  names_individuals boolean not null default false,
  share_with_manager boolean not null default false,
  document_id   uuid references public.documents (id),
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (offboarding_id)
);

create trigger trg_exit_interviews_updated
  before update on public.exit_interviews
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Completing an offboarding archives the employee record
-- ---------------------------------------------------------------------------
create or replace function public.complete_offboarding(
  p_case uuid,
  p_note text default null
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_case public.offboarding_cases;
  v_open int;
  v_settlement public.final_settlements;
begin
  select * into v_case from public.offboarding_cases where id = p_case;
  if not found then
    raise exception 'Offboarding case not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('offboarding.approve', v_case.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  select count(*) into v_open
  from public.clearance_items
  where offboarding_id = p_case
    and is_mandatory and status in ('outstanding','in_progress');
  if v_open > 0 then
    raise exception '% mandatory clearance item(s) are still open.', v_open
      using errcode = '22000';
  end if;

  select * into v_settlement from public.final_settlements
   where offboarding_id = p_case;
  if v_settlement.id is not null and v_settlement.status not in ('approved','paid') then
    raise exception 'The final settlement is % — it must be approved before the case is closed.',
      v_settlement.status using errcode = '22000';
  end if;

  update public.offboarding_cases
     set status = 'completed', completed_at = now(), completed_by = auth.uid()
   where id = p_case;

  -- Archive rather than delete: the history has to survive the person leaving.
  update public.employees
     set employment_status = case v_case.reason
                               when 'retirement' then 'retired'
                               when 'death' then 'deceased'
                               else 'terminated' end,
         record_status = 'archived',
         archived_at = now(),
         archived_by = auth.uid(),
         archive_reason = 'Offboarding completed: ' || v_case.reason
   where id = v_case.employee_id;

  perform app.write_audit(
    'complete', 'offboarding_case', p_case, v_case.company_id,
    jsonb_build_object('status', v_case.status),
    jsonb_build_object('status', 'completed', 'employee_id', v_case.employee_id,
                       'reason', v_case.reason),
    p_note);

  return 'completed';
end;
$$;

comment on function public.complete_offboarding(uuid, text) is
  'OFF-001: closes an offboarding once clearance is complete and the settlement approved, then archives the employee record rather than deleting it.';
