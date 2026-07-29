-- =============================================================================
-- Phase 7 / Migration 68: clearance reads the real leave projection table
-- =============================================================================
--
-- `generate_clearance_list` queried `public.leave_balances`, which does not
-- exist — the Phase 3 projection is `leave_balance_projections`, and the
-- balance column is `available`. Because the function body is plpgsql, the
-- reference was not resolved at creation time and the mistake would first have
-- surfaced when somebody generated a clearance list for a real leaver.
--
-- Corrected here, and the leave figure is now stated per leave type rather
-- than as a single number, since annual leave and sick leave settle very
-- differently and a combined total would be misleading on a final payment.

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

  -- An unacquitted travel advance is money already paid out.
  for r in
    select a.id, a.amount - a.acquitted_amount - a.refunded_amount as owing,
           a.currency_code
    from public.travel_advances a
    where a.employee_id = v_case.employee_id
      and a.status in ('paid','partially_acquitted','refund_due')
      and a.amount - a.acquitted_amount - a.refunded_amount > 0
  loop
    insert into public.clearance_items
      (offboarding_id, area, item, detail, source, source_id, is_mandatory,
       amount_outstanding, currency_code)
    values
      (p_case, 'finance', 'Acquit or recover the travel advance',
       'Unaccounted balance on a paid advance.',
       'manual', r.id, true, r.owing, r.currency_code)
    on conflict do nothing;
    v_added := v_added + 1;
  end loop;

  -- Leave, stated per type. Annual leave is usually paid out and sick leave is
  -- not, so a single combined figure on a final payment would mislead.
  for r in
    select lt.name as leave_type, p.available
    from public.leave_balance_projections p
    join public.leave_types lt on lt.id = p.leave_type_id
    join public.leave_years ly on ly.id = p.leave_year_id
    where p.employee_id = v_case.employee_id
      and current_date between ly.start_date and ly.end_date
      and p.available <> 0
  loop
    insert into public.clearance_items
      (offboarding_id, area, item, detail, source, is_mandatory)
    values
      (p_case, 'payroll',
       'Settle the ' || lower(r.leave_type) || ' balance',
       'Recorded balance at initiation: ' || round(r.available, 2) || ' day(s).',
       'leave', true)
    on conflict do nothing;
    v_added := v_added + 1;
  end loop;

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
  'OFF-001: builds the clearance list from what the asset, loan, advance and leave records actually show is outstanding, plus the standard items.';

-- The clearance list is generated repeatedly as things settle, so the same
-- item must not appear twice.
create unique index if not exists uq_clearance_items_unique
  on public.clearance_items (offboarding_id, area, item);
