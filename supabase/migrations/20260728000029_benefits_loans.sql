-- =============================================================================
-- Phase 4 / Migration 29: benefits, loans, and salary advances
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Benefits
-- ---------------------------------------------------------------------------
create table public.benefit_types (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references public.companies (id),
  code        text not null,
  name        text not null,
  category    text not null default 'other' check (category in
                ('medical_aid','pension','funeral','life_insurance','vehicle',
                 'housing','transport','fuel','airtime','meals','education',
                 'wellness','other')),
  is_archived boolean not null default false,
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

create unique index uq_benefit_types_scope
  on public.benefit_types (
    coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create table public.benefit_plans (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies (id),
  benefit_type_id   uuid not null references public.benefit_types (id),
  provider          text,
  name              text not null,
  employee_amount   numeric(14,2) not null default 0,
  employer_amount   numeric(14,2) not null default 0,
  employee_percent  numeric(7,4),
  employer_percent  numeric(7,4),
  currency_code     text not null default 'USD',
  -- Payroll wiring: which deduction/earning types carry the amounts
  deduction_type_id uuid references public.deduction_types (id),
  earning_type_id   uuid references public.earning_types (id),
  waiting_period_months integer not null default 0,
  effective_from    date not null default current_date,
  effective_to      date,
  is_archived       boolean not null default false,
  created_by        uuid references auth.users (id),
  created_at        timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_benefit_plans_company on public.benefit_plans (company_id);

create table public.employee_benefits (
  id             uuid primary key default gen_random_uuid(),
  employee_id    uuid not null references public.employees (id) on delete cascade,
  company_id     uuid not null references public.companies (id),
  benefit_plan_id uuid not null references public.benefit_plans (id),
  dependants_count integer not null default 0 check (dependants_count >= 0),
  employee_amount_override numeric(14,2),
  employer_amount_override numeric(14,2),
  effective_from date not null default current_date,
  effective_to   date,
  status         text not null default 'active'
                 check (status in ('active','suspended','ended')),
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_employee_benefits_employee
  on public.employee_benefits (employee_id, effective_from desc);

-- ---------------------------------------------------------------------------
-- Loans and advances
-- ---------------------------------------------------------------------------
create table public.loan_types (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  code            text not null,
  name            text not null,
  interest_method text not null default 'none'
                  check (interest_method in ('none','flat','reducing_balance')),
  interest_rate_percent numeric(7,4) not null default 0,
  max_amount      numeric(14,2),
  max_term_months integer,
  -- Instalments may not exceed this share of net pay (affordability guard)
  max_percent_of_net numeric(5,2) not null default 33.33,
  requires_guarantor boolean not null default false,
  deduction_type_id uuid references public.deduction_types (id),
  is_archived     boolean not null default false,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  unique (company_id, code)
);

create table public.employee_loans (
  id                uuid primary key default gen_random_uuid(),
  employee_id       uuid not null references public.employees (id),
  company_id        uuid not null references public.companies (id),
  loan_type_id      uuid not null references public.loan_types (id),
  reference         text not null,
  principal         numeric(14,2) not null check (principal > 0),
  interest_rate_percent numeric(7,4) not null default 0,
  interest_method   text not null default 'none'
                    check (interest_method in ('none','flat','reducing_balance')),
  total_repayable   numeric(14,2) not null,
  instalment_amount numeric(14,2) not null check (instalment_amount > 0),
  term_months       integer not null check (term_months > 0),
  currency_code     text not null default 'USD',
  start_date        date not null,
  end_date          date,
  guarantor_name    text,
  guarantor_contact text,
  document_id       uuid references public.documents (id),
  purpose           text,
  status            text not null default 'pending' check (status in
                      ('pending','approved','rejected','active','settled',
                       'written_off','cancelled')),
  balance           numeric(14,2) not null default 0,
  requested_by      uuid not null references public.profiles (id),
  approved_by       uuid references public.profiles (id),
  approved_at       timestamptz,
  decision_note     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_loans_employee on public.employee_loans (employee_id, status);
create index idx_loans_active on public.employee_loans (company_id, status)
  where status = 'active';

create trigger trg_loans_updated
  before update on public.employee_loans
  for each row execute function app.set_updated_at();

create table public.loan_repayment_schedules (
  id             uuid primary key default gen_random_uuid(),
  loan_id        uuid not null references public.employee_loans (id) on delete cascade,
  instalment_no  integer not null,
  due_date       date not null,
  principal_due  numeric(14,2) not null default 0,
  interest_due   numeric(14,2) not null default 0,
  total_due      numeric(14,2) not null,
  status         text not null default 'scheduled'
                 check (status in ('scheduled','paid','partial','waived','skipped')),
  unique (loan_id, instalment_no)
);

create index idx_loan_schedule_due on public.loan_repayment_schedules (due_date, status);

-- Repayments are append-only facts (usually created by a payroll run)
create table public.loan_repayments (
  id            uuid primary key default gen_random_uuid(),
  loan_id       uuid not null references public.employee_loans (id) on delete cascade,
  schedule_id   uuid references public.loan_repayment_schedules (id),
  amount        numeric(14,2) not null check (amount > 0),
  principal_part numeric(14,2) not null default 0,
  interest_part numeric(14,2) not null default 0,
  paid_on       date not null default current_date,
  source        text not null default 'payroll'
                check (source in ('payroll','manual','final_settlement','write_off')),
  payroll_run_id uuid,                     -- FK added with payroll_runs
  balance_after numeric(14,2) not null,
  idempotency_key text not null unique,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now()
);

create index idx_loan_repayments_loan on public.loan_repayments (loan_id, paid_on desc);

create trigger trg_loan_repayments_append_only
  before update or delete on public.loan_repayments
  for each row execute function app.forbid_change();

create table public.salary_advance_requests (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.employees (id),
  company_id    uuid not null references public.companies (id),
  amount        numeric(14,2) not null check (amount > 0),
  currency_code text not null default 'USD',
  reason        text not null,
  recover_in_period_id uuid references public.payroll_periods (id),
  status        text not null default 'pending' check (status in
                  ('pending','approved','rejected','recovered','cancelled')),
  requested_by  uuid not null references public.profiles (id),
  decided_by    uuid references public.profiles (id),
  decided_at    timestamptz,
  decision_note text,
  created_at    timestamptz not null default now()
);

create index idx_advances_company on public.salary_advance_requests (company_id, status);

-- ---------------------------------------------------------------------------
-- Loan approval: build the schedule atomically
-- ---------------------------------------------------------------------------
create or replace function public.decide_employee_loan(
  p_loan uuid, p_action text, p_note text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_loan public.employee_loans%rowtype;
  v_emp public.employees%rowtype;
  v_monthly numeric;
  v_principal_part numeric;
  v_interest_part numeric;
  v_balance numeric;
  i integer;
begin
  select * into v_loan from public.employee_loans where id = p_loan for update;
  if not found then raise exception 'Loan not found' using errcode = 'P0002'; end if;
  if v_loan.status <> 'pending' then
    raise exception 'Loan is % and cannot be decided', v_loan.status using errcode = '22000';
  end if;
  select * into v_emp from public.employees where id = v_loan.employee_id;

  if v_emp.profile_id = auth.uid() then
    raise exception 'You cannot approve your own loan' using errcode = '42501';
  end if;
  if not app.has_permission_in_company('loans.manage', v_loan.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if p_action = 'reject' then
    update public.employee_loans
       set status = 'rejected', approved_by = auth.uid(), approved_at = now(),
           decision_note = p_note
     where id = p_loan;
    return 'rejected';
  end if;

  -- Build the repayment schedule
  v_balance := v_loan.total_repayable;
  v_monthly := v_loan.instalment_amount;
  for i in 1..v_loan.term_months loop
    if v_loan.interest_method = 'none' then
      v_interest_part := 0;
      v_principal_part := least(v_monthly, v_balance);
    elsif v_loan.interest_method = 'flat' then
      v_interest_part := round(v_loan.principal * v_loan.interest_rate_percent
                               / 100 / v_loan.term_months, 2);
      v_principal_part := least(v_monthly - v_interest_part, v_balance - v_interest_part);
    else -- reducing balance
      v_interest_part := round(v_balance * v_loan.interest_rate_percent / 100 / 12, 2);
      v_principal_part := least(v_monthly - v_interest_part, v_balance - v_interest_part);
    end if;

    insert into public.loan_repayment_schedules (
      loan_id, instalment_no, due_date, principal_due, interest_due, total_due
    ) values (
      p_loan, i,
      (v_loan.start_date + ((i - 1) || ' months')::interval)::date,
      greatest(v_principal_part, 0), greatest(v_interest_part, 0),
      least(v_monthly, v_balance)
    );
    v_balance := round(v_balance - least(v_monthly, v_balance), 2);
    exit when v_balance <= 0;
  end loop;

  update public.employee_loans
     set status = 'active', approved_by = auth.uid(), approved_at = now(),
         decision_note = p_note, balance = total_repayable,
         end_date = (start_date + ((term_months - 1) || ' months')::interval)::date
   where id = p_loan;

  perform app.write_audit('loan.approved', 'employee_loans', p_loan,
    v_loan.company_id, null,
    jsonb_build_object('principal', v_loan.principal,
                       'term_months', v_loan.term_months), p_note);

  if v_emp.profile_id is not null then
    perform app.notify_user(v_emp.profile_id, 'loan.approved', 'Loan approved',
      'Repayments start ' || to_char(v_loan.start_date, 'DD/MM/YYYY'),
      v_loan.company_id, 'employee_loans', p_loan, '/payroll/loans', 'normal',
      'loan-approved:' || p_loan);
  end if;

  return 'approved';
end;
$$;

grant execute on function public.decide_employee_loan(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['benefit_types'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user())
             and (company_id is null or (select app.in_company_scope(company_id))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (case when company_id is null
               then (select app.has_permission('payroll.configure'))
               else (select app.has_permission_in_company('payroll.configure', company_id)) end)
      with check (case when company_id is null
               then (select app.has_permission('payroll.configure'))
               else (select app.has_permission_in_company('payroll.configure', company_id)) end)
    $p$, t, t);
  end loop;
end $$;

alter table public.benefit_plans enable row level security;
create policy benefit_plans_select on public.benefit_plans
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));
create policy benefit_plans_write on public.benefit_plans
  for all to authenticated
  using ((select app.has_permission_in_company('payroll.configure', company_id)))
  with check ((select app.has_permission_in_company('payroll.configure', company_id)));

alter table public.employee_benefits enable row level security;
create policy employee_benefits_select on public.employee_benefits
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('payroll.read', company_id))
         or (select app.has_permission_in_company('employees.read_compensation', company_id)));
create policy employee_benefits_write on public.employee_benefits
  for all to authenticated
  using ((select app.has_permission_in_company('payroll.configure', company_id)))
  with check ((select app.has_permission_in_company('payroll.configure', company_id)));

alter table public.loan_types enable row level security;
create policy loan_types_select on public.loan_types
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));
create policy loan_types_write on public.loan_types
  for all to authenticated
  using ((select app.has_permission_in_company('loans.manage', company_id)))
  with check ((select app.has_permission_in_company('loans.manage', company_id)));

alter table public.employee_loans enable row level security;
create policy loans_select on public.employee_loans
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('loans.read', company_id)));
create policy loans_insert on public.employee_loans
  for insert to authenticated
  with check (
    requested_by = auth.uid() and status = 'pending'
    and ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('loans.manage', company_id))));
create policy loans_update on public.employee_loans
  for update to authenticated
  using ((select app.has_permission_in_company('loans.manage', company_id)))
  with check ((select app.has_permission_in_company('loans.manage', company_id)));

alter table public.loan_repayment_schedules enable row level security;
create policy loan_schedule_select on public.loan_repayment_schedules
  for select to authenticated
  using (exists (select 1 from public.employee_loans l where l.id = loan_id
                 and ((select app.is_own_employee(l.employee_id))
                      or (select app.has_permission_in_company('loans.read', l.company_id)))));
create policy loan_schedule_write on public.loan_repayment_schedules
  for all to authenticated
  using (exists (select 1 from public.employee_loans l where l.id = loan_id
                 and (select app.has_permission_in_company('loans.manage', l.company_id))))
  with check (exists (select 1 from public.employee_loans l where l.id = loan_id
                 and (select app.has_permission_in_company('loans.manage', l.company_id))));

alter table public.loan_repayments enable row level security;
create policy loan_repayments_select on public.loan_repayments
  for select to authenticated
  using (exists (select 1 from public.employee_loans l where l.id = loan_id
                 and ((select app.is_own_employee(l.employee_id))
                      or (select app.has_permission_in_company('loans.read', l.company_id)))));

alter table public.salary_advance_requests enable row level security;
create policy advances_select on public.salary_advance_requests
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('loans.read', company_id)));
create policy advances_insert on public.salary_advance_requests
  for insert to authenticated
  with check (requested_by = auth.uid() and status = 'pending'
              and ((select app.is_own_employee(employee_id))
                   or (select app.has_permission_in_company('loans.manage', company_id))));
create policy advances_update on public.salary_advance_requests
  for update to authenticated
  using ((select app.has_permission_in_company('loans.manage', company_id)))
  with check ((select app.has_permission_in_company('loans.manage', company_id)));
