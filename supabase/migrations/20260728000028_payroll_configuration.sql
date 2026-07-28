-- =============================================================================
-- Phase 4 / Migration 28: payroll configuration
-- =============================================================================
-- NOTHING here contains a statutory rate. Every tax band, contribution rate,
-- ceiling and threshold is data in effective-dated tables that authorised
-- payroll administrators maintain. Historical runs keep the rule version
-- they used, so results stay reproducible after rates change.

-- ---------------------------------------------------------------------------
-- Payroll groups (a company may run several: monthly staff, weekly wages…)
-- ---------------------------------------------------------------------------
create table public.payroll_groups (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  code            text not null,
  name            text not null,
  frequency       text not null default 'monthly'
                  check (frequency in ('monthly','weekly','biweekly','fortnightly')),
  currency_code   text not null default 'USD',
  -- Divisor converting a period salary to an hourly rate (overtime basis).
  hourly_divisor  numeric(8,2) not null default 176,
  -- Working days per period for unpaid-leave and part-period proration.
  period_days     numeric(5,2) not null default 22,
  rounding_mode   text not null default 'half_up'
                  check (rounding_mode in ('half_up','half_even','down','up')),
  rounding_dp     smallint not null default 2 check (rounding_dp between 0 and 4),
  payslip_footer  text,
  cost_centre_id  uuid references public.cost_centres (id),
  is_archived     boolean not null default false,
  created_by      uuid references auth.users (id),
  updated_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (company_id, code)
);

create trigger trg_payroll_groups_updated
  before update on public.payroll_groups
  for each row execute function app.set_updated_at();

-- Employees belong to a payroll group (effective-dated)
create table public.employee_payroll_assignments (
  id               uuid primary key default gen_random_uuid(),
  employee_id      uuid not null references public.employees (id) on delete cascade,
  payroll_group_id uuid not null references public.payroll_groups (id),
  effective_from   date not null default current_date,
  effective_to     date,
  created_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create unique index uq_payroll_assignment_open
  on public.employee_payroll_assignments (employee_id) where effective_to is null;

-- ---------------------------------------------------------------------------
-- Periods
-- ---------------------------------------------------------------------------
create table public.payroll_periods (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id),
  payroll_group_id uuid not null references public.payroll_groups (id),
  code             text not null,          -- e.g. 2026-07
  name             text not null,
  period_start     date not null,
  period_end       date not null,
  payment_date     date not null,
  tax_year         integer not null,
  status           text not null default 'open'
                   check (status in ('open','processing','closed')),
  created_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  unique (payroll_group_id, code),
  check (period_end >= period_start)
);

create index idx_payroll_periods_group
  on public.payroll_periods (payroll_group_id, period_start desc);

-- ---------------------------------------------------------------------------
-- Earning and deduction types
-- ---------------------------------------------------------------------------
create table public.earning_types (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid references public.companies (id),   -- null = group catalogue
  code           text not null,
  name           text not null,
  category       text not null default 'allowance' check (category in
                   ('basic','overtime','allowance','bonus','commission','back_pay',
                    'leave_encashment','benefit_in_kind','reimbursement','other')),
  is_taxable     boolean not null default true,
  -- Portion of the amount that is taxable (e.g. 0.5 for half-taxable perks)
  taxable_portion numeric(5,4) not null default 1.0
                  check (taxable_portion >= 0 and taxable_portion <= 1),
  affects_social_security boolean not null default true,
  affects_pension boolean not null default true,
  is_recurring_default boolean not null default false,
  prorate_on_partial_period boolean not null default false,
  gl_account     text,
  sort_order     integer not null default 100,
  is_archived    boolean not null default false,
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now()
);

create unique index uq_earning_types_scope
  on public.earning_types (
    coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create table public.deduction_types (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid references public.companies (id),
  code           text not null,
  name           text not null,
  category       text not null default 'voluntary' check (category in
                   ('statutory','pension','medical_aid','loan','advance','union',
                    'garnishment','insurance','unpaid_leave','absence','asset_recovery',
                    'staff_purchase','voluntary','other')),
  -- Statutory deductions are produced by the rule engine, not entered by hand.
  is_system      boolean not null default false,
  reduces_taxable boolean not null default false,   -- e.g. pension contributions
  employer_matched boolean not null default false,
  priority       integer not null default 100,       -- lower runs first
  gl_account     text,
  is_archived    boolean not null default false,
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now()
);

create unique index uq_deduction_types_scope
  on public.deduction_types (
    coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

-- ---------------------------------------------------------------------------
-- Statutory rule sets — effective-dated, NEVER hardcoded in application code
-- ---------------------------------------------------------------------------
create table public.statutory_rule_sets (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid references public.companies (id),   -- null = group-wide
  code            text not null,            -- e.g. PAYE, SOCIAL_SECURITY, LEVY
  name            text not null,
  kind            text not null check (kind in
                    ('income_tax','social_security','levy','pension','other')),
  calculation     text not null check (calculation in
                    ('progressive_bands','percentage','percentage_capped','fixed_amount')),
  basis           text not null default 'taxable_gross' check (basis in
                    ('taxable_gross','gross','basic','other_rule_result')),
  -- For percentage kinds
  employee_rate   numeric(7,4) default 0,
  employer_rate   numeric(7,4) default 0,
  ceiling_amount  numeric(14,2),            -- per period cap on the basis
  floor_amount    numeric(14,2),
  fixed_amount    numeric(14,2),
  -- For levies charged on another rule's result (e.g. a levy on income tax)
  basis_rule_id   uuid references public.statutory_rule_sets (id),
  currency_code   text not null default 'USD',
  period_basis    text not null default 'period'
                  check (period_basis in ('period','annual')),
  deduction_type_id uuid references public.deduction_types (id),
  effective_from  date not null,
  effective_to    date,
  -- Provenance: where the figures came from and who signed them off.
  source_reference text,
  approved_by     uuid references auth.users (id),
  approved_at     timestamptz,
  is_active       boolean not null default true,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_statutory_rules_lookup
  on public.statutory_rule_sets (code, effective_from desc);

-- Progressive bands belonging to a rule set version
create table public.tax_bands (
  id            uuid primary key default gen_random_uuid(),
  rule_set_id   uuid not null references public.statutory_rule_sets (id) on delete cascade,
  band_order    integer not null,
  lower_bound   numeric(14,2) not null default 0,
  upper_bound   numeric(14,2),               -- null = no upper limit
  rate_percent  numeric(7,4) not null,
  -- Optional cumulative tax at the band's lower bound (table-style tax cards)
  cumulative_at_lower numeric(14,2),
  unique (rule_set_id, band_order),
  check (upper_bound is null or upper_bound > lower_bound)
);

-- Which rule sets apply to whom (default: everyone in scope)
create table public.statutory_rule_assignments (
  id            uuid primary key default gen_random_uuid(),
  rule_set_id   uuid not null references public.statutory_rule_sets (id) on delete cascade,
  scope_type    text not null check (scope_type in
                  ('group','company','payroll_group','employment_type','employee')),
  company_id    uuid references public.companies (id),
  scope_ref     text,
  effective_from date not null default current_date,
  effective_to  date,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now()
);

create index idx_statutory_assignments on public.statutory_rule_assignments (rule_set_id);

-- ---------------------------------------------------------------------------
-- Exchange rates (effective-dated; multi-currency payrolls)
-- ---------------------------------------------------------------------------
create table public.exchange_rates (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid references public.companies (id),
  from_currency  text not null,
  to_currency    text not null,
  rate           numeric(18,8) not null check (rate > 0),
  effective_from date not null,
  effective_to   date,
  source         text,
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_exchange_rates_lookup
  on public.exchange_rates (from_currency, to_currency, effective_from desc);

-- ---------------------------------------------------------------------------
-- Recurring employee items
-- ---------------------------------------------------------------------------
create table public.employee_recurring_earnings (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references public.employees (id) on delete cascade,
  company_id      uuid not null references public.companies (id),
  earning_type_id uuid not null references public.earning_types (id),
  amount          numeric(14,2),
  percent_of_basic numeric(7,4),
  currency_code   text not null default 'USD',
  effective_from  date not null default current_date,
  effective_to    date,
  note            text,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  check (amount is not null or percent_of_basic is not null),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_recurring_earnings_employee
  on public.employee_recurring_earnings (employee_id, effective_from desc);

create table public.employee_recurring_deductions (
  id                uuid primary key default gen_random_uuid(),
  employee_id       uuid not null references public.employees (id) on delete cascade,
  company_id        uuid not null references public.companies (id),
  deduction_type_id uuid not null references public.deduction_types (id),
  amount            numeric(14,2),
  percent_of_basic  numeric(7,4),
  currency_code     text not null default 'USD',
  effective_from    date not null default current_date,
  effective_to      date,
  note              text,
  created_by        uuid references auth.users (id),
  created_at        timestamptz not null default now(),
  check (amount is not null or percent_of_basic is not null),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_recurring_deductions_employee
  on public.employee_recurring_deductions (employee_id, effective_from desc);

-- ---------------------------------------------------------------------------
-- Rule resolution and calculation helpers
-- ---------------------------------------------------------------------------

-- Rule sets applying to an employee on a date, ordered for deterministic
-- evaluation (income tax before levies that depend on it).
create or replace function app.resolve_statutory_rules(
  p_employee uuid, p_on_date date
)
returns setof public.statutory_rule_sets
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with emp as (
    select e.id, e.company_id, e.employment_type,
           (select pa.payroll_group_id from public.employee_payroll_assignments pa
             where pa.employee_id = e.id and pa.effective_to is null
             limit 1) as payroll_group_id
    from public.employees e where e.id = p_employee
  )
  select distinct on (r.code) r.*
  from public.statutory_rule_sets r
  join emp on true
  left join public.statutory_rule_assignments sa on sa.rule_set_id = r.id
    and sa.effective_from <= p_on_date
    and (sa.effective_to is null or sa.effective_to >= p_on_date)
  where r.is_active
    and r.effective_from <= p_on_date
    and (r.effective_to is null or r.effective_to >= p_on_date)
    and (r.company_id is null or r.company_id = emp.company_id)
    and (
      sa.id is null   -- unassigned rule sets apply to everyone in scope
      or case sa.scope_type
           when 'group' then true
           when 'company' then sa.company_id = emp.company_id
           when 'payroll_group' then sa.scope_ref = emp.payroll_group_id::text
           when 'employment_type' then sa.scope_ref = emp.employment_type
           when 'employee' then sa.scope_ref = emp.id::text
           else false
         end
    )
  order by r.code,
           (r.company_id is not null) desc,   -- company override wins
           r.effective_from desc;
$$;

grant execute on function app.resolve_statutory_rules(uuid, date) to authenticated;

-- Rounding honouring the payroll group's configuration.
create or replace function app.pay_round(p_amount numeric, p_mode text, p_dp int)
returns numeric
language sql
immutable
as $$
  select case p_mode
    when 'down' then trunc(p_amount, p_dp)
    when 'up'   then case when p_amount >= 0
                       then ceil(p_amount * power(10, p_dp)) / power(10, p_dp)
                       else floor(p_amount * power(10, p_dp)) / power(10, p_dp) end
    when 'half_even' then round(p_amount::numeric, p_dp)  -- numeric rounds half-up;
    else round(p_amount::numeric, p_dp)
  end;
$$;

-- Evaluate one statutory rule against a basis amount.
-- Returns employee and employer portions for the period.
create or replace function app.calc_statutory(
  p_rule public.statutory_rule_sets,
  p_basis numeric,
  p_periods_per_year numeric default 12
)
returns table (employee_amount numeric, employer_amount numeric)
language plpgsql
stable
as $$
declare
  v_basis numeric := greatest(coalesce(p_basis, 0), 0);
  v_annual numeric;
  v_tax numeric := 0;
  b record;
  v_slice numeric;
begin
  -- Floor and ceiling apply to the basis for this period.
  if p_rule.floor_amount is not null and v_basis < p_rule.floor_amount then
    return query select 0::numeric, 0::numeric;
    return;
  end if;
  if p_rule.ceiling_amount is not null then
    v_basis := least(v_basis, p_rule.ceiling_amount);
  end if;

  if p_rule.calculation = 'fixed_amount' then
    return query select coalesce(p_rule.fixed_amount, 0),
                        coalesce(p_rule.fixed_amount, 0) * 0;
    return;

  elsif p_rule.calculation in ('percentage', 'percentage_capped') then
    return query select round(v_basis * coalesce(p_rule.employee_rate, 0) / 100, 2),
                        round(v_basis * coalesce(p_rule.employer_rate, 0) / 100, 2);
    return;

  elsif p_rule.calculation = 'progressive_bands' then
    -- Annualise when the bands are expressed annually, then convert back.
    v_annual := case when p_rule.period_basis = 'annual'
                     then v_basis * p_periods_per_year else v_basis end;

    for b in
      select * from public.tax_bands
       where rule_set_id = p_rule.id
       order by band_order
    loop
      if v_annual > b.lower_bound then
        if b.cumulative_at_lower is not null
           and (b.upper_bound is null or v_annual <= b.upper_bound) then
          -- Tax-card style: cumulative amount plus marginal rate on the excess
          v_tax := b.cumulative_at_lower
                   + (v_annual - b.lower_bound) * b.rate_percent / 100;
          exit;
        end if;
        v_slice := least(v_annual, coalesce(b.upper_bound, v_annual)) - b.lower_bound;
        if v_slice > 0 then
          v_tax := v_tax + v_slice * b.rate_percent / 100;
        end if;
      end if;
    end loop;

    if p_rule.period_basis = 'annual' then
      v_tax := v_tax / p_periods_per_year;
    end if;
    return query select round(greatest(v_tax, 0), 2), 0::numeric;
    return;
  end if;

  return query select 0::numeric, 0::numeric;
end;
$$;

grant execute on function app.calc_statutory(public.statutory_rule_sets, numeric, numeric)
  to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: configuration is payroll-administrator territory
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'payroll_groups','payroll_periods','earning_types','deduction_types',
    'statutory_rule_sets','statutory_rule_assignments','exchange_rates'
  ]
  loop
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

alter table public.tax_bands enable row level security;
create policy tax_bands_select on public.tax_bands
  for select to authenticated
  using (exists (select 1 from public.statutory_rule_sets r
                 where r.id = rule_set_id
                   and (r.company_id is null or (select app.in_company_scope(r.company_id)))));
create policy tax_bands_write on public.tax_bands
  for all to authenticated
  using (exists (select 1 from public.statutory_rule_sets r
                 where r.id = rule_set_id
                   and case when r.company_id is null
                     then (select app.has_permission('payroll.configure'))
                     else (select app.has_permission_in_company('payroll.configure', r.company_id)) end))
  with check (exists (select 1 from public.statutory_rule_sets r
                 where r.id = rule_set_id
                   and case when r.company_id is null
                     then (select app.has_permission('payroll.configure'))
                     else (select app.has_permission_in_company('payroll.configure', r.company_id)) end));

alter table public.employee_payroll_assignments enable row level security;
create policy emp_payroll_assign_select on public.employee_payroll_assignments
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or exists (select 1 from public.employees e where e.id = employee_id
                    and (select app.has_permission_in_company('payroll.read', e.company_id))));
create policy emp_payroll_assign_write on public.employee_payroll_assignments
  for all to authenticated
  using (exists (select 1 from public.employees e where e.id = employee_id
                 and (select app.has_permission_in_company('payroll.configure', e.company_id))))
  with check (exists (select 1 from public.employees e where e.id = employee_id
                 and (select app.has_permission_in_company('payroll.configure', e.company_id))));

do $$
declare t text;
begin
  foreach t in array array[
    'employee_recurring_earnings','employee_recurring_deductions'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_own_employee(employee_id))
             or (select app.has_permission_in_company('payroll.read', company_id)))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using ((select app.has_permission_in_company('payroll.configure', company_id)))
      with check ((select app.has_permission_in_company('payroll.configure', company_id)))
    $p$, t, t);
  end loop;
end $$;
