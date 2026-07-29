-- =============================================================================
-- Phase 9 / Migration 90: record the basis actually used, not the one offered
-- =============================================================================
--
-- Found by the NSSA ceiling worked example (`scripts/verify-nssa-ceiling.mjs`).
--
-- The contributions were correct. An employee on 4,800.00 with a 700.00 ceiling
-- and a 4.5% rate paid 31.50 — the ceiling bound exactly as it should. But the
-- deduction line recorded `basis_amount = 4800.00` alongside `amount = 31.50`,
-- because the engine recorded the basis it *offered* to `app.calc_statutory`
-- while the capping happened inside that function and was never returned.
--
-- So the arithmetic was right and the record of it was wrong. A payslip line
-- reading "basis 4,800.00, amount 31.50" implies a rate of 0.66%. Anyone
-- reconciling it — an employee, an auditor, NSSA — would find it does not
-- multiply out, and the only way to see why would be to know the ceiling
-- independently and reconstruct it.
--
-- That is the kind of defect worth stating plainly: the payroll was right, and
-- the evidence that it was right was not there. `basis_amount` exists precisely
-- so that a figure can be checked without re-deriving it.
--
-- The fix returns the applied basis from the function that applies it, so
-- there is one place where floor and ceiling are decided and the recorded
-- figure comes from that same place.

drop function if exists app.calc_statutory(public.statutory_rule_sets, numeric, numeric);

create function app.calc_statutory(
  p_rule public.statutory_rule_sets,
  p_basis numeric,
  p_periods_per_year numeric default 12
)
returns table (
  employee_amount numeric,
  employer_amount numeric,
  -- The basis after floor and ceiling. Recorded on the deduction so the line
  -- reconciles: amount = rate x applied_basis, checkable without knowing the
  -- ceiling.
  applied_basis   numeric
)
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
    -- Below the floor nothing is charged, and the applied basis is zero
    -- rather than the earnings — nothing was charged on them.
    return query select 0::numeric, 0::numeric, 0::numeric;
    return;
  end if;
  if p_rule.ceiling_amount is not null then
    v_basis := least(v_basis, p_rule.ceiling_amount);
  end if;

  if p_rule.calculation = 'fixed_amount' then
    -- A fixed amount is charged on nothing in particular, so the applied
    -- basis is zero rather than a figure that did not determine it.
    return query select coalesce(p_rule.fixed_amount, 0),
                        coalesce(p_rule.fixed_amount, 0) * 0,
                        0::numeric;
    return;

  elsif p_rule.calculation in ('percentage', 'percentage_capped') then
    return query select round(v_basis * coalesce(p_rule.employee_rate, 0) / 100, 2),
                        round(v_basis * coalesce(p_rule.employer_rate, 0) / 100, 2),
                        v_basis;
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
    return query select round(greatest(v_tax, 0), 2), 0::numeric, v_basis;
    return;
  end if;

  return query select 0::numeric, 0::numeric, v_basis;
end;
$$;

comment on function app.calc_statutory(public.statutory_rule_sets, numeric, numeric) is
  'Computes a statutory charge and returns the basis it was actually charged on, after any floor or ceiling. The engine records that third value, so a deduction line reconciles on its own terms rather than requiring the reader to know the ceiling and redo the capping.';

grant execute on function app.calc_statutory(public.statutory_rule_sets, numeric, numeric)
  to authenticated;
