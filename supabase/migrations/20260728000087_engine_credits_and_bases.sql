-- =============================================================================
-- Phase 9 / Migration 87: the engine reads the catalogues, applies PAYE
-- credits, and charges employer-only levies on the wage bill
-- =============================================================================
--
-- Migration 85 described the statutory rules properly. This makes the engine
-- act on that description instead of on its own hardcoded lists.
--
-- What changes for a payslip:
--
--   * PAYE is reduced by the credits the employee is entitled to, and the
--     credit is recorded as its own line so the employee can see it.
--   * The AIDS levy is charged on PAYE **after** those credits. Previously it
--     was charged on tax before credits, which overstates it for everybody
--     entitled to one.
--   * ZIMDEF-style employer levies are charged once against the run's gross
--     wage bill rather than per employee, and produce no employee deduction.
--
-- What changes for maintenance: a new statutory rule is a row in
-- `statutory_rule_types` plus a rule set. Neither the ordering nor the basis
-- resolution enumerates anything any more.

-- ---------------------------------------------------------------------------
-- The credit an employee is entitled to under a given tax table
-- ---------------------------------------------------------------------------
create or replace function app.employee_tax_credit(
  p_employee uuid,
  p_rule_set uuid,
  p_on_date  date,
  p_periods_per_year numeric default 12
)
returns numeric
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select coalesce(sum(
    case when rc.period_basis = 'annual'
         then rc.amount / nullif(p_periods_per_year, 0)
         else rc.amount end
  ), 0)
  from public.employee_statutory_credits esc
  join public.statutory_rule_credits rc
    on rc.credit_type_id = esc.credit_type_id
   and rc.rule_set_id = p_rule_set
  where esc.employee_id = p_employee
    and esc.effective_from <= p_on_date
    and (esc.effective_to is null or esc.effective_to >= p_on_date)
    and rc.amount is not null;
$$;

comment on function app.employee_tax_credit(uuid, uuid, date, numeric) is
  'The fixed credits an employee is entitled to under a specific tax table, converted to the pay period. Credits are versioned with the table they belong to, so an old payroll run recalculated today still uses the credits that applied then.';

revoke all on function app.employee_tax_credit(uuid, uuid, date, numeric) from public, anon;
grant execute on function app.employee_tax_credit(uuid, uuid, date, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- Ordering, from the catalogue
-- ---------------------------------------------------------------------------
create or replace function app.resolve_statutory_rules_ordered(
  p_employee uuid, p_on_date date
)
returns table (
  rule public.statutory_rule_sets,
  sequence integer,
  resolution text,
  scope text
)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select r,
         t.calculation_sequence,
         b.resolution,
         t.scope
  from app.resolve_statutory_rules(p_employee, p_on_date) r
  join public.statutory_rule_types t on t.code = r.rule_type
  join public.statutory_calculation_bases b on b.code = r.calculation_base
  where t.is_active
  order by t.calculation_sequence, r.code;
$$;

comment on function app.resolve_statutory_rules_ordered(uuid, date) is
  'The statutory rules for an employee, ordered by the sequence declared on their type rather than by a CASE in the engine. Contributions that reduce taxable pay come before income tax; charges on the tax result come after it. Adding a rule between them is a matter of choosing a sequence number.';

revoke all on function app.resolve_statutory_rules_ordered(uuid, date) from public, anon;
grant execute on function app.resolve_statutory_rules_ordered(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Employer levies charged on the run rather than on a person
-- ---------------------------------------------------------------------------
create or replace function app.apply_run_level_levies(p_run uuid)
returns integer
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_run public.payroll_runs;
  v_rule record;
  v_wage_bill numeric;
  v_amount numeric;
  v_applied integer := 0;
begin
  select * into v_run from public.payroll_runs where id = p_run;
  if v_run.id is null then
    raise exception 'Unknown payroll run %', p_run using errcode = 'P0001';
  end if;

  -- The wage bill is the run's own gross, so it is consistent with whatever
  -- the run actually calculated rather than recomputed from a different rule.
  select coalesce(sum(s.gross), 0) into v_wage_bill
  from public.payroll_employee_snapshots s
  where s.run_id = p_run;

  -- Clear any previous application so recalculating a run does not accumulate.
  delete from public.payroll_employer_contributions
   where run_id = p_run and snapshot_id is null;

  for v_rule in
    select r.*, t.payslip_label
    from public.statutory_rule_sets r
    join public.statutory_rule_types t on t.code = r.rule_type
    join public.statutory_calculation_bases b on b.code = r.calculation_base
    where t.scope = 'per_run'
      and b.resolution = 'wage_bill'
      and r.is_active
      and t.is_active
      and r.effective_from <= v_run.created_at::date
      and (r.effective_to is null or r.effective_to >= v_run.created_at::date)
      and (r.company_id is null or r.company_id = v_run.company_id)
  loop
    v_amount := round(v_wage_bill * coalesce(v_rule.employer_rate, 0) / 100, 2);
    if v_amount <> 0 then
      insert into public.payroll_employer_contributions
        (snapshot_id, run_id, code, description, amount, basis_amount,
         rule_set_id, currency_code)
      values
        (null, p_run, v_rule.code, v_rule.name, v_amount, v_wage_bill,
         v_rule.id, v_rule.currency_code);
      v_applied := v_applied + 1;
    end if;
  end loop;

  return v_applied;
end;
$$;

comment on function app.apply_run_level_levies(uuid) is
  'Applies employer-only levies charged on the run''s gross wage bill — ZIMDEF and anything else declared per_run. These produce an employer cost and no employee deduction, which is why they cannot be expressed as a per-employee contribution.';

-- `snapshot_id` was mandatory because every contribution used to belong to an
-- employee. A wage-bill levy belongs to the run.
alter table public.payroll_employer_contributions
  alter column snapshot_id drop not null;

comment on column public.payroll_employer_contributions.snapshot_id is
  'Null for a levy charged on the run as a whole rather than on an individual (ZIMDEF and similar).';

revoke all on function app.apply_run_level_levies(uuid) from public, anon;
grant execute on function app.apply_run_level_levies(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Credits recorded on the payslip
-- ---------------------------------------------------------------------------
create table public.payroll_tax_credits (
  id            uuid primary key default gen_random_uuid(),
  snapshot_id   uuid not null references public.payroll_employee_snapshots (id) on delete cascade,
  run_id        uuid not null references public.payroll_runs (id) on delete cascade,
  credit_type_id text not null references public.statutory_credit_types (code),
  rule_set_id   uuid references public.statutory_rule_sets (id),
  amount        numeric(14,2) not null,
  currency_code text not null,
  created_at    timestamptz not null default now(),
  unique (snapshot_id, credit_type_id)
);

create index idx_payroll_tax_credits_run on public.payroll_tax_credits (run_id);
create index idx_payroll_tax_credits_snapshot on public.payroll_tax_credits (snapshot_id);
create index idx_payroll_tax_credits_type on public.payroll_tax_credits (credit_type_id);
create index idx_payroll_tax_credits_rule on public.payroll_tax_credits (rule_set_id);

comment on table public.payroll_tax_credits is
  'Credits applied to an employee''s tax in a run, itemised. A credit that silently reduces a number is indistinguishable from an error in that number, so it gets its own line.';

alter table public.payroll_tax_credits enable row level security;
alter table public.payroll_tax_credits force row level security;
revoke all on public.payroll_tax_credits from anon, authenticated;
grant select, insert, update, delete on public.payroll_tax_credits to authenticated;

create policy payroll_tax_credits_select on public.payroll_tax_credits
  for select to authenticated
  using (exists (
    select 1 from public.payroll_employee_snapshots s
    join public.employees e on e.id = s.employee_id
    where s.id = snapshot_id
      and ((select app.is_own_employee(e.id))
           or (select app.has_permission_in_company('payroll.read', e.company_id)))));
create policy payroll_tax_credits_write on public.payroll_tax_credits
  for all to authenticated
  using (exists (
    select 1 from public.payroll_runs r
    where r.id = run_id
      and (select app.has_permission_in_company('payroll.process', r.company_id))))
  with check (exists (
    select 1 from public.payroll_runs r
    where r.id = run_id
      and (select app.has_permission_in_company('payroll.process', r.company_id))));

-- ---------------------------------------------------------------------------
-- Basis resolution, from the catalogue
-- ---------------------------------------------------------------------------
create or replace function app.resolve_statutory_basis(
  p_resolution   text,
  p_snapshot     uuid,
  p_basis_rule   uuid,
  p_taxable      numeric,
  p_gross        numeric,
  p_basic        numeric
)
returns numeric
language plpgsql
stable
security definer
set search_path = public, app, pg_temp
as $$
declare v_tax numeric;
begin
  return case p_resolution
    when 'taxable_income' then p_taxable
    when 'gross' then p_gross
    when 'basic' then p_basic
    -- Insurable earnings are gross capped by the rule's own ceiling, which
    -- app.calc_statutory applies, so the basis handed in is gross.
    when 'insurable_earnings' then p_gross
    when 'rule_result' then coalesce((
      select sum(d.amount) from public.payroll_deductions d
      where d.snapshot_id = p_snapshot and d.rule_set_id = p_basis_rule), 0)
    when 'rule_result_after_credits' then greatest(0, coalesce((
      select sum(d.amount) from public.payroll_deductions d
      where d.snapshot_id = p_snapshot and d.rule_set_id = p_basis_rule), 0))
    else p_taxable
  end;
end;
$$;

comment on function app.resolve_statutory_basis(text, uuid, uuid, numeric, numeric, numeric) is
  'Turns a catalogue resolution into a figure. `rule_result_after_credits` reads the recorded deduction for the basis rule, which is already net of credits because the engine subtracts them before recording it — so the AIDS levy is charged on tax actually payable.';

revoke all on function app.resolve_statutory_basis(text, uuid, uuid, numeric, numeric, numeric)
  from public, anon;
grant execute on function app.resolve_statutory_basis(text, uuid, uuid, numeric, numeric, numeric)
  to authenticated;
