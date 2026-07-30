-- =============================================================================
-- Phase 9 / Migration 91: the commissioning blocker register, and a hard
-- separation between test and production configuration
-- =============================================================================
--
-- Two things that have to be data rather than prose.
--
-- **The blocker register.** A list of outstanding blockers written into a
-- document is out of date the moment somebody fixes one, and nobody re-reads
-- it to find out. The register is therefore computed: the live findings come
-- from the database, and the surrounding metadata — owner, required input,
-- evidence, resolution criteria, what each blocker actually prevents — comes
-- from a catalogue keyed by blocker class.
--
-- The honest part of that is the "what it prevents" columns. Not every blocker
-- prevents everything. A placeholder tax rate stops payroll being approved but
-- not calculated; a placeholder mileage rate stops an expense being reimbursed
-- and has nothing to do with payroll; a seeded development account blocks
-- go-live without blocking any single operation. Marking them all as blocking
-- everything would be easier to write and useless to act on.
--
-- **Test records must not be able to become production configuration.** The
-- development database holds fictional rules, fictional companies and a test
-- payroll run. The failure mode is not that somebody deliberately promotes
-- them; it is that a dump is restored, a config file is copied, or a rule is
-- cloned to save typing, and a fictional rate quietly becomes live.

-- ---------------------------------------------------------------------------
-- Marking what is test
-- ---------------------------------------------------------------------------
alter table public.statutory_rule_sets
  add column if not exists is_test boolean not null default false;
alter table public.per_diem_rates
  add column if not exists is_test boolean not null default false;
alter table public.mileage_rates
  add column if not exists is_test boolean not null default false;
alter table public.payroll_runs
  add column if not exists is_test boolean not null default false;

comment on column public.statutory_rule_sets.is_test is
  'Fictional configuration that exists to exercise the engine. Distinct from is_placeholder: a placeholder is a real rule awaiting real figures, a test rule is not a real rule at all and must never be commissioned.';

-- Everything currently in this database is fictional.
update public.statutory_rule_sets set is_test = true;
update public.per_diem_rates set is_test = true;
update public.mileage_rates set is_test = true;
update public.payroll_runs set is_test = true;

-- ---------------------------------------------------------------------------
-- A test record cannot become production configuration
-- ---------------------------------------------------------------------------
create or replace function app.forbid_test_promotion()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.is_test then
    if new.environment_scope = 'production' then
      raise exception
        'Rule %: a test record cannot be scoped to production. Commission a new '
        'rule from the authorised instrument instead of promoting a fictional one.',
        coalesce(new.code, new.id::text) using errcode = 'P0001';
    end if;
    if new.status in ('verified','approved') then
      raise exception
        'Rule %: a test record cannot be % . Test configuration exists to '
        'exercise the engine and is not eligible for commissioning.',
        coalesce(new.code, new.id::text), new.status using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

comment on function app.forbid_test_promotion() is
  'Stops fictional configuration reaching a commissioned state. The realistic failure is not deliberate promotion — it is a restored dump, a copied config file, or a rule cloned to save typing.';

create trigger trg_statutory_rule_sets_test_promotion
  before insert or update on public.statutory_rule_sets
  for each row execute function app.forbid_test_promotion();

-- The travel tables carry status and environment_scope too.
create or replace function app.forbid_test_travel_promotion()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.is_test and (new.environment_scope = 'production'
                      or new.status in ('verified','approved')) then
    raise exception
      'A test travel rate cannot be commissioned or scoped to production.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger trg_per_diem_rates_test_promotion
  before insert or update on public.per_diem_rates
  for each row execute function app.forbid_test_travel_promotion();

create trigger trg_mileage_rates_test_promotion
  before insert or update on public.mileage_rates
  for each row execute function app.forbid_test_travel_promotion();

-- ---------------------------------------------------------------------------
-- What each class of blocker is, and what it actually prevents
-- ---------------------------------------------------------------------------
create table public.commissioning_blocker_types (
  code            text primary key,
  title           text not null,
  affected_function text not null,
  severity        text not null check (severity in ('blocker','warning')),
  owner_role      text not null,
  required_input  text not null,
  required_evidence text not null,
  resolution_criteria text not null,
  -- Precisely what this class stops. Calculation stays open for every one of
  -- them: previewing a configuration is how anybody checks it.
  blocks_calculation        boolean not null default false,
  blocks_approval           boolean not null default false,
  blocks_locking            boolean not null default false,
  blocks_payslips           boolean not null default false,
  blocks_bank_file          boolean not null default false,
  blocks_journals           boolean not null default false,
  blocks_statutory_reporting boolean not null default false,
  blocks_payment_marking    boolean not null default false,
  blocks_expense_payment    boolean not null default false,
  blocks_go_live            boolean not null default true,
  created_at      timestamptz not null default now()
);

comment on table public.commissioning_blocker_types is
  'The classes of commissioning blocker, each stating what it actually prevents. Not every blocker prevents everything — a placeholder mileage rate has nothing to do with payroll approval — and recording them as if they did would make the register unusable for deciding what to do next.';

insert into public.commissioning_blocker_types
  (code, title, affected_function, severity, owner_role, required_input,
   required_evidence, resolution_criteria,
   blocks_approval, blocks_locking, blocks_payslips, blocks_bank_file,
   blocks_journals, blocks_statutory_reporting, blocks_payment_marking,
   blocks_expense_payment)
values
  ('STAT_UNCOMMISSIONED',
   'Statutory rule is a placeholder, draft, or otherwise not approved',
   'PAYE, AIDS Levy, NSSA, ZIMDEF and NEC calculation',
   'blocker', 'Payroll manager, with statutory compliance owner as approver',
   'The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date',
   'A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule',
   'status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached',
   true, true, true, true, true, true, true, false),

  ('STAT_TAMPERED',
   'An approved statutory rule was edited after approval',
   'Every payroll calculation using that rule',
   'blocker', 'Payroll manager',
   'Either a reversal of the edit, or a new rule set carrying the corrected figures with its own effective date',
   'The checksum matching the figures again, and a record of what changed and why',
   'app.statutory_rule_tampered() returns false for every approved rule',
   true, true, true, true, true, true, true, false),

  ('TRAVEL_UNCOMMISSIONED',
   'Travel rate is a placeholder or is not approved',
   'Per diem and mileage pricing on expense claims',
   'blocker', 'Finance, with the policy approver as signatory',
   'The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper',
   'The board minute or policy document that authorises the amounts, and its approval date',
   'status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded',
   false, false, false, false, false, false, false, true),

  ('DEV_ACCOUNT_PRESENT',
   'A seeded development account still exists',
   'Authentication — these accounts share a documented password',
   'blocker', 'IT administrator',
   'Real accounts created through the invitation flow for everyone who needs access',
   'The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers',
   'No user remains whose email matches the seeded development domain',
   false, false, false, false, false, false, false, false),

  ('STORAGE_PUBLIC',
   'A storage bucket holding employee documents is public',
   'Document security',
   'blocker', 'IT administrator',
   'The bucket set to private',
   'The bucket listed as not public, and a signed URL required to retrieve a document',
   'No bucket in storage is public',
   false, false, false, false, false, false, false, false),

  ('NO_PAYROLL_GROUP',
   'A company has no payroll group',
   'Payroll cannot be run for that company at all',
   'warning', 'Payroll manager',
   'A payroll group for the company, or a recorded decision that it is not paid from this system',
   'Either the group exists, or the decision is minuted',
   'Every unarchived company has a payroll group, or its exclusion is recorded',
   false, false, false, false, false, false, false, false),

  ('STAT_TYPE_UNCONFIGURED',
   'A statutory rule type has no rule set',
   'That levy is not applied to anybody',
   'warning', 'Statutory compliance owner',
   'Either the commissioned rule, or confirmation the levy does not apply to this group',
   'The rule set, or a minuted decision that the employer is not liable',
   'Every active statutory rule type has a rule set, or is deactivated with a reason',
   false, false, false, false, false, false, false, false)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- The register itself
-- ---------------------------------------------------------------------------
create or replace function app.commissioning_blockers()
returns table (
  blocker_id    text,
  blocker_type  text,
  description   text,
  affected_function text,
  severity      text,
  environment   text,
  owner_role    text,
  required_input text,
  required_evidence text,
  status        text,
  resolution_criteria text,
  blocks        text
)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  with findings as (
    -- Statutory rules not fit to use
    select 'STAT_UNCOMMISSIONED' as type_code,
           'STAT-' || s.code as id,
           'Statutory rule "' || s.code || '" (' || s.rule_type || ') is ' ||
           case when s.is_test then 'a test record'
                when s.is_placeholder then 'a placeholder'
                else s.status end as descr,
           s.environment_scope as env
    from public.statutory_rule_sets s
    where s.is_active and (s.is_placeholder or s.status <> 'approved')

    union all
    select 'STAT_TAMPERED', 'TAMPER-' || s.code,
           'Statutory rule "' || s.code || '" was edited after approval',
           s.environment_scope
    from public.statutory_rule_sets s
    where s.status = 'approved' and app.statutory_rule_tampered(s.id)

    union all
    -- Travel rates
    select 'TRAVEL_UNCOMMISSIONED',
           'TRAVEL-PD-' || upper(p.destination_type),
           'Per diem rate "' || p.destination_type || '" for ' || c.name || ' is ' ||
           case when p.is_test then 'a test record'
                when p.is_placeholder then 'a placeholder' else p.status end,
           p.environment_scope
    from public.per_diem_rates p
    join public.companies c on c.id = p.company_id
    where (p.is_placeholder or p.status <> 'approved')
      and (p.effective_to is null or p.effective_to >= current_date)

    union all
    select 'TRAVEL_UNCOMMISSIONED',
           'TRAVEL-MI-' || upper(m.vehicle_type),
           'Mileage rate "' || m.vehicle_type || '" for ' || c.name || ' is ' ||
           case when m.is_test then 'a test record'
                when m.is_placeholder then 'a placeholder' else m.status end,
           m.environment_scope
    from public.mileage_rates m
    join public.companies c on c.id = m.company_id
    where (m.is_placeholder or m.status <> 'approved')
      and (m.effective_to is null or m.effective_to >= current_date)

    union all
    -- Access
    select 'DEV_ACCOUNT_PRESENT',
           'ACCT-' || split_part(u.email, '@', 1),
           'Seeded development account still present: ' || u.email,
           'development'
    from auth.users u
    where u.email like '%@zimgroup.example'

    union all
    select 'STORAGE_PUBLIC', 'STORAGE-' || b.id,
           'Storage bucket "' || b.id || '" is public', 'all'
    from storage.buckets b where b.public

    union all
    -- Warnings
    select 'NO_PAYROLL_GROUP', 'GROUP-' || replace(c.name, ' ', '-'),
           'Company "' || c.name || '" has no payroll group', 'all'
    from public.companies c
    where not c.is_archived
      and not exists (select 1 from public.payroll_groups g where g.company_id = c.id)

    union all
    select 'STAT_TYPE_UNCONFIGURED', 'TYPE-' || t.code,
           'No rule set exists for statutory type "' || t.code || '"', 'all'
    from public.statutory_rule_types t
    where t.is_active
      and not exists (select 1 from public.statutory_rule_sets r where r.rule_type = t.code)
  )
  select
    f.id,
    f.type_code,
    f.descr,
    bt.affected_function,
    bt.severity,
    f.env,
    bt.owner_role,
    bt.required_input,
    bt.required_evidence,
    'open'::text,
    bt.resolution_criteria,
    nullif(concat_ws(', ',
      case when bt.blocks_calculation then 'calculation' end,
      case when bt.blocks_approval then 'approval' end,
      case when bt.blocks_locking then 'locking' end,
      case when bt.blocks_payslips then 'payslips' end,
      case when bt.blocks_bank_file then 'bank file' end,
      case when bt.blocks_journals then 'journals' end,
      case when bt.blocks_statutory_reporting then 'statutory reporting' end,
      case when bt.blocks_payment_marking then 'payment marking' end,
      case when bt.blocks_expense_payment then 'expense payment' end
    ), '')
  from findings f
  join public.commissioning_blocker_types bt on bt.code = f.type_code
  order by bt.severity, f.type_code, f.id;
$$;

comment on function app.commissioning_blockers() is
  'The commissioning blocker register: every outstanding item with its owner, the input and evidence needed to close it, and precisely which payroll operations it prevents. Computed, so it cannot drift from the database it describes.';

-- ---------------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------------
alter table public.commissioning_blocker_types enable row level security;
alter table public.commissioning_blocker_types force row level security;
revoke all on public.commissioning_blocker_types from anon, authenticated;
grant select on public.commissioning_blocker_types to authenticated;

create policy commissioning_blocker_types_select
  on public.commissioning_blocker_types
  for select to authenticated using ((select app.is_active_user()));

revoke all on function app.commissioning_blockers() from public, anon;
grant execute on function app.commissioning_blockers() to authenticated;
revoke all on function app.forbid_test_promotion() from public, anon;
revoke all on function app.forbid_test_travel_promotion() from public, anon;
