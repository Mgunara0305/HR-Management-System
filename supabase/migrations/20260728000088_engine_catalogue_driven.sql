-- =============================================================================
-- Phase 9 / Migration 88: the payroll engine, rebuilt on the catalogues
-- =============================================================================
--
-- Replaces `calculate_payroll_run` so that it reads what to do from the
-- statutory catalogues instead of from lists written into itself.
--
-- Four substantive changes:
--
-- 1. **Ordering** comes from `statutory_rule_types.calculation_sequence`. It
--    used to be a CASE over `kind`, so a sixth statutory rule could not be
--    slotted between two existing ones without editing this function.
--
-- 2. **The basis** comes from `statutory_calculation_bases.resolution` via
--    `app.resolve_statutory_basis`, rather than a second CASE.
--
-- 3. **PAYE credits are applied**, itemised into `payroll_tax_credits`, and
--    subtracted before the tax deduction is recorded. That matters beyond the
--    tax line itself: the AIDS levy is charged on tax *after* credits, so
--    until credits existed the levy was overstated for everybody entitled to
--    one.
--
-- 4. **Employer-only levies charged on the wage bill** (ZIMDEF) are applied
--    once for the run rather than per employee, and folded into the run's
--    employer and cost totals. They produce no employee deduction, which is
--    why they could not be expressed as a per-employee contribution.
--
-- 5. **The recorded basis is the one actually charged on.** Where a ceiling
--    applies, the deduction previously recorded the pre-cap earnings next to a
--    capped amount, so the line did not multiply out — 4,800.00 basis against
--    31.50 at a stated 4.5%. `app.calc_statutory` now returns the applied
--    basis and the engine records it, with the pre-cap figure kept in the
--    frozen rule-version snapshot for reconciliation.
--
-- Recalculating an existing run is unaffected where no credits are configured
-- and no per_run rule exists — which is the case for every seeded run, so the
-- Phase 4 figures are unchanged.

CREATE OR REPLACE FUNCTION public.calculate_payroll_run(p_run uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_run public.payroll_runs%rowtype;
  v_period public.payroll_periods%rowtype;
  v_group public.payroll_groups%rowtype;
  v_periods_per_year numeric;
  emp record;
  v_snapshot uuid;
  v_comp public.employee_compensation%rowtype;
  v_bank public.employee_bank_accounts%rowtype;
  v_stat public.employee_statutory_details%rowtype;
  v_assign record;
  v_basic numeric;
  v_proration numeric;
  v_unpaid_days numeric;
  v_gross numeric;
  v_taxable numeric;
  v_pretax numeric;
  v_deductions numeric;
  v_employer numeric;
  v_net numeric;
  v_rule public.statutory_rule_sets%rowtype;
  v_ordered record;
  v_credit_total numeric;
  v_calc record;
  v_basis numeric;
  v_rule_versions jsonb;
  v_tax_amount numeric;
  v_employees int := 0;
  v_hourly numeric;
  r_earn record;
  r_ded record;
  r_ot record;
  r_loan record;
  v_prev_net numeric;
begin
  select * into v_run from public.payroll_runs where id = p_run for update;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  if not app.has_permission_in_company('payroll.process', v_run.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if v_run.status not in ('draft','calculated') then
    raise exception 'Run is % — only draft or calculated runs can be recalculated', v_run.status
      using errcode = '22000';
  end if;

  select * into v_period from public.payroll_periods where id = v_run.period_id;
  select * into v_group from public.payroll_groups where id = v_run.payroll_group_id;
  v_periods_per_year := case v_group.frequency
    when 'weekly' then 52 when 'biweekly' then 26
    when 'fortnightly' then 26 else 12 end;

  -- Clear previous results (the run is not locked, so triggers allow it).
  delete from public.payroll_source_links where run_id = p_run;
  delete from public.payroll_exceptions where run_id = p_run;
  delete from public.payroll_employee_snapshots where run_id = p_run;

  for emp in
    select e.*
    from public.employees e
    join public.employee_payroll_assignments pa on pa.employee_id = e.id
      and pa.effective_to is null
    where pa.payroll_group_id = v_run.payroll_group_id
      and e.company_id = v_run.company_id
      and e.record_status = 'active'
      and (e.original_hire_date is null or e.original_hire_date <= v_period.period_end)
    order by e.employee_number
  loop
    v_rule_versions := '{}'::jsonb;

    -- Effective compensation for the period end
    select * into v_comp from public.employee_compensation c
     where c.employee_id = emp.id
       and c.effective_from <= v_period.period_end
       and (c.effective_to is null or c.effective_to >= v_period.period_start)
     order by c.effective_from desc limit 1;

    v_basic := coalesce(v_comp.basic_salary, 0);

    -- Current organisational placement (for cost centre / department)
    select a.department_id, a.cost_centre_id, a.branch_id, a.job_title
      into v_assign
    from public.employee_assignments a
     where a.employee_id = emp.id and a.effective_to is null
       and a.assignment_type = 'primary' limit 1;

    -- Primary bank account
    select * into v_bank from public.employee_bank_accounts b
     where b.employee_id = emp.id and b.is_primary and not b.is_archived limit 1;

    select * into v_stat from public.employee_statutory_details
     where employee_id = emp.id;

    -- ---------------------------------------------------------------
    -- Proration: unpaid leave days and part-period service
    -- ---------------------------------------------------------------
    select coalesce(sum(ld.portion), 0) into v_unpaid_days
    from public.leave_request_days ld
    join public.leave_requests lr on lr.id = ld.request_id
    join public.leave_types lt on lt.id = lr.leave_type_id
    where lr.employee_id = emp.id
      and lr.status = 'approved'
      and not lt.is_paid
      and ld.chargeable
      and ld.day between v_period.period_start and v_period.period_end;

    -- Absences reviewed as unauthorised AND flagged for payroll by HR
    select v_unpaid_days + coalesce(sum(ab.duration_days), 0) into v_unpaid_days
    from public.absence_records ab
    where ab.employee_id = emp.id
      and ab.payroll_impact
      and ab.status = 'unauthorised'
      and ab.absence_date between v_period.period_start and v_period.period_end;

    v_proration := 1;
    -- Joiner or leaver inside the period
    if emp.original_hire_date is not null
       and emp.original_hire_date > v_period.period_start then
      v_proration := least(1,
        (v_period.period_end - emp.original_hire_date + 1)::numeric
        / (v_period.period_end - v_period.period_start + 1)::numeric);
    end if;
    if v_group.period_days > 0 and v_unpaid_days > 0 then
      v_proration := greatest(0, v_proration - (v_unpaid_days / v_group.period_days));
    end if;

    v_snapshot := gen_random_uuid();
    insert into public.payroll_employee_snapshots (
      id, run_id, employee_id, company_id, employee_number, full_name,
      job_title, department_id, cost_centre_id, branch_id,
      compensation_id, basic_salary, currency_code,
      bank_account_id, bank_name, bank_account_masked,
      tax_number, tax_status,
      days_in_period, unpaid_days, proration_factor
    ) values (
      v_snapshot, p_run, emp.id, v_run.company_id, emp.employee_number,
      trim(emp.first_name || ' ' || emp.surname),
      v_assign.job_title, v_assign.department_id, v_assign.cost_centre_id,
      v_assign.branch_id,
      v_comp.id, v_basic, coalesce(v_comp.currency_code, v_group.currency_code),
      v_bank.id, v_bank.bank_name,
      case when v_bank.account_number is not null
        then repeat('•', greatest(0, length(v_bank.account_number) - 4))
             || right(v_bank.account_number, 4) end,
      v_stat.tax_number, coalesce(v_stat.tax_status, 'standard'),
      v_group.period_days, v_unpaid_days, round(v_proration, 6)
    );

    v_gross := 0; v_taxable := 0; v_pretax := 0;
    v_deductions := 0; v_employer := 0;

    -- ---------------------------------------------------------------
    -- Earnings: basic
    -- ---------------------------------------------------------------
    if v_basic > 0 then
      declare
        v_basic_amount numeric := app.pay_round(v_basic * v_proration,
                                    v_group.rounding_mode, v_group.rounding_dp);
        v_basic_type uuid;
      begin
        select id into v_basic_type from public.earning_types
         where category = 'basic'
           and (company_id = v_run.company_id or company_id is null)
           and not is_archived
         order by (company_id is not null) desc limit 1;

        if v_basic_type is not null then
          insert into public.payroll_earnings (
            snapshot_id, run_id, earning_type_id, code, description,
            amount, taxable_amount, currency_code, source_type, source_id
          ) values (
            v_snapshot, p_run, v_basic_type, 'BASIC', 'Basic salary',
            v_basic_amount, v_basic_amount,
            coalesce(v_comp.currency_code, v_group.currency_code),
            'employee_compensation', v_comp.id
          );
          v_gross := v_gross + v_basic_amount;
          v_taxable := v_taxable + v_basic_amount;
        end if;
      end;
    end if;

    -- Recurring earnings
    for r_earn in
      select re.id as re_id, re.amount, re.percent_of_basic, re.currency_code,
             re.earning_type_id, et.code, et.name, et.is_taxable,
             et.taxable_portion, et.prorate_on_partial_period
      from public.employee_recurring_earnings re
      join public.earning_types et on et.id = re.earning_type_id
      where re.employee_id = emp.id
        and re.effective_from <= v_period.period_end
        and (re.effective_to is null or re.effective_to >= v_period.period_start)
        and not et.is_archived
    loop
      declare
        v_amt numeric := coalesce(r_earn.amount,
                            v_basic * coalesce(r_earn.percent_of_basic, 0) / 100);
        v_tax_part numeric;
      begin
        if r_earn.prorate_on_partial_period then
          v_amt := v_amt * v_proration;
        end if;
        v_amt := app.pay_round(v_amt, v_group.rounding_mode, v_group.rounding_dp);
        v_tax_part := case when r_earn.is_taxable
                        then app.pay_round(v_amt * r_earn.taxable_portion,
                               v_group.rounding_mode, v_group.rounding_dp)
                        else 0 end;
        insert into public.payroll_earnings (
          snapshot_id, run_id, earning_type_id, code, description,
          amount, taxable_amount, currency_code, source_type, source_id
        ) values (
          v_snapshot, p_run, r_earn.earning_type_id, r_earn.code, r_earn.name,
          v_amt, v_tax_part, r_earn.currency_code, 'recurring_earning', r_earn.re_id
        );
        v_gross := v_gross + v_amt;
        v_taxable := v_taxable + v_tax_part;
      end;
    end loop;

    -- Approved overtime from Phase 3 (never locked twice)
    v_hourly := case
      when coalesce(v_comp.hourly_divisor, v_group.hourly_divisor) > 0
      then v_basic / coalesce(v_comp.hourly_divisor, v_group.hourly_divisor)
      else 0 end;

    for r_ot in
      select ot.id as ot_id, ot.minutes, ot.overtime_type_id,
             t.code, t.name, t.rate_reference
      from public.overtime_records ot
      join public.overtime_types t on t.id = ot.overtime_type_id
      where ot.employee_id = emp.id
        and ot.status = 'approved'
        and not ot.locked_by_payroll
        and ot.work_date between v_period.period_start and v_period.period_end
    loop
      declare
        v_hours numeric := r_ot.minutes / 60.0;
        v_amt numeric := app.pay_round(v_hours * v_hourly * r_ot.rate_reference,
                           v_group.rounding_mode, v_group.rounding_dp);
        v_ot_type uuid;
      begin
        select id into v_ot_type from public.earning_types
         where category = 'overtime'
           and (company_id = v_run.company_id or company_id is null)
           and not is_archived
         order by (company_id is not null) desc limit 1;

        if v_ot_type is not null and v_amt > 0 then
          insert into public.payroll_earnings (
            snapshot_id, run_id, earning_type_id, code, description,
            quantity, rate, amount, taxable_amount, currency_code,
            source_type, source_id
          ) values (
            v_snapshot, p_run, v_ot_type, r_ot.code,
            r_ot.name || ' (' || round(v_hours, 2) || 'h @ ' || r_ot.rate_reference || 'x)',
            round(v_hours, 4), round(v_hourly * r_ot.rate_reference, 4),
            v_amt, v_amt, v_group.currency_code, 'overtime_record', r_ot.ot_id
          );
          v_gross := v_gross + v_amt;
          v_taxable := v_taxable + v_amt;

          insert into public.payroll_source_links (
            run_id, snapshot_id, source_type, source_id, amount, note
          ) values (p_run, v_snapshot, 'overtime_record', r_ot.ot_id, v_amt,
                    r_ot.minutes || ' minutes')
          on conflict do nothing;
        end if;
      end;
    end loop;

    -- ---------------------------------------------------------------
    -- Tax-reducing deductions first (pension, medical aid…)
    -- ---------------------------------------------------------------
    for r_ded in
      select rd.id as rd_id, rd.amount, rd.percent_of_basic, rd.currency_code,
             rd.deduction_type_id, dt.code, dt.name, dt.reduces_taxable
      from public.employee_recurring_deductions rd
      join public.deduction_types dt on dt.id = rd.deduction_type_id
      where rd.employee_id = emp.id
        and rd.effective_from <= v_period.period_end
        and (rd.effective_to is null or rd.effective_to >= v_period.period_start)
        and not dt.is_archived and not dt.is_system
    loop
      declare
        v_amt numeric := app.pay_round(
          coalesce(r_ded.amount, v_basic * coalesce(r_ded.percent_of_basic, 0) / 100),
          v_group.rounding_mode, v_group.rounding_dp);
      begin
        insert into public.payroll_deductions (
          snapshot_id, run_id, deduction_type_id, code, description,
          amount, currency_code, source_type, source_id
        ) values (
          v_snapshot, p_run, r_ded.deduction_type_id, r_ded.code, r_ded.name,
          v_amt, r_ded.currency_code, 'recurring_deduction', r_ded.rd_id
        );
        v_deductions := v_deductions + v_amt;
        if r_ded.reduces_taxable then
          v_pretax := v_pretax + v_amt;
        end if;
      end;
    end loop;

    v_taxable := greatest(0, v_taxable - v_pretax);

    update public.payroll_employee_snapshots
       set gross = v_gross, taxable_gross = v_taxable
     where id = v_snapshot;

    -- ---------------------------------------------------------------
    -- Statutory rules: income tax and social security first, then levies
    -- ---------------------------------------------------------------
    for v_ordered in
      -- Order comes from statutory_rule_types.calculation_sequence, not from a
      -- CASE here: contributions that reduce taxable pay run before income
      -- tax, and charges on the tax result run after it, because that is what
      -- the catalogue says. Adding a rule between them is a sequence number.
      select * from app.resolve_statutory_rules_ordered(emp.id, v_period.period_end)
    loop
      v_rule := v_ordered.rule;

      -- Employer levies charged on the whole wage bill are applied once for
      -- the run, after every employee is calculated. They are not a per-person
      -- deduction and must not appear as one.
      if v_ordered.scope = 'per_run' then
        continue;
      end if;

      -- Employees on an explicit tax directive or exemption skip income tax.
      if v_rule.rule_type = 'PAYE'
         and coalesce(v_stat.tax_status, 'standard') = 'exempt' then
        continue;
      end if;

      v_basis := app.resolve_statutory_basis(
        v_ordered.resolution, v_snapshot, v_rule.basis_rule_id,
        v_taxable, v_gross,
        app.pay_round(v_basic * v_proration,
                      v_group.rounding_mode, v_group.rounding_dp));

      select * into v_calc from app.calc_statutory(v_rule, v_basis, v_periods_per_year);

      -- Directive rate overrides a progressive income-tax calculation.
      if v_rule.rule_type = 'PAYE'
         and coalesce(v_stat.tax_status, 'standard') = 'directive'
         and v_stat.tax_directive_rate is not null then
        v_tax_amount := app.pay_round(v_basis * v_stat.tax_directive_rate / 100,
                          v_group.rounding_mode, v_group.rounding_dp);
      else
        v_tax_amount := app.pay_round(v_calc.employee_amount,
                          v_group.rounding_mode, v_group.rounding_dp);
      end if;

      -- Credits reduce the tax actually payable. They are applied here, before
      -- the deduction is recorded, so that anything charged on "tax after
      -- credits" — the AIDS levy — reads the correct figure rather than the
      -- pre-credit one. Each credit is itemised: a credit that silently
      -- reduces a number is indistinguishable from an error in that number.
      if v_rule.rule_type = 'PAYE' and v_tax_amount > 0 then
        v_credit_total := app.employee_tax_credit(
          emp.id, v_rule.id, v_period.period_end, v_periods_per_year);

        if v_credit_total > 0 then
          v_credit_total := least(v_credit_total, v_tax_amount);

          insert into public.payroll_tax_credits
            (snapshot_id, run_id, credit_type_id, rule_set_id, amount, currency_code)
          select v_snapshot, p_run, esc.credit_type_id, v_rule.id,
                 app.pay_round(
                   case when rc.period_basis = 'annual'
                        then rc.amount / nullif(v_periods_per_year, 0)
                        else rc.amount end,
                   v_group.rounding_mode, v_group.rounding_dp),
                 v_rule.currency_code
          from public.employee_statutory_credits esc
          join public.statutory_rule_credits rc
            on rc.credit_type_id = esc.credit_type_id and rc.rule_set_id = v_rule.id
          where esc.employee_id = emp.id
            and esc.effective_from <= v_period.period_end
            and (esc.effective_to is null or esc.effective_to >= v_period.period_end)
            and rc.amount is not null
          on conflict (snapshot_id, credit_type_id) do nothing;

          v_tax_amount := greatest(0, v_tax_amount - v_credit_total);
        end if;
      end if;

      if v_tax_amount <> 0 and v_rule.deduction_type_id is not null then
        insert into public.payroll_deductions (
          snapshot_id, run_id, deduction_type_id, code, description,
          amount, basis_amount, rule_set_id, currency_code, source_type, source_id
        ) values (
          v_snapshot, p_run, v_rule.deduction_type_id, v_rule.code, v_rule.name,
          v_tax_amount, coalesce(v_calc.applied_basis, v_basis), v_rule.id,
          v_rule.currency_code, 'statutory_rule', v_rule.id
        );
        v_deductions := v_deductions + v_tax_amount;

        -- Configuration decides whether a statutory contribution is itself
        -- deductible from taxable pay (jurisdictions differ).
        if v_rule.rule_type <> 'PAYE'
           and (select dt.reduces_taxable from public.deduction_types dt
                where dt.id = v_rule.deduction_type_id) then
          v_taxable := greatest(0, v_taxable - v_tax_amount);
          update public.payroll_employee_snapshots
             set taxable_gross = v_taxable where id = v_snapshot;
        end if;
      end if;

      if coalesce(v_calc.employer_amount, 0) <> 0 then
        insert into public.payroll_employer_contributions (
          snapshot_id, run_id, code, description, amount, basis_amount,
          rule_set_id, currency_code
        ) values (
          v_snapshot, p_run, v_rule.code, v_rule.name,
          app.pay_round(v_calc.employer_amount, v_group.rounding_mode, v_group.rounding_dp),
          coalesce(v_calc.applied_basis, v_basis), v_rule.id, v_rule.currency_code
        );
        v_employer := v_employer + app.pay_round(v_calc.employer_amount,
                        v_group.rounding_mode, v_group.rounding_dp);
      end if;

      v_rule_versions := v_rule_versions || jsonb_build_object(
        v_rule.code, jsonb_build_object(
          'rule_set_id', v_rule.id,
          'effective_from', v_rule.effective_from,
          'basis', coalesce(v_calc.applied_basis, v_basis),
          'basis_before_cap', v_basis,
          'employee_amount', v_tax_amount));
    end loop;

    -- ---------------------------------------------------------------
    -- Loan instalments due in this period
    -- ---------------------------------------------------------------
    for r_loan in
      select l.id as loan_id, l.reference, l.balance,
             s.id as schedule_id, s.total_due, lt.deduction_type_id, lt.name
      from public.employee_loans l
      join public.loan_repayment_schedules s on s.loan_id = l.id
        and s.status = 'scheduled'
        and s.due_date between v_period.period_start and v_period.period_end
      join public.loan_types lt on lt.id = l.loan_type_id
      where l.employee_id = emp.id and l.status = 'active'
    loop
      declare
        v_amt numeric := least(r_loan.total_due, r_loan.balance);
      begin
        if v_amt > 0 and r_loan.deduction_type_id is not null then
          insert into public.payroll_deductions (
            snapshot_id, run_id, deduction_type_id, code, description,
            amount, currency_code, source_type, source_id
          ) values (
            v_snapshot, p_run, r_loan.deduction_type_id, 'LOAN',
            r_loan.name || ' (' || r_loan.reference || ')',
            v_amt, v_group.currency_code, 'loan_schedule', r_loan.schedule_id
          );
          v_deductions := v_deductions + v_amt;
          insert into public.payroll_source_links (
            run_id, snapshot_id, source_type, source_id, amount, note
          ) values (p_run, v_snapshot, 'loan_schedule', r_loan.schedule_id, v_amt,
                    r_loan.reference)
          on conflict do nothing;
        end if;
      end;
    end loop;

    -- ---------------------------------------------------------------
    -- Totals and YTD
    -- ---------------------------------------------------------------
    v_net := app.pay_round(v_gross - v_deductions, v_group.rounding_mode, v_group.rounding_dp);

    update public.payroll_employee_snapshots s
       set total_deductions = v_deductions,
           total_employer = v_employer,
           net_pay = v_net,
           cost_to_company = v_gross + v_employer,
           rule_versions = v_rule_versions,
           ytd_gross = v_gross + coalesce((
             select sum(p.gross) from public.payroll_employee_snapshots p
             join public.payroll_runs pr on pr.id = p.run_id
             join public.payroll_periods pp on pp.id = pr.period_id
             where p.employee_id = emp.id and pr.status in ('locked','paid','archived')
               and pp.tax_year = v_period.tax_year), 0),
           ytd_taxable = v_taxable + coalesce((
             select sum(p.taxable_gross) from public.payroll_employee_snapshots p
             join public.payroll_runs pr on pr.id = p.run_id
             join public.payroll_periods pp on pp.id = pr.period_id
             where p.employee_id = emp.id and pr.status in ('locked','paid','archived')
               and pp.tax_year = v_period.tax_year), 0),
           ytd_tax = coalesce((
             select sum(d.amount)
             from public.payroll_deductions d
             join public.statutory_rule_sets sr on sr.id = d.rule_set_id
             where d.snapshot_id = v_snapshot and sr.kind = 'income_tax'), 0)
             + coalesce((
             select sum(d.amount)
             from public.payroll_deductions d
             join public.statutory_rule_sets sr on sr.id = d.rule_set_id
             join public.payroll_employee_snapshots p on p.id = d.snapshot_id
             join public.payroll_runs pr on pr.id = p.run_id
             join public.payroll_periods pp on pp.id = pr.period_id
             where p.employee_id = emp.id and sr.kind = 'income_tax'
               and pr.status in ('locked','paid','archived')
               and pp.tax_year = v_period.tax_year), 0),
           ytd_net = v_net + coalesce((
             select sum(p.net_pay) from public.payroll_employee_snapshots p
             join public.payroll_runs pr on pr.id = p.run_id
             join public.payroll_periods pp on pp.id = pr.period_id
             where p.employee_id = emp.id and pr.status in ('locked','paid','archived')
               and pp.tax_year = v_period.tax_year), 0)
     where s.id = v_snapshot;

    -- ---------------------------------------------------------------
    -- Anomaly detection (advisory; blockers stop submission)
    -- ---------------------------------------------------------------
    if v_net < 0 then
      insert into public.payroll_exceptions (run_id, snapshot_id, employee_id, code, severity, message, detail)
      values (p_run, v_snapshot, emp.id, 'NEGATIVE_NET', 'blocker',
        'Net pay is negative', jsonb_build_object('net', v_net));
    end if;
    if v_bank.id is null then
      insert into public.payroll_exceptions (run_id, snapshot_id, employee_id, code, severity, message)
      values (p_run, v_snapshot, emp.id, 'MISSING_BANK', 'blocker',
        'No primary bank account on file');
    end if;
    if v_stat.tax_number is null then
      insert into public.payroll_exceptions (run_id, snapshot_id, employee_id, code, severity, message)
      values (p_run, v_snapshot, emp.id, 'MISSING_TAX_NUMBER', 'warning',
        'No tax number recorded');
    end if;
    if v_gross = 0 then
      insert into public.payroll_exceptions (run_id, snapshot_id, employee_id, code, severity, message)
      values (p_run, v_snapshot, emp.id, 'ZERO_GROSS', 'warning',
        'Employee has no earnings this period');
    end if;
    if emp.employment_status = 'terminated' then
      insert into public.payroll_exceptions (run_id, snapshot_id, employee_id, code, severity, message)
      values (p_run, v_snapshot, emp.id, 'TERMINATED_EMPLOYEE', 'blocker',
        'Employee is terminated but included in the run');
    end if;

    -- Period-on-period variance
    select p.net_pay into v_prev_net
    from public.payroll_employee_snapshots p
    join public.payroll_runs pr on pr.id = p.run_id
    join public.payroll_periods pp on pp.id = pr.period_id
    where p.employee_id = emp.id and pr.status in ('locked','paid','archived')
      and pp.period_end < v_period.period_start
    order by pp.period_end desc limit 1;

    if v_prev_net is not null and v_prev_net > 0
       and abs(v_net - v_prev_net) / v_prev_net > 0.30 then
      insert into public.payroll_exceptions (run_id, snapshot_id, employee_id, code, severity, message, detail)
      values (p_run, v_snapshot, emp.id, 'NET_VARIANCE', 'warning',
        'Net pay differs from the previous period by more than 30%',
        jsonb_build_object('previous', v_prev_net, 'current', v_net));
    end if;

    v_employees := v_employees + 1;
  end loop;

  -- Duplicate bank accounts inside the run
  insert into public.payroll_exceptions (run_id, snapshot_id, employee_id, code, severity, message, detail)
  select p_run, s.id, s.employee_id, 'DUPLICATE_BANK_ACCOUNT', 'blocker',
         'Bank account is shared with another employee in this run',
         jsonb_build_object('account', s.bank_account_masked)
  from public.payroll_employee_snapshots s
  where s.run_id = p_run and s.bank_account_id is not null
    and exists (
      select 1 from public.payroll_employee_snapshots s2
      join public.employee_bank_accounts b2 on b2.id = s2.bank_account_id
      join public.employee_bank_accounts b1 on b1.id = s.bank_account_id
      where s2.run_id = p_run and s2.id <> s.id
        and b2.account_number = b1.account_number);

  -- Employer levies charged on the run as a whole (ZIMDEF and anything else
  -- declared per_run) are applied now that every employee is calculated, so
  -- the wage bill they charge on is the run's own gross rather than a figure
  -- recomputed a second way.
  perform app.apply_run_level_levies(p_run);

  -- Control totals. total_employer sums the per-employee snapshots plus the
  -- run-level levies, which have no snapshot of their own.
  update public.payroll_runs r
     set employee_count = v_employees,
         total_gross = coalesce((select sum(gross) from public.payroll_employee_snapshots where run_id = p_run), 0),
         total_taxable = coalesce((select sum(taxable_gross) from public.payroll_employee_snapshots where run_id = p_run), 0),
         total_deductions = coalesce((select sum(total_deductions) from public.payroll_employee_snapshots where run_id = p_run), 0),
         total_employer = coalesce((select sum(total_employer) from public.payroll_employee_snapshots where run_id = p_run), 0)
                           + coalesce((select sum(amount) from public.payroll_employer_contributions
                                       where run_id = p_run and snapshot_id is null), 0),
         total_net = coalesce((select sum(net_pay) from public.payroll_employee_snapshots where run_id = p_run), 0),
         total_cost = coalesce((select sum(cost_to_company) from public.payroll_employee_snapshots where run_id = p_run), 0)
                       + coalesce((select sum(amount) from public.payroll_employer_contributions
                                   where run_id = p_run and snapshot_id is null), 0),
         status = 'calculated',
         calculated_at = now(),
         calculated_by = auth.uid()
   where r.id = p_run;

  perform app.write_audit('payroll.calculated', 'payroll_runs', p_run,
    v_run.company_id, null,
    jsonb_build_object('employees', v_employees));

  return jsonb_build_object(
    'employees', v_employees,
    'blockers', (select count(*) from public.payroll_exceptions
                 where run_id = p_run and severity = 'blocker'),
    'warnings', (select count(*) from public.payroll_exceptions
                 where run_id = p_run and severity = 'warning'));
end;
$function$;
