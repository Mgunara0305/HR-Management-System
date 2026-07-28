-- =============================================================================
-- Phase 4 / Migration 27: employee payroll master
-- =============================================================================
-- Deferred from Phase 2 by design: salary, bank, and statutory identifiers
-- are the most sensitive employee fields in the system, so they live in
-- dedicated tables behind their own permissions
-- (employees.read_compensation, employees.read_bank).

-- ---------------------------------------------------------------------------
-- Effective-dated compensation (salary history is the full set of rows)
-- ---------------------------------------------------------------------------
create table public.employee_compensation (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references public.employees (id) on delete cascade,
  company_id      uuid not null references public.companies (id),
  basic_salary    numeric(14,2) not null check (basic_salary >= 0),
  currency_code   text not null default 'USD',
  pay_frequency   text not null default 'monthly'
                  check (pay_frequency in ('monthly','weekly','biweekly','fortnightly')),
  effective_from  date not null,
  effective_to    date,
  change_reason   text,
  -- Hourly divisor for overtime: monthly salary / divisor = hourly rate.
  -- Null falls back to the payroll group setting.
  hourly_divisor  numeric(8,2),
  approved_by     uuid references auth.users (id),
  approved_at     timestamptz,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_compensation_employee
  on public.employee_compensation (employee_id, effective_from desc);
create unique index uq_compensation_open
  on public.employee_compensation (employee_id) where effective_to is null;

-- Compensation rows are the salary history: never edited, superseded instead.
create or replace function app.guard_compensation_history()
returns trigger
language plpgsql
as $$
begin
  -- Only closing an open row (setting effective_to) is permitted.
  if old.basic_salary is distinct from new.basic_salary
     or old.currency_code is distinct from new.currency_code
     or old.effective_from is distinct from new.effective_from
     or old.employee_id is distinct from new.employee_id then
    raise exception 'Compensation rows are historical; supersede with a new effective-dated row'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_compensation_history
  before update on public.employee_compensation
  for each row execute function app.guard_compensation_history();

create trigger trg_compensation_no_delete
  before delete on public.employee_compensation
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Bank accounts (one primary per employee)
-- ---------------------------------------------------------------------------
create table public.employee_bank_accounts (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references public.employees (id) on delete cascade,
  company_id      uuid not null references public.companies (id),
  bank_name       text not null,
  branch_name     text,
  branch_code     text,
  account_name    text not null,
  account_number  text not null,
  account_type    text not null default 'savings'
                  check (account_type in ('savings','current','transmission','other')),
  currency_code   text not null default 'USD',
  swift_code      text,
  is_primary      boolean not null default true,
  -- Split payments: percentage of net paid to this account (null = remainder)
  split_percent   numeric(5,2) check (split_percent is null or (split_percent > 0 and split_percent <= 100)),
  is_verified     boolean not null default false,
  verified_by     uuid references auth.users (id),
  verified_at     timestamptz,
  is_archived     boolean not null default false,
  created_by      uuid references auth.users (id),
  updated_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index idx_bank_accounts_employee on public.employee_bank_accounts (employee_id);
create unique index uq_bank_primary
  on public.employee_bank_accounts (employee_id) where is_primary and not is_archived;
-- Duplicate-account detection across the company (anomaly source).
create index idx_bank_account_number
  on public.employee_bank_accounts (company_id, account_number) where not is_archived;

create trigger trg_bank_accounts_updated
  before update on public.employee_bank_accounts
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Statutory registration details
-- ---------------------------------------------------------------------------
create table public.employee_statutory_details (
  employee_id        uuid primary key references public.employees (id) on delete cascade,
  company_id         uuid not null references public.companies (id),
  tax_number         text,
  tax_status         text not null default 'standard'
                     check (tax_status in ('standard','exempt','non_resident','directive')),
  tax_directive_rate numeric(5,2),
  social_security_number text,     -- NSSA or equivalent
  pension_number     text,
  pension_scheme     text,
  medical_aid_number text,
  medical_aid_scheme text,
  union_member       boolean not null default false,
  union_name         text,
  updated_by         uuid references auth.users (id),
  updated_at         timestamptz not null default now()
);

create trigger trg_statutory_details_updated
  before update on public.employee_statutory_details
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS — compensation and bank details are gated by their own permissions
-- ---------------------------------------------------------------------------
alter table public.employee_compensation enable row level security;

create policy compensation_select on public.employee_compensation
  for select to authenticated
  using (
    (select app.is_own_employee(employee_id))
    or (select app.has_permission_in_company('employees.read_compensation', company_id))
    or (select app.has_permission_in_company('payroll.read', company_id))
  );

create policy compensation_insert on public.employee_compensation
  for insert to authenticated
  with check ((select app.has_permission_in_company('employees.manage_compensation', company_id)));

create policy compensation_update on public.employee_compensation
  for update to authenticated
  using ((select app.has_permission_in_company('employees.manage_compensation', company_id)))
  with check ((select app.has_permission_in_company('employees.manage_compensation', company_id)));

alter table public.employee_bank_accounts enable row level security;

create policy bank_select on public.employee_bank_accounts
  for select to authenticated
  using (
    (select app.is_own_employee(employee_id))
    or (select app.has_permission_in_company('employees.read_bank', company_id))
    or (select app.has_permission_in_company('payroll.process', company_id))
  );

create policy bank_write on public.employee_bank_accounts
  for all to authenticated
  using ((select app.has_permission_in_company('employees.manage_bank', company_id)))
  with check ((select app.has_permission_in_company('employees.manage_bank', company_id)));

alter table public.employee_statutory_details enable row level security;

create policy statutory_select on public.employee_statutory_details
  for select to authenticated
  using (
    (select app.is_own_employee(employee_id))
    or (select app.has_permission_in_company('employees.read_compensation', company_id))
    or (select app.has_permission_in_company('payroll.read', company_id))
  );

create policy statutory_write on public.employee_statutory_details
  for all to authenticated
  using ((select app.has_permission_in_company('employees.manage_compensation', company_id)))
  with check ((select app.has_permission_in_company('employees.manage_compensation', company_id)));

-- ---------------------------------------------------------------------------
-- Compensation change: close the current row and open the new one atomically
-- ---------------------------------------------------------------------------
create or replace function public.set_employee_compensation(
  p_employee uuid,
  p_basic numeric,
  p_effective_from date,
  p_currency text default null,
  p_reason text default null,
  p_hourly_divisor numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_emp public.employees%rowtype;
  v_open public.employee_compensation%rowtype;
  v_id uuid;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  if not app.has_permission_in_company('employees.manage_compensation', v_emp.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if p_basic < 0 then
    raise exception 'Salary cannot be negative' using errcode = '22000';
  end if;

  select * into v_open from public.employee_compensation
   where employee_id = p_employee and effective_to is null
   for update;

  if found then
    if p_effective_from <= v_open.effective_from then
      raise exception 'The new effective date must follow the current one (%)',
        v_open.effective_from using errcode = '22000';
    end if;
    update public.employee_compensation
       set effective_to = p_effective_from - 1
     where id = v_open.id;
  end if;

  -- Pre-generated id: no RETURNING (ADR-011 discipline for gated tables).
  v_id := gen_random_uuid();
  insert into public.employee_compensation (
    id, employee_id, company_id, basic_salary, currency_code,
    effective_from, change_reason, hourly_divisor, approved_by, approved_at,
    created_by
  ) values (
    v_id, p_employee, v_emp.company_id, p_basic,
    coalesce(p_currency, v_open.currency_code, 'USD'),
    p_effective_from, p_reason, p_hourly_divisor, auth.uid(), now(), auth.uid()
  );

  -- History entry: amounts are deliberately NOT written to employee_history
  -- (it is readable by managers); the audit log carries the restricted detail.
  insert into public.employee_history (
    employee_id, company_id, change_type, new_values, effective_date,
    reason, requested_by, approved_by
  ) values (
    p_employee, v_emp.company_id, 'other',
    jsonb_build_object('event', 'compensation_changed'),
    p_effective_from, p_reason, auth.uid(), auth.uid()
  );

  perform app.write_audit('employee.compensation_changed', 'employee_compensation',
    v_id, v_emp.company_id,
    case when v_open.id is not null
      then jsonb_build_object('basic_salary', v_open.basic_salary) end,
    jsonb_build_object('basic_salary', p_basic), p_reason);

  return v_id;
end;
$$;

grant execute on function public.set_employee_compensation(uuid, numeric, date, text, text, numeric)
  to authenticated;
