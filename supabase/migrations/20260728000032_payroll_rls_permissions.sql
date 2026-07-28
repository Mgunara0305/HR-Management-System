-- =============================================================================
-- Phase 4 / Migration 32: payroll RLS and permission catalogue additions
-- =============================================================================

insert into public.permissions (key, domain, description, is_sensitive) values
  ('payroll.export',    'payroll', 'Export payroll registers, bank files and journals', true),
  ('payslips.read_own', 'payroll', 'View own payslips', false)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'super_admin' and p.key in ('payroll.export','payslips.read_own')
on conflict do nothing;

select app.grant_role_permissions('payroll_manager', array['payroll.export','payslips.read_own']);
select app.grant_role_permissions('payroll_officer', array['payslips.read_own']);
select app.grant_role_permissions('finance_manager', array['payroll.export','payslips.read_own']);
select app.grant_role_permissions('group_hr_director', array['payslips.read_own']);
select app.grant_role_permissions('company_hr_manager', array['payslips.read_own']);
select app.grant_role_permissions('employee', array['payslips.read_own']);
select app.grant_role_permissions('line_manager', array['payslips.read_own']);
select app.grant_role_permissions('supervisor', array['payslips.read_own']);
select app.grant_role_permissions('hr_officer', array['payslips.read_own']);
select app.grant_role_permissions('executive', array['payslips.read_own']);
select app.grant_role_permissions('it_admin', array['payslips.read_own']);
select app.grant_role_permissions('auditor', array['payslips.read_own']);
select app.grant_role_permissions('training_officer', array['payslips.read_own']);
select app.grant_role_permissions('recruitment_officer', array['payslips.read_own']);
select app.grant_role_permissions('safety_officer', array['payslips.read_own']);
select app.grant_role_permissions('department_manager', array['payslips.read_own']);
select app.grant_role_permissions('finance_officer', array['payslips.read_own']);
select app.grant_role_permissions('group_hr_admin', array['payslips.read_own']);
select app.grant_role_permissions('viewer', array['payslips.read_own']);

-- ---------------------------------------------------------------------------
-- Runs and results: payroll staff only. Managers get NOTHING here — payroll
-- is not part of the reporting-hierarchy visibility model.
-- ---------------------------------------------------------------------------
alter table public.payroll_runs enable row level security;

create policy payroll_runs_select on public.payroll_runs
  for select to authenticated
  using ((select app.has_permission_in_company('payroll.read', company_id)));

create policy payroll_runs_insert on public.payroll_runs
  for insert to authenticated
  with check ((select app.has_permission_in_company('payroll.process', company_id)));

create policy payroll_runs_update on public.payroll_runs
  for update to authenticated
  using ((select app.has_permission_in_company('payroll.process', company_id))
         or (select app.has_permission_in_company('payroll.approve', company_id)))
  with check ((select app.has_permission_in_company('payroll.process', company_id))
              or (select app.has_permission_in_company('payroll.approve', company_id)));

alter table public.payroll_run_versions enable row level security;
create policy payroll_run_versions_select on public.payroll_run_versions
  for select to authenticated
  using (exists (select 1 from public.payroll_runs r where r.id = run_id
                 and (select app.has_permission_in_company('payroll.read', r.company_id))));

-- Employee snapshots: payroll staff, or the employee reading their own payslip
alter table public.payroll_employee_snapshots enable row level security;

create policy payroll_snapshots_select on public.payroll_employee_snapshots
  for select to authenticated
  using (
    (select app.has_permission_in_company('payroll.read', company_id))
    or (
      (select app.is_own_employee(employee_id))
      and exists (select 1 from public.payslips p
                  where p.snapshot_id = payroll_employee_snapshots.id and p.published)
    )
  );

create policy payroll_snapshots_write on public.payroll_employee_snapshots
  for all to authenticated
  using ((select app.has_permission_in_company('payroll.process', company_id)))
  with check ((select app.has_permission_in_company('payroll.process', company_id)));

-- Result lines follow their snapshot's visibility
do $$
declare t text;
begin
  foreach t in array array[
    'payroll_earnings','payroll_deductions','payroll_employer_contributions'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using (exists (select 1 from public.payroll_employee_snapshots s
                     where s.id = snapshot_id
                       and ((select app.has_permission_in_company('payroll.read', s.company_id))
                            or ((select app.is_own_employee(s.employee_id))
                                and exists (select 1 from public.payslips p
                                            where p.snapshot_id = s.id and p.published)))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (exists (select 1 from public.payroll_runs r where r.id = run_id
                     and (select app.has_permission_in_company('payroll.process', r.company_id))))
      with check (exists (select 1 from public.payroll_runs r where r.id = run_id
                     and (select app.has_permission_in_company('payroll.process', r.company_id))))
    $p$, t, t);
  end loop;
end $$;

alter table public.payroll_source_links enable row level security;
create policy payroll_source_links_all on public.payroll_source_links
  for all to authenticated
  using (exists (select 1 from public.payroll_runs r where r.id = run_id
                 and (select app.has_permission_in_company('payroll.read', r.company_id))))
  with check (exists (select 1 from public.payroll_runs r where r.id = run_id
                 and (select app.has_permission_in_company('payroll.process', r.company_id))));

alter table public.payroll_exceptions enable row level security;
create policy payroll_exceptions_select on public.payroll_exceptions
  for select to authenticated
  using (exists (select 1 from public.payroll_runs r where r.id = run_id
                 and (select app.has_permission_in_company('payroll.read', r.company_id))));
create policy payroll_exceptions_write on public.payroll_exceptions
  for all to authenticated
  using (exists (select 1 from public.payroll_runs r where r.id = run_id
                 and (select app.has_permission_in_company('payroll.process', r.company_id))))
  with check (exists (select 1 from public.payroll_runs r where r.id = run_id
                 and (select app.has_permission_in_company('payroll.process', r.company_id))));

alter table public.payroll_approvals enable row level security;
create policy payroll_approvals_select on public.payroll_approvals
  for select to authenticated
  using (exists (select 1 from public.payroll_runs r where r.id = run_id
                 and (select app.has_permission_in_company('payroll.read', r.company_id))));

-- ---------------------------------------------------------------------------
-- Payslips: the employee sees their own PUBLISHED payslip; payroll sees all
-- ---------------------------------------------------------------------------
alter table public.payslips enable row level security;

create policy payslips_select on public.payslips
  for select to authenticated
  using (
    (select app.has_permission_in_company('payroll.read', company_id))
    or ((select app.is_own_employee(employee_id)) and published)
  );

create policy payslips_write on public.payslips
  for all to authenticated
  using ((select app.has_permission_in_company('payroll.process', company_id)))
  with check ((select app.has_permission_in_company('payroll.process', company_id)));

-- ---------------------------------------------------------------------------
-- Bank files and journals: finance/payroll approvers only. Bank items carry
-- full account numbers, so they are the most restricted rows in the system.
-- ---------------------------------------------------------------------------
alter table public.bank_payment_batches enable row level security;
create policy bank_batches_select on public.bank_payment_batches
  for select to authenticated
  using ((select app.has_permission_in_company('payroll.approve', company_id))
         or (select app.has_permission_in_company('payroll.export', company_id)));
create policy bank_batches_write on public.bank_payment_batches
  for all to authenticated
  using ((select app.has_permission_in_company('payroll.approve', company_id)))
  with check ((select app.has_permission_in_company('payroll.approve', company_id)));

alter table public.bank_payment_items enable row level security;
create policy bank_items_select on public.bank_payment_items
  for select to authenticated
  using (exists (select 1 from public.bank_payment_batches b where b.id = batch_id
                 and ((select app.has_permission_in_company('payroll.approve', b.company_id))
                      or (select app.has_permission_in_company('payroll.export', b.company_id)))));
create policy bank_items_write on public.bank_payment_items
  for all to authenticated
  using (exists (select 1 from public.bank_payment_batches b where b.id = batch_id
                 and (select app.has_permission_in_company('payroll.approve', b.company_id))))
  with check (exists (select 1 from public.bank_payment_batches b where b.id = batch_id
                 and (select app.has_permission_in_company('payroll.approve', b.company_id))));

alter table public.accounting_journals enable row level security;
create policy journals_select on public.accounting_journals
  for select to authenticated
  using ((select app.has_permission_in_company('payroll.read', company_id))
         or (select app.has_permission_in_company('payroll.export', company_id)));
create policy journals_write on public.accounting_journals
  for all to authenticated
  using ((select app.has_permission_in_company('payroll.approve', company_id)))
  with check ((select app.has_permission_in_company('payroll.approve', company_id)));

alter table public.accounting_journal_lines enable row level security;
create policy journal_lines_select on public.accounting_journal_lines
  for select to authenticated
  using (exists (select 1 from public.accounting_journals j where j.id = journal_id
                 and ((select app.has_permission_in_company('payroll.read', j.company_id))
                      or (select app.has_permission_in_company('payroll.export', j.company_id)))));
create policy journal_lines_write on public.accounting_journal_lines
  for all to authenticated
  using (exists (select 1 from public.accounting_journals j where j.id = journal_id
                 and (select app.has_permission_in_company('payroll.approve', j.company_id))))
  with check (exists (select 1 from public.accounting_journals j where j.id = journal_id
                 and (select app.has_permission_in_company('payroll.approve', j.company_id))));

-- ---------------------------------------------------------------------------
-- Payroll reconciliation: control totals versus the sum of the detail
-- ---------------------------------------------------------------------------
create or replace function public.reconcile_payroll_run(p_run uuid)
returns table (
  check_name text, expected numeric, actual numeric, difference numeric, ok boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_run public.payroll_runs%rowtype;
begin
  select * into v_run from public.payroll_runs where id = p_run;
  if not found then raise exception 'Run not found' using errcode = 'P0002'; end if;
  if not app.has_permission_in_company('payroll.read', v_run.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  return query
  with sums as (
    select
      coalesce((select sum(e.amount) from public.payroll_earnings e where e.run_id = p_run), 0) as earnings,
      coalesce((select sum(d.amount) from public.payroll_deductions d where d.run_id = p_run), 0) as deductions,
      coalesce((select sum(c.amount) from public.payroll_employer_contributions c where c.run_id = p_run), 0) as employer,
      coalesce((select sum(s.net_pay) from public.payroll_employee_snapshots s where s.run_id = p_run), 0) as net,
      coalesce((select count(*) from public.payroll_employee_snapshots s where s.run_id = p_run), 0) as headcount
  )
  select 'Gross equals sum of earnings', v_run.total_gross, sums.earnings,
         round(v_run.total_gross - sums.earnings, 2),
         abs(v_run.total_gross - sums.earnings) < 0.01 from sums
  union all
  select 'Deductions equal sum of deduction lines', v_run.total_deductions, sums.deductions,
         round(v_run.total_deductions - sums.deductions, 2),
         abs(v_run.total_deductions - sums.deductions) < 0.01 from sums
  union all
  select 'Employer contributions tie', v_run.total_employer, sums.employer,
         round(v_run.total_employer - sums.employer, 2),
         abs(v_run.total_employer - sums.employer) < 0.01 from sums
  union all
  select 'Gross minus deductions equals net',
         round(sums.earnings - sums.deductions, 2), sums.net,
         round((sums.earnings - sums.deductions) - sums.net, 2),
         abs((sums.earnings - sums.deductions) - sums.net) < 0.01 from sums
  union all
  select 'Headcount matches snapshots', v_run.employee_count::numeric,
         sums.headcount::numeric, (v_run.employee_count - sums.headcount)::numeric,
         v_run.employee_count = sums.headcount from sums;
end;
$$;

grant execute on function public.reconcile_payroll_run(uuid) to authenticated;
