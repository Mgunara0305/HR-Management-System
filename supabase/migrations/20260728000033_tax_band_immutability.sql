-- Tax bands that have priced a locked or paid payroll run are immutable.
--
-- The application already refuses this in `saveTaxBandsAction`, but that check
-- reads `payroll_deductions`, which RLS gates on `payroll.read`. A user holding
-- `payroll.configure` without `payroll.read` sees zero rows, so the check would
-- pass silently and the bands behind a locked payslip could be rewritten —
-- destroying the reproducibility that ADR-016 exists to guarantee.
--
-- Per ADR-017, a control this important belongs in the database, where it holds
-- regardless of entry point or permission combination.

create or replace function app.guard_priced_tax_band()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_rule uuid := coalesce(new.rule_set_id, old.rule_set_id);
  v_run  text;
begin
  select r.reference into v_run
  from public.payroll_runs r
  where r.status in ('locked', 'paid')
    and exists (
      select 1 from public.payroll_deductions d
      where d.run_id = r.id and d.rule_set_id = v_rule
    )
  limit 1;

  if v_run is not null then
    raise exception
      'Payroll run % is locked and was priced with this rule version. Create a new effective-dated version instead of editing its bands.',
      v_run
      using errcode = '42501';
  end if;

  return coalesce(new, old);
end;
$$;

comment on function app.guard_priced_tax_band() is
  'Refuses any change to tax bands whose rule version has already priced a locked or paid payroll run.';

drop trigger if exists trg_tax_bands_priced_guard on public.tax_bands;
create trigger trg_tax_bands_priced_guard
  before insert or update or delete on public.tax_bands
  for each row execute function app.guard_priced_tax_band();

-- The same reasoning applies to the rule version's own rates and ceilings.
create or replace function app.guard_priced_rule_set()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_run text;
begin
  -- Closing a version (setting effective_to) is how a new version supersedes
  -- an old one, and must stay possible. Only the figures are frozen.
  if new.employee_rate is not distinct from old.employee_rate
     and new.employer_rate is not distinct from old.employer_rate
     and new.ceiling_amount is not distinct from old.ceiling_amount
     and new.floor_amount is not distinct from old.floor_amount
     and new.fixed_amount is not distinct from old.fixed_amount
     and new.calculation is not distinct from old.calculation
     and new.basis is not distinct from old.basis
     and new.effective_from is not distinct from old.effective_from then
    return new;
  end if;

  select r.reference into v_run
  from public.payroll_runs r
  where r.status in ('locked', 'paid')
    and exists (
      select 1 from public.payroll_deductions d
      where d.run_id = r.id and d.rule_set_id = old.id
    )
  limit 1;

  if v_run is not null then
    raise exception
      'Payroll run % is locked and was priced with this rule version. Create a new effective-dated version instead of editing its figures.',
      v_run
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function app.guard_priced_rule_set() is
  'Freezes the rates and calculation basis of a statutory rule version once it has priced a locked or paid run. Closing the version remains allowed.';

drop trigger if exists trg_statutory_rule_sets_priced_guard on public.statutory_rule_sets;
create trigger trg_statutory_rule_sets_priced_guard
  before update on public.statutory_rule_sets
  for each row execute function app.guard_priced_rule_set();
