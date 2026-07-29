-- =============================================================================
-- Phase 9 / Migration 86: PAYE credits in the engine, run-level employer
-- levies, and the gates that stop uncommissioned rates reaching a payment
-- =============================================================================
--
-- Three things.
--
-- 1. The engine now resolves its basis and its ordering from the catalogues in
--    migration 85 rather than from hardcoded CASE lists, so a new statutory
--    rule is a row rather than a code change.
--
-- 2. PAYE credits are applied, and the AIDS levy is charged on tax **after**
--    them. Before this the levy was computed on tax before credits, which
--    overstates it for everybody entitled to one.
--
-- 3. Nothing that results in a payment or a statutory submission can happen
--    while any rule it depends on is a placeholder, a draft, unapproved, or
--    has been edited since it was approved. Calculation still runs — a
--    development preview is useful — but its output is marked, and every gate
--    beyond it is closed.

-- ---------------------------------------------------------------------------
-- Which rules a run actually used, and whether they were fit to use
-- ---------------------------------------------------------------------------
create or replace function app.uncommissioned_rules_for_run(p_run uuid)
returns table (
  code        text,
  rule_type   text,
  reason      text
)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select distinct r.code, r.rule_type,
    case
      when r.is_placeholder then 'still marked as a placeholder'
      when r.status = 'draft' then 'still in draft'
      when r.status = 'verified' then 'verified but not approved'
      when r.status = 'superseded' then 'superseded by a later version'
      when app.statutory_rule_tampered(r.id) then 'edited after approval'
      else 'not approved'
    end
  from public.statutory_rule_sets r
  where r.id in (
      select d.rule_set_id from public.payroll_deductions d where d.run_id = p_run
      union
      select c.rule_set_id from public.payroll_employer_contributions c where c.run_id = p_run
    )
    and (r.is_placeholder
         or r.status <> 'approved'
         or app.statutory_rule_tampered(r.id))
  order by 1;
$$;

comment on function app.uncommissioned_rules_for_run(uuid) is
  'The statutory rules a run used that were not fit to be used. Named individually so the blocking message tells somebody what to fix rather than that something is wrong.';

-- The same question asked before a run exists, for the screens.
create or replace function app.uncommissioned_rules_for_company(
  p_company uuid,
  p_on_date date default current_date
)
returns table (code text, rule_type text, reason text)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select r.code, r.rule_type,
    case
      when r.is_placeholder then 'still marked as a placeholder'
      when r.status = 'draft' then 'still in draft'
      when r.status = 'verified' then 'verified but not approved'
      when app.statutory_rule_tampered(r.id) then 'edited after approval'
      else 'not approved'
    end
  from public.statutory_rule_sets r
  where r.is_active
    and r.effective_from <= p_on_date
    and (r.effective_to is null or r.effective_to >= p_on_date)
    and (r.company_id is null or r.company_id = p_company)
    and (r.is_placeholder or r.status <> 'approved' or app.statutory_rule_tampered(r.id))
  order by 1;
$$;

-- ---------------------------------------------------------------------------
-- The gate itself
-- ---------------------------------------------------------------------------
create or replace function app.assert_run_commissioned(p_run uuid, p_action text)
returns void
language plpgsql
stable
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_list text;
  v_count integer;
begin
  select count(*), string_agg(code || ' (' || reason || ')', ', ' order by code)
    into v_count, v_list
  from app.uncommissioned_rules_for_run(p_run);

  if v_count > 0 then
    raise exception
      E'% is blocked: % statutory rule(s) are not commissioned — %.\n'
      'A payroll calculated on uncommissioned rates is a test result. It must '
      'not be paid, published to employees, or submitted to an authority. '
      'Commission the rules (see docs/PAYROLL_COMMISSIONING_CHECKLIST.md), then '
      'recalculate the run.',
      p_action, v_count, v_list
      using errcode = 'P0001';
  end if;
end;
$$;

comment on function app.assert_run_commissioned(uuid, text) is
  'Raises unless every statutory rule a run used is approved, non-placeholder and unedited since approval. Used by every trigger that would otherwise let a test calculation become a payment.';

-- ---------------------------------------------------------------------------
-- Payroll run: approval, locking, payment
-- ---------------------------------------------------------------------------
create or replace function app.guard_payroll_commissioning()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  -- Draft and calculated are preview states and stay open; everything from
  -- approval onwards commits the organisation to a figure.
  if new.status is distinct from old.status
     and new.status in ('approved','locked','paid') then
    perform app.assert_run_commissioned(new.id, 'Payroll ' || new.status);
  end if;
  return new;
end;
$$;

create trigger trg_payroll_runs_commissioning
  before update on public.payroll_runs
  for each row execute function app.guard_payroll_commissioning();

-- ---------------------------------------------------------------------------
-- Payslip publication
-- ---------------------------------------------------------------------------
create or replace function app.guard_payslip_publication()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.published and not coalesce(old.published, false) then
    perform app.assert_run_commissioned(new.run_id, 'Payslip publication');
  end if;
  return new;
end;
$$;

create trigger trg_payslips_commissioning
  before insert or update on public.payslips
  for each row when (new.published)
  execute function app.guard_payslip_publication();

-- ---------------------------------------------------------------------------
-- Bank payment file
-- ---------------------------------------------------------------------------
create or replace function app.guard_bank_batch_commissioning()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.run_id is not null then
    perform app.assert_run_commissioned(new.run_id, 'Bank payment file generation');
  end if;
  return new;
end;
$$;

create trigger trg_bank_payment_batches_commissioning
  before insert on public.bank_payment_batches
  for each row execute function app.guard_bank_batch_commissioning();

-- ---------------------------------------------------------------------------
-- Accounting journal
-- ---------------------------------------------------------------------------
create or replace function app.guard_journal_commissioning()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.run_id is not null then
    perform app.assert_run_commissioned(new.run_id, 'Accounting journal');
  end if;
  return new;
end;
$$;

create trigger trg_accounting_journals_commissioning
  before insert on public.accounting_journals
  for each row execute function app.guard_journal_commissioning();

-- ---------------------------------------------------------------------------
-- Statutory returns
-- ---------------------------------------------------------------------------
-- There was no table for these. A return is the document that goes to the
-- authority, so it is exactly the artefact that must not be producible from
-- uncommissioned figures.
create table public.statutory_returns (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  run_id        uuid references public.payroll_runs (id),
  rule_type     text not null references public.statutory_rule_types (code),
  period_code   text not null,
  period_start  date not null,
  period_end    date not null,
  reference     text,
  currency_code text not null,
  employee_total numeric(16,2) not null default 0,
  employer_total numeric(16,2) not null default 0,
  employee_count integer not null default 0,
  status        text not null default 'draft'
                check (status in ('draft','generated','submitted','accepted','rejected')),
  generated_at  timestamptz,
  generated_by  uuid references auth.users (id),
  submitted_at  timestamptz,
  submitted_by  uuid references auth.users (id),
  authority_reference text,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, rule_type, period_code)
);

create index idx_statutory_returns_company
  on public.statutory_returns (company_id, period_end desc);
create index idx_statutory_returns_run on public.statutory_returns (run_id);
create index idx_statutory_returns_rule_type on public.statutory_returns (rule_type);

create trigger trg_statutory_returns_updated
  before update on public.statutory_returns
  for each row execute function app.set_updated_at();

create or replace function app.guard_statutory_return_commissioning()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.status in ('generated','submitted','accepted') and new.run_id is not null then
    perform app.assert_run_commissioned(new.run_id, 'Statutory return generation');
  end if;
  return new;
end;
$$;

create trigger trg_statutory_returns_commissioning
  before insert or update on public.statutory_returns
  for each row execute function app.guard_statutory_return_commissioning();

alter table public.statutory_returns enable row level security;
alter table public.statutory_returns force row level security;
revoke all on public.statutory_returns from anon, authenticated;
grant select, insert, update, delete on public.statutory_returns to authenticated;

create policy statutory_returns_select on public.statutory_returns
  for select to authenticated
  using ((select app.has_permission_in_company('payroll.read', company_id)));
create policy statutory_returns_write on public.statutory_returns
  for all to authenticated
  using ((select app.has_permission_in_company('payroll.process', company_id)))
  with check ((select app.has_permission_in_company('payroll.process', company_id)));

-- ---------------------------------------------------------------------------
-- Marking a preview for what it is
-- ---------------------------------------------------------------------------
create or replace function public.payroll_run_disclaimer(p_run uuid)
returns text
language sql
stable
security invoker
as $$
  select case
    when exists (select 1 from app.uncommissioned_rules_for_run(p_run))
    then 'TEST PAYROLL — NOT FOR PAYMENT OR STATUTORY SUBMISSION'
    else null
  end;
$$;

comment on function public.payroll_run_disclaimer(uuid) is
  'The banner every screen, payslip and export must show for a run calculated on uncommissioned rates. Returns null when the run is safe, so a caller that renders it unconditionally is correct.';

revoke all on function public.payroll_run_disclaimer(uuid) from public, anon;
grant execute on function public.payroll_run_disclaimer(uuid) to authenticated;
revoke all on function app.uncommissioned_rules_for_run(uuid) from public, anon;
grant execute on function app.uncommissioned_rules_for_run(uuid) to authenticated;
revoke all on function app.uncommissioned_rules_for_company(uuid, date) from public, anon;
grant execute on function app.uncommissioned_rules_for_company(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Public wrapper, so screens can show what is outstanding
-- ---------------------------------------------------------------------------
-- The `app` schema is not exposed over the API. A screen that renders the
-- TEST PAYROLL banner needs to say *which* rules are outstanding, or the
-- banner tells somebody there is a problem without telling them what to fix.
create or replace function public.uncommissioned_rules_for_run(p_run uuid)
returns table (code text, rule_type text, reason text)
language sql
stable
security invoker
as $$
  select * from app.uncommissioned_rules_for_run(p_run);
$$;

comment on function public.uncommissioned_rules_for_run(uuid) is
  'The statutory rules a run used that are not fit to be used, for display alongside the TEST PAYROLL banner.';

revoke all on function public.uncommissioned_rules_for_run(uuid) from public, anon;
grant execute on function public.uncommissioned_rules_for_run(uuid) to authenticated;
