-- =============================================================================
-- Phase 4 / Migration 30: payroll runs, snapshots, results, and outputs
-- =============================================================================
-- A run moves: draft → calculated → submitted → approved → locked → paid.
-- Once locked, every result row is immutable; changing anything requires a
-- controlled reopen that preserves the previous version.

create table public.payroll_runs (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id),
  payroll_group_id uuid not null references public.payroll_groups (id),
  period_id        uuid not null references public.payroll_periods (id),
  run_type         text not null default 'regular' check (run_type in
                     ('regular','off_cycle','bonus','final','correction','retroactive')),
  reference        text not null,
  status           text not null default 'draft' check (status in
                     ('draft','calculated','submitted','approved','locked',
                      'paid','archived','cancelled')),
  version          integer not null default 1,
  currency_code    text not null default 'USD',
  -- Control totals, recomputed on every calculation
  employee_count   integer not null default 0,
  total_gross      numeric(16,2) not null default 0,
  total_taxable    numeric(16,2) not null default 0,
  total_deductions numeric(16,2) not null default 0,
  total_employer   numeric(16,2) not null default 0,
  total_net        numeric(16,2) not null default 0,
  total_cost       numeric(16,2) not null default 0,
  calculated_at    timestamptz,
  calculated_by    uuid references auth.users (id),
  submitted_at     timestamptz,
  submitted_by     uuid references auth.users (id),
  approved_at      timestamptz,
  approved_by      uuid references auth.users (id),
  locked_at        timestamptz,
  locked_by        uuid references auth.users (id),
  paid_at          timestamptz,
  payment_reference text,
  notes            text,
  created_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_payroll_runs_period on public.payroll_runs (period_id, status);
-- Only one live regular run per period (duplicate-run guard).
create unique index uq_payroll_run_live_regular
  on public.payroll_runs (period_id)
  where run_type = 'regular'
    and status in ('draft','calculated','submitted','approved','locked','paid');

create trigger trg_payroll_runs_updated
  before update on public.payroll_runs
  for each row execute function app.set_updated_at();

-- Version history: a snapshot of control totals whenever a run is reopened
create table public.payroll_run_versions (
  id             uuid primary key default gen_random_uuid(),
  run_id         uuid not null references public.payroll_runs (id) on delete cascade,
  version        integer not null,
  status_at_close text not null,
  totals         jsonb not null,
  reason         text,
  reopened_by    uuid references auth.users (id),
  approved_by    uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  unique (run_id, version)
);

create trigger trg_run_versions_append_only
  before update or delete on public.payroll_run_versions
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Per-employee snapshot: everything needed to reproduce the calculation
-- ---------------------------------------------------------------------------
create table public.payroll_employee_snapshots (
  id                uuid primary key default gen_random_uuid(),
  run_id            uuid not null references public.payroll_runs (id) on delete cascade,
  employee_id       uuid not null references public.employees (id),
  company_id        uuid not null references public.companies (id),
  -- Frozen employee facts
  employee_number   text,
  full_name         text not null,
  job_title         text,
  department_id     uuid references public.departments (id),
  cost_centre_id    uuid references public.cost_centres (id),
  branch_id         uuid references public.branches (id),
  compensation_id   uuid references public.employee_compensation (id),
  basic_salary      numeric(14,2) not null default 0,
  currency_code     text not null default 'USD',
  bank_account_id   uuid references public.employee_bank_accounts (id),
  bank_name         text,
  bank_account_masked text,               -- never the full number
  tax_number        text,
  tax_status        text,
  -- Period participation
  days_worked       numeric(6,2),
  days_in_period    numeric(6,2),
  unpaid_days       numeric(6,2) not null default 0,
  proration_factor  numeric(7,6) not null default 1,
  -- Results
  gross             numeric(14,2) not null default 0,
  taxable_gross     numeric(14,2) not null default 0,
  total_deductions  numeric(14,2) not null default 0,
  total_employer    numeric(14,2) not null default 0,
  net_pay           numeric(14,2) not null default 0,
  cost_to_company   numeric(14,2) not null default 0,
  ytd_gross         numeric(16,2) not null default 0,
  ytd_taxable       numeric(16,2) not null default 0,
  ytd_tax           numeric(16,2) not null default 0,
  ytd_net           numeric(16,2) not null default 0,
  -- Reproducibility: the rule versions used
  rule_versions     jsonb not null default '{}'::jsonb,
  calculation_notes jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  unique (run_id, employee_id)
);

create index idx_snapshots_run on public.payroll_employee_snapshots (run_id);
create index idx_snapshots_employee
  on public.payroll_employee_snapshots (employee_id, created_at desc);

create table public.payroll_earnings (
  id              uuid primary key default gen_random_uuid(),
  snapshot_id     uuid not null references public.payroll_employee_snapshots (id) on delete cascade,
  run_id          uuid not null references public.payroll_runs (id) on delete cascade,
  earning_type_id uuid not null references public.earning_types (id),
  code            text not null,
  description     text not null,
  quantity        numeric(12,4),
  rate            numeric(14,4),
  amount          numeric(14,2) not null,
  taxable_amount  numeric(14,2) not null default 0,
  currency_code   text not null default 'USD',
  source_type     text,                    -- overtime_record, recurring, manual…
  source_id       uuid,
  created_at      timestamptz not null default now()
);

create index idx_payroll_earnings_snapshot on public.payroll_earnings (snapshot_id);

create table public.payroll_deductions (
  id                uuid primary key default gen_random_uuid(),
  snapshot_id       uuid not null references public.payroll_employee_snapshots (id) on delete cascade,
  run_id            uuid not null references public.payroll_runs (id) on delete cascade,
  deduction_type_id uuid not null references public.deduction_types (id),
  code              text not null,
  description       text not null,
  amount            numeric(14,2) not null,
  basis_amount      numeric(14,2),
  rule_set_id       uuid references public.statutory_rule_sets (id),
  currency_code     text not null default 'USD',
  source_type       text,
  source_id         uuid,
  created_at        timestamptz not null default now()
);

create index idx_payroll_deductions_snapshot on public.payroll_deductions (snapshot_id);

create table public.payroll_employer_contributions (
  id            uuid primary key default gen_random_uuid(),
  snapshot_id   uuid not null references public.payroll_employee_snapshots (id) on delete cascade,
  run_id        uuid not null references public.payroll_runs (id) on delete cascade,
  code          text not null,
  description   text not null,
  amount        numeric(14,2) not null,
  basis_amount  numeric(14,2),
  rule_set_id   uuid references public.statutory_rule_sets (id),
  currency_code text not null default 'USD',
  created_at    timestamptz not null default now()
);

create index idx_employer_contributions_snapshot
  on public.payroll_employer_contributions (snapshot_id);

-- Traceability: which approved source records fed this run
create table public.payroll_source_links (
  id           uuid primary key default gen_random_uuid(),
  run_id       uuid not null references public.payroll_runs (id) on delete cascade,
  snapshot_id  uuid references public.payroll_employee_snapshots (id) on delete cascade,
  source_type  text not null,             -- overtime_record, absence_record, loan…
  source_id    uuid not null,
  amount       numeric(14,2),
  note         text,
  created_at   timestamptz not null default now(),
  unique (run_id, source_type, source_id)
);

-- ---------------------------------------------------------------------------
-- Exceptions / anomalies
-- ---------------------------------------------------------------------------
create table public.payroll_exceptions (
  id           uuid primary key default gen_random_uuid(),
  run_id       uuid not null references public.payroll_runs (id) on delete cascade,
  snapshot_id  uuid references public.payroll_employee_snapshots (id) on delete cascade,
  employee_id  uuid references public.employees (id),
  code         text not null,             -- NEGATIVE_NET, MISSING_BANK, VARIANCE…
  severity     text not null default 'warning'
               check (severity in ('info','warning','blocker')),
  message      text not null,
  detail       jsonb not null default '{}'::jsonb,
  status       text not null default 'open'
               check (status in ('open','acknowledged','resolved')),
  acknowledged_by uuid references public.profiles (id),
  acknowledged_at timestamptz,
  note         text,
  created_at   timestamptz not null default now()
);

create index idx_payroll_exceptions_run on public.payroll_exceptions (run_id, severity, status);

create table public.payroll_approvals (
  id         uuid primary key default gen_random_uuid(),
  run_id     uuid not null references public.payroll_runs (id) on delete cascade,
  stage      text not null check (stage in ('submit','approve','lock','reopen','pay')),
  actor_id   uuid not null references public.profiles (id),
  action     text not null check (action in ('submitted','approved','rejected','locked','reopened','paid')),
  comment    text,
  totals     jsonb,
  acted_at   timestamptz not null default now()
);

create index idx_payroll_approvals_run on public.payroll_approvals (run_id, acted_at);

create trigger trg_payroll_approvals_append_only
  before update or delete on public.payroll_approvals
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Outputs
-- ---------------------------------------------------------------------------
create table public.payslips (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null references public.payroll_runs (id) on delete cascade,
  snapshot_id   uuid not null references public.payroll_employee_snapshots (id) on delete cascade,
  employee_id   uuid not null references public.employees (id),
  company_id    uuid not null references public.companies (id),
  period_code   text not null,
  payslip_number text not null,
  published     boolean not null default false,
  published_at  timestamptz,
  document_id   uuid references public.documents (id),
  created_at    timestamptz not null default now(),
  unique (run_id, employee_id),
  unique (company_id, payslip_number)
);

create index idx_payslips_employee on public.payslips (employee_id, created_at desc);

create table public.bank_payment_batches (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null references public.payroll_runs (id) on delete cascade,
  company_id    uuid not null references public.companies (id),
  reference     text not null,
  format        text not null default 'csv',
  currency_code text not null default 'USD',
  payment_date  date not null,
  item_count    integer not null default 0,
  total_amount  numeric(16,2) not null default 0,
  status        text not null default 'generated'
                check (status in ('generated','exported','submitted','confirmed','failed')),
  generated_by  uuid references auth.users (id),
  generated_at  timestamptz not null default now(),
  confirmed_at  timestamptz,
  unique (company_id, reference)
);

create table public.bank_payment_items (
  id            uuid primary key default gen_random_uuid(),
  batch_id      uuid not null references public.bank_payment_batches (id) on delete cascade,
  employee_id   uuid not null references public.employees (id),
  bank_name     text,
  branch_code   text,
  account_name  text not null,
  account_number text not null,
  amount        numeric(14,2) not null check (amount > 0),
  reference     text,
  created_at    timestamptz not null default now()
);

create index idx_bank_items_batch on public.bank_payment_items (batch_id);

create table public.accounting_journals (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null references public.payroll_runs (id) on delete cascade,
  company_id    uuid not null references public.companies (id),
  reference     text not null,
  journal_date  date not null,
  status        text not null default 'draft'
                check (status in ('draft','posted','exported')),
  total_debit   numeric(16,2) not null default 0,
  total_credit  numeric(16,2) not null default 0,
  generated_by  uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  unique (company_id, reference)
);

create table public.accounting_journal_lines (
  id            uuid primary key default gen_random_uuid(),
  journal_id    uuid not null references public.accounting_journals (id) on delete cascade,
  line_no       integer not null,
  gl_account    text not null,
  description   text not null,
  cost_centre_id uuid references public.cost_centres (id),
  debit         numeric(16,2) not null default 0,
  credit        numeric(16,2) not null default 0,
  unique (journal_id, line_no),
  check (debit = 0 or credit = 0)
);

-- Late FK from loan repayments to runs
alter table public.loan_repayments
  add constraint fk_loan_repayments_run
  foreign key (payroll_run_id) references public.payroll_runs (id);

-- ---------------------------------------------------------------------------
-- Immutability: locked results cannot change through any normal path
-- ---------------------------------------------------------------------------
create or replace function app.guard_locked_payroll()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_run uuid;
begin
  v_run := coalesce(
    case when tg_op = 'DELETE' then old.run_id else new.run_id end);
  select status into v_status from public.payroll_runs where id = v_run;
  if v_status in ('locked','paid','archived') then
    raise exception 'Payroll run is % — results are immutable. Reopen the run to change it.', v_status
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'payroll_employee_snapshots','payroll_earnings','payroll_deductions',
    'payroll_employer_contributions','payroll_source_links'
  ]
  loop
    execute format($p$
      create trigger trg_%I_locked
        before insert or update or delete on public.%I
        for each row execute function app.guard_locked_payroll()
    $p$, t, t);
  end loop;
end $$;

-- The run row itself: only the documented transitions may touch a locked run.
create or replace function app.guard_locked_run()
returns trigger
language plpgsql
as $$
begin
  if old.status in ('locked','paid','archived') then
    -- Permitted: lock→paid/archived, and reopen (handled by a definer fn
    -- that sets status back to draft while bumping the version).
    if new.status not in ('locked','paid','archived','draft') then
      raise exception 'Invalid transition from % to %', old.status, new.status
        using errcode = '22000';
    end if;
    if new.status = 'draft' and new.version <= old.version then
      raise exception 'Reopening must create a new version' using errcode = '22000';
    end if;
    -- Totals cannot be edited directly on a locked run.
    if new.status in ('locked','paid','archived')
       and (new.total_net is distinct from old.total_net
            or new.total_gross is distinct from old.total_gross
            or new.employee_count is distinct from old.employee_count) then
      raise exception 'Locked payroll totals are immutable' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_payroll_runs_locked
  before update on public.payroll_runs
  for each row execute function app.guard_locked_run();
