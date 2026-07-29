-- =============================================================================
-- Phase 9 / Migration 85: distinct statutory rule types, calculation bases and
-- PAYE credits
-- =============================================================================
--
-- The previous model had five generic `kind` values — income_tax,
-- social_security, levy, pension, other — and the payroll engine ordered rules
-- by a hardcoded CASE over them. Two problems followed.
--
-- **The AIDS levy was modelled wrongly in substance.** It was a `levy` charged
-- on `other_rule_result` pointing at PAYE. The chaining shape was right, but
-- the levy is charged on PAYE *after credits*, and this system had no concept
-- of a credit at all — so the base was tax before credits, which overstates it
-- for every employee entitled to one.
--
-- **ZIMDEF and NEC could not be expressed.** The training levy is employer-only
-- and charged on the company's monthly gross wage bill, not on any one
-- employee's earnings; there was no wage-bill base. NEC contributions vary by
-- industry and by company and there was nowhere to say so.
--
-- **And adding a sixth statutory rule meant editing the engine**, because the
-- ordering CASE and the basis CASE both enumerated the values they knew.
--
-- This migration replaces both enumerations with catalogues. A new statutory
-- rule is now a row: it declares its calculation sequence and its calculation
-- base, and the engine reads both. Only a genuinely new *kind of arithmetic*
-- needs code.
--
-- No figures are commissioned here. Every existing rule is marked
-- `is_placeholder` and left in `draft`.

-- ---------------------------------------------------------------------------
-- What kinds of statutory rule exist
-- ---------------------------------------------------------------------------
create table public.statutory_rule_types (
  code            text primary key,
  name            text not null,
  jurisdiction    text not null default 'ZW',
  description     text not null,
  -- Order of application within a payroll calculation. Contributions that
  -- reduce taxable pay must run before income tax; a charge on the tax result
  -- must run after it. The engine reads this instead of a hardcoded CASE.
  calculation_sequence integer not null,
  default_calculation_base text not null,
  has_employee_component boolean not null default false,
  has_employer_component boolean not null default false,
  requires_bands  boolean not null default false,
  requires_ceiling boolean not null default false,
  -- Whether the charge is computed per employee or once for the whole run.
  scope           text not null default 'per_employee'
                  check (scope in ('per_employee','per_run')),
  -- Shown as its own line on the payslip and in reports, rather than being
  -- folded into a total.
  payslip_label   text not null,
  is_company_specific boolean not null default false,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);

comment on table public.statutory_rule_types is
  'The kinds of statutory rule this system can apply. Adding a row adds a statutory rule; the payroll engine reads calculation_sequence and calculation base from here rather than enumerating them in code.';

comment on column public.statutory_rule_types.scope is
  'per_employee charges each person; per_run charges the employer once against a run-level figure such as the gross wage bill (ZIMDEF).';

-- ---------------------------------------------------------------------------
-- What a rule can be charged on
-- ---------------------------------------------------------------------------
create table public.statutory_calculation_bases (
  code          text primary key,
  name          text not null,
  description   text not null,
  -- How the engine obtains the figure. Adding a base that reuses one of these
  -- needs no code; a new resolution does.
  resolution    text not null
                check (resolution in
                  ('taxable_income','gross','basic','insurable_earnings',
                   'rule_result','rule_result_after_credits','wage_bill')),
  requires_basis_rule boolean not null default false,
  created_at    timestamptz not null default now()
);

insert into public.statutory_calculation_bases
  (code, name, description, resolution, requires_basis_rule) values
  ('taxable_income', 'Taxable income',
   'Gross pay less allowable deductions and exempt earnings.', 'taxable_income', false),
  ('gross', 'Gross pay', 'Total earnings before any deduction.', 'gross', false),
  ('basic', 'Basic pay', 'Contractual basic pay, prorated for part periods.', 'basic', false),
  ('insurable_earnings', 'Insurable earnings',
   'Earnings subject to social security, up to the declared ceiling.',
   'insurable_earnings', false),
  ('tax_before_credits', 'Tax before credits',
   'The income tax figure produced by the bands, before credits are applied.',
   'rule_result', true),
  ('tax_after_credits', 'Tax after credits',
   'The income tax actually payable, after credits have been deducted. This is the correct base for the AIDS levy: charging it on tax before credits overstates it for every employee entitled to a credit.',
   'rule_result_after_credits', true),
  ('wage_bill', 'Monthly gross wage bill',
   'The total gross pay of the run. Used by employer-only charges that are levied on the payroll as a whole rather than on any individual.',
   'wage_bill', false)
on conflict (code) do nothing;

alter table public.statutory_rule_types
  add constraint statutory_rule_types_base_fkey
  foreign key (default_calculation_base)
  references public.statutory_calculation_bases (code);

-- ---------------------------------------------------------------------------
-- The Zimbabwean statutory rules, as distinct types
-- ---------------------------------------------------------------------------
-- Structure only. Every rate, band, ceiling and threshold is left to
-- commissioning, because those are figures and figures need a source.
insert into public.statutory_rule_types
  (code, name, jurisdiction, description, calculation_sequence,
   default_calculation_base, has_employee_component, has_employer_component,
   requires_bands, requires_ceiling, scope, payslip_label, is_company_specific)
values
  ('NSSA_POBS', 'NSSA Pension and Other Benefits Scheme', 'ZW',
   'National social security contribution. Employee and employer each contribute a percentage of insurable earnings, subject to a ceiling.',
   10, 'insurable_earnings', true, true, false, true, 'per_employee',
   'NSSA', false),

  ('NEC_OR_INDUSTRY_RULE', 'NEC or industry council contribution', 'ZW',
   'National Employment Council or industry body contribution. Varies by industry and by company — not every employer has one, and the rates differ where they do. Configured per company.',
   20, 'gross', true, true, false, false, 'per_employee',
   'NEC', true),

  ('PAYE', 'Pay As You Earn', 'ZW',
   'Employee income tax on a progressive band scale, reduced by any credits the employee is entitled to.',
   30, 'taxable_income', true, false, true, false, 'per_employee',
   'PAYE', false),

  ('AIDS_LEVY', 'AIDS Levy', 'ZW',
   'A percentage of PAYE after credits — not a contribution on gross salary. It must be shown as its own line, because it is a separate charge with its own base.',
   40, 'tax_after_credits', true, false, false, false, 'per_employee',
   'AIDS Levy', false),

  ('ZIMDEF_TRAINING_LEVY', 'ZIMDEF manpower development levy', 'ZW',
   'Employer-only levy on the monthly gross wage bill. There is no employee deduction. Applicability depends on the employer''s registration.',
   50, 'wage_bill', false, true, false, false, 'per_run',
   'ZIMDEF', true)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- PAYE credits
-- ---------------------------------------------------------------------------
-- Credits reduce the tax payable, and therefore the base of the AIDS levy.
-- Without them both figures are wrong for anyone entitled to one.
create table public.statutory_credit_types (
  code          text primary key,
  name          text not null,
  description   text not null,
  jurisdiction  text not null default 'ZW',
  -- Whether the amount is fixed per period or derived from something the
  -- employee spent or contributed.
  credit_basis  text not null default 'fixed'
                check (credit_basis in ('fixed','percentage_of_contribution')),
  requires_evidence boolean not null default true,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

insert into public.statutory_credit_types
  (code, name, description, credit_basis, requires_evidence) values
  ('ELDERLY', 'Elderly person credit',
   'Credit for a taxpayer who has reached the qualifying age.', 'fixed', true),
  ('DISABLED', 'Disabled person credit',
   'Credit for a taxpayer who is, or maintains, a disabled person.', 'fixed', true),
  ('BLIND', 'Blind person credit',
   'Credit for a taxpayer who is blind.', 'fixed', true),
  ('MEDICAL_AID', 'Medical aid contribution credit',
   'Credit expressed as a percentage of medical aid contributions paid.',
   'percentage_of_contribution', true),
  ('MEDICAL_EXPENSE', 'Medical expense credit',
   'Credit expressed as a percentage of qualifying medical expenses.',
   'percentage_of_contribution', true)
on conflict (code) do nothing;

-- The value of a credit belongs to a specific version of a rule set, because
-- credits change with the tax tables and must move with them.
create table public.statutory_rule_credits (
  id            uuid primary key default gen_random_uuid(),
  rule_set_id   uuid not null references public.statutory_rule_sets (id) on delete cascade,
  credit_type_id text not null references public.statutory_credit_types (code),
  amount        numeric(14,4),
  percentage    numeric(6,3),
  period_basis  text not null default 'period'
                check (period_basis in ('period','annual')),
  created_at    timestamptz not null default now(),
  unique (rule_set_id, credit_type_id),
  constraint statutory_rule_credits_value_check
    check (amount is not null or percentage is not null)
);

comment on table public.statutory_rule_credits is
  'Credit values, versioned with the tax table they belong to. A credit reduces PAYE and therefore also reduces the AIDS levy base.';

-- Which credits an individual is entitled to, and from when.
create table public.employee_statutory_credits (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  credit_type_id text not null references public.statutory_credit_types (code),
  effective_from date not null,
  effective_to  date,
  evidence_document_id uuid references public.documents (id),
  note          text,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  constraint employee_statutory_credits_period_check
    check (effective_to is null or effective_to >= effective_from)
);

create index idx_employee_statutory_credits_employee
  on public.employee_statutory_credits (employee_id, effective_from desc);
create index idx_employee_statutory_credits_company
  on public.employee_statutory_credits (company_id);
create index idx_statutory_rule_credits_rule
  on public.statutory_rule_credits (rule_set_id);
create index idx_statutory_rule_credits_type
  on public.statutory_rule_credits (credit_type_id);

-- ---------------------------------------------------------------------------
-- Commissioning columns on the rule set itself
-- ---------------------------------------------------------------------------
alter table public.statutory_rule_sets
  add column if not exists rule_type text references public.statutory_rule_types (code),
  add column if not exists jurisdiction text not null default 'ZW',
  add column if not exists pay_frequency text
    check (pay_frequency in ('daily','weekly','fortnightly','monthly','annual')),
  add column if not exists calculation_base text
    references public.statutory_calculation_bases (code),
  add column if not exists source_document text,
  add column if not exists source_published_date date,
  add column if not exists entered_by uuid references auth.users (id),
  add column if not exists verified_by uuid references auth.users (id),
  add column if not exists verified_at timestamptz,
  add column if not exists status text not null default 'draft'
    check (status in ('draft','verified','approved','superseded')),
  add column if not exists is_placeholder boolean not null default true,
  add column if not exists environment_scope text not null default 'development'
    check (environment_scope in ('development','staging','production')),
  add column if not exists version integer not null default 1,
  add column if not exists checksum text,
  add column if not exists superseded_by uuid references public.statutory_rule_sets (id);

comment on column public.statutory_rule_sets.status is
  'draft -> verified -> approved -> superseded. Only an approved, non-placeholder rule may be used to finalise payroll. Passing format validation is not enough: a figure has to be checked by a second person and approved by a third.';
comment on column public.statutory_rule_sets.is_placeholder is
  'True until an authorised figure with a real source replaces it. Development seeds are placeholders and must remain marked as such.';
comment on column public.statutory_rule_sets.checksum is
  'Digest of the commissioned values. Changing a rate after approval changes the checksum, which the guard detects.';

-- Map the existing rows onto the new model, marking them for what they are.
update public.statutory_rule_sets set
  rule_type = case code when 'PAYE' then 'PAYE'
                        when 'SSEC' then 'NSSA_POBS'
                        when 'LEVY' then 'AIDS_LEVY' end,
  calculation_base = case code when 'PAYE' then 'taxable_income'
                               when 'SSEC' then 'insurable_earnings'
                               when 'LEVY' then 'tax_after_credits' end,
  pay_frequency = 'monthly',
  jurisdiction = 'ZW',
  status = 'draft',
  is_placeholder = true,
  environment_scope = 'development'
where code in ('PAYE','SSEC','LEVY');

-- Rename LEVY to say what it is. The old code was generic enough to be applied
-- to something else by mistake.
update public.statutory_rule_sets
   set code = 'AIDS_LEVY', name = 'AIDS Levy'
 where code = 'LEVY';
update public.statutory_rule_sets
   set code = 'NSSA_POBS', name = 'NSSA Pension and Other Benefits Scheme'
 where code = 'SSEC';

-- Anything created from now on must say which type it is.
alter table public.statutory_rule_sets
  alter column rule_type set not null,
  alter column calculation_base set not null;

-- ---------------------------------------------------------------------------
-- Commissioning cannot be a formality
-- ---------------------------------------------------------------------------
-- Separation of duties, in the database rather than in a process document.
-- The person who typed a tax rate is not the person who confirms it matches
-- the instrument, and neither is the person who authorises its use.
create or replace function app.enforce_statutory_commissioning()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_required_source boolean;
begin
  -- A rule may only advance one step at a time, and only forwards.
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if not (
      (old.status = 'draft'    and new.status in ('verified','superseded'))
      or (old.status = 'verified' and new.status in ('approved','draft','superseded'))
      or (old.status = 'approved' and new.status = 'superseded')
    ) then
      raise exception
        'Invalid commissioning transition % -> % for %',
        old.status, new.status, new.code
        using errcode = 'P0001';
    end if;
  end if;

  if new.status in ('verified','approved') then
    v_required_source :=
      new.source_reference is not null
      and new.source_reference !~* 'placeholder|tbc|todo|as advised'
      and new.source_document is not null
      and new.source_published_date is not null;

    if not v_required_source then
      raise exception
        'Rule % cannot be % without a source reference, a source document and its publication date',
        new.code, new.status using errcode = 'P0001';
    end if;

    if new.is_placeholder then
      raise exception
        'Rule % is still marked as a placeholder and cannot be %',
        new.code, new.status using errcode = 'P0001';
    end if;

    if new.entered_by is null then
      raise exception 'Rule % has no entered_by', new.code using errcode = 'P0001';
    end if;
  end if;

  if new.status = 'verified' then
    if new.verified_by is null then
      raise exception 'Rule % cannot be verified without verified_by', new.code
        using errcode = 'P0001';
    end if;
    if new.verified_by = new.entered_by then
      raise exception
        'Rule %: the person who entered a statutory figure cannot also verify it',
        new.code using errcode = 'P0001';
    end if;
    new.verified_at := coalesce(new.verified_at, now());
  end if;

  if new.status = 'approved' then
    if new.approved_by is null then
      raise exception 'Rule % cannot be approved without approved_by', new.code
        using errcode = 'P0001';
    end if;
    if new.verified_by is null then
      raise exception 'Rule % must be verified before it is approved', new.code
        using errcode = 'P0001';
    end if;
    if new.approved_by in (new.entered_by, new.verified_by) then
      raise exception
        'Rule %: approval must come from someone other than the person who entered or verified it',
        new.code using errcode = 'P0001';
    end if;
    new.approved_at := coalesce(new.approved_at, now());
  end if;

  -- The checksum covers everything that decides money, and is frozen the
  -- moment the rule is approved. Recomputing it on every update would be
  -- worse than useless: an edit to an approved rate would silently update the
  -- very value meant to detect that edit. So it is computed while the rule is
  -- still being commissioned, sealed on approval, and never touched again.
  if tg_op = 'UPDATE' and old.status = 'approved' and new.status = 'approved' then
    new.checksum := old.checksum;
    return new;
  end if;

  new.checksum := encode(extensions.digest(concat_ws('|',
    new.code, new.rule_type, new.calculation, new.calculation_base,
    new.currency_code, new.pay_frequency,
    coalesce(new.employee_rate::text,''), coalesce(new.employer_rate::text,''),
    coalesce(new.ceiling_amount::text,''), coalesce(new.fixed_amount::text,''),
    new.effective_from::text, coalesce(new.effective_to::text,''),
    coalesce((select string_agg(b.band_order || ':' || b.lower_bound || ':' ||
                                coalesce(b.upper_bound::text,'') || ':' || b.rate_percent,
                                ',' order by b.band_order)
              from public.tax_bands b where b.rule_set_id = new.id), '')
  ), 'sha256'), 'hex');

  return new;
end;
$$;

create trigger trg_statutory_rule_sets_commissioning
  before insert or update on public.statutory_rule_sets
  for each row execute function app.enforce_statutory_commissioning();

comment on function app.enforce_statutory_commissioning() is
  'Commissioning control for statutory rates: forward-only status transitions, a real source before verification, and three different people to enter, verify and approve. A figure that decides what somebody is paid should not become active because one person typed it and it parsed.';

-- An approved rule whose figures were edited afterwards.
create or replace function app.statutory_rule_tampered(p_rule uuid)
returns boolean
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select exists (
    select 1 from public.statutory_rule_sets r
    where r.id = p_rule
      and r.status = 'approved'
      and r.checksum is distinct from encode(extensions.digest(concat_ws('|',
            r.code, r.rule_type, r.calculation, r.calculation_base,
            r.currency_code, r.pay_frequency,
            coalesce(r.employee_rate::text,''), coalesce(r.employer_rate::text,''),
            coalesce(r.ceiling_amount::text,''), coalesce(r.fixed_amount::text,''),
            r.effective_from::text, coalesce(r.effective_to::text,''),
            coalesce((select string_agg(b.band_order || ':' || b.lower_bound || ':' ||
                                        coalesce(b.upper_bound::text,'') || ':' || b.rate_percent,
                                        ',' order by b.band_order)
                      from public.tax_bands b where b.rule_set_id = r.id), '')
          ), 'sha256'), 'hex'));
$$;

-- Editing a band after approval must move the rule's checksum too, or the
-- digest would only ever cover the parent row.
create or replace function app.refresh_rule_checksum()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare v_rule uuid := coalesce(new.rule_set_id, old.rule_set_id);
begin
  update public.statutory_rule_sets set version = version
   where id = v_rule;   -- no-op update, fires the checksum trigger
  return coalesce(new, old);
end;
$$;

create trigger trg_tax_bands_checksum
  after insert or update or delete on public.tax_bands
  for each row execute function app.refresh_rule_checksum();

-- ---------------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'statutory_rule_types','statutory_calculation_bases','statutory_credit_types',
    'statutory_rule_credits','employee_statutory_credits'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- The catalogues describe how payroll works; they are not themselves sensitive.
do $$
declare t text;
begin
  foreach t in array array[
    'statutory_rule_types','statutory_calculation_bases','statutory_credit_types'
  ] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user()))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using ((select app.has_permission('payroll.configure')))
      with check ((select app.has_permission('payroll.configure')))
    $p$, t, t);
  end loop;
end $$;

create policy statutory_rule_credits_select on public.statutory_rule_credits
  for select to authenticated using ((select app.is_active_user()));
create policy statutory_rule_credits_write on public.statutory_rule_credits
  for all to authenticated
  using ((select app.has_permission('payroll.configure')))
  with check ((select app.has_permission('payroll.configure')));

-- An individual's credit entitlement says something about their age, health or
-- disability, so it is read like other sensitive employee data.
create policy employee_statutory_credits_select on public.employee_statutory_credits
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('payroll.read', company_id)));
create policy employee_statutory_credits_write on public.employee_statutory_credits
  for all to authenticated
  using ((select app.has_permission_in_company('payroll.configure', company_id)))
  with check ((select app.has_permission_in_company('payroll.configure', company_id)));

revoke all on function app.statutory_rule_tampered(uuid) from public, anon;
grant execute on function app.statutory_rule_tampered(uuid) to authenticated;

-- The rows above were rewritten before the checksum trigger existed, so touch
-- them once to populate it. Without this the digest is null on exactly the
-- rules that most need one.
update public.statutory_rule_sets set version = version;
