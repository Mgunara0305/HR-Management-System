-- =============================================================================
-- Phase 9 / Migration 94: intake categories on the blocker register
-- =============================================================================
--
-- The register already says what each blocker is and what it prevents. What it
-- did not say is *who you go and talk to*, which is the only question that
-- matters when the list is handed to somebody as a work item.
--
-- The categories are collection tasks, not severities: "obtain the tax tables"
-- and "obtain the instrument that sets them" go to the same person but are two
-- different things to come back with, and a rule is not closed until both
-- arrive. So a statutory rule appears under figures *and* documents, and the
-- intake document lists it twice on purpose.

alter table public.commissioning_blocker_types
  add column if not exists intake_category text,
  add column if not exists secondary_intake_category text,
  add column if not exists intake_sequence integer not null default 100;

comment on column public.commissioning_blocker_types.intake_category is
  'What has to be collected to close this, expressed as the task rather than the symptom. Drives the grouping in docs/PAYROLL_COMMISSIONING_INTAKE.md.';
comment on column public.commissioning_blocker_types.secondary_intake_category is
  'A second thing that must also be collected. A statutory rule needs both the figures and the instrument, and neither alone closes it.';
comment on column public.commissioning_blocker_types.intake_sequence is
  'Order the categories can realistically be worked in. Nothing later can start before what precedes it — a parallel run cannot begin while the rates it would test are placeholders.';

update public.commissioning_blocker_types set
  intake_category = 'statutory_figures',
  secondary_intake_category = 'statutory_source_documents',
  intake_sequence = 10
where code in ('STAT_UNCOMMISSIONED','STAT_TAMPERED','STAT_TYPE_UNCONFIGURED');

update public.commissioning_blocker_types set
  intake_category = 'company_policies',
  intake_sequence = 20
where code = 'TRAVEL_UNCOMMISSIONED';

update public.commissioning_blocker_types set
  intake_category = 'user_accounts_and_separation_of_duties',
  intake_sequence = 30
where code = 'DEV_ACCOUNT_PRESENT';

update public.commissioning_blocker_types set
  intake_category = 'infrastructure_and_production_readiness',
  intake_sequence = 50
where code in ('STORAGE_PUBLIC','NO_PAYROLL_GROUP');

alter table public.commissioning_blocker_types
  alter column intake_category set not null;

-- The six categories, including the one that has no blockers yet because it
-- cannot be started until the rates it would test exist.
create table public.commissioning_intake_categories (
  code          text primary key,
  title         text not null,
  description   text not null,
  owner_role    text not null,
  sequence      integer not null,
  blocked_by    text,
  created_at    timestamptz not null default now()
);

insert into public.commissioning_intake_categories
  (code, title, description, owner_role, sequence, blocked_by) values
  ('statutory_figures', 'Statutory figures',
   'The rates, bands, ceilings and credits themselves, transcribed from the instruments that set them.',
   'Statutory compliance owner, with the payroll manager entering', 10, null),

  ('statutory_source_documents', 'Statutory source documents',
   'The instruments themselves, held on file. A reference to a document is not the document, and the attachment requirement cannot be waived — not by the emergency override, not by anything.',
   'Statutory compliance owner', 20, null),

  ('company_policies', 'Company policies',
   'Travel rates, rounding and cutoff. Set by the company rather than by statute, so authorised by a board minute or policy document rather than an instrument.',
   'Finance, with the policy approver signing', 30, null),

  ('user_accounts_and_separation_of_duties', 'Real accounts and separation of duties',
   'Three different named people per rule — one to enter, one to verify against the document, one to approve — as real accounts. The nine seeded accounts must go first.',
   'IT administrator and HR', 40, null),

  ('parallel_payroll', 'Independent parallel payroll',
   'Expected figures prepared from the instruments and the incumbent payroll, by somebody who has not seen this system''s output. The only check that can catch a wrong model rather than a wrong implementation.',
   'Payroll officer or accountant, independent of engineering', 50,
   'Cannot begin until statutory figures and company policies are commissioned — there is nothing meaningful to compare against while the rates are placeholders.'),

  ('infrastructure_and_production_readiness', 'Infrastructure and production readiness',
   'Staging project, storage privacy, scheduled jobs, backup restore, monitoring.',
   'Engineering and IT', 60, null)
on conflict (code) do nothing;

alter table public.commissioning_blocker_types
  add constraint commissioning_blocker_types_intake_fkey
  foreign key (intake_category)
  references public.commissioning_intake_categories (code);

-- ---------------------------------------------------------------------------
-- Register, with the intake grouping
-- ---------------------------------------------------------------------------
drop function if exists app.commissioning_blockers();

create function app.commissioning_blockers()
returns table (
  blocker_id    text,
  blocker_type  text,
  intake_category text,
  secondary_intake_category text,
  intake_sequence integer,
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
    f.id, f.type_code,
    bt.intake_category, bt.secondary_intake_category, bt.intake_sequence,
    f.descr, bt.affected_function, bt.severity, f.env, bt.owner_role,
    bt.required_input, bt.required_evidence, 'open'::text,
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
  order by bt.intake_sequence, bt.severity, f.type_code, f.id;
$$;

comment on function app.commissioning_blockers() is
  'The commissioning blocker register, grouped by what has to be collected to close each item. Computed, so it cannot drift from the database it describes.';

alter table public.commissioning_intake_categories enable row level security;
alter table public.commissioning_intake_categories force row level security;
revoke all on public.commissioning_intake_categories from anon, authenticated;
grant select on public.commissioning_intake_categories to authenticated;

create policy commissioning_intake_categories_select
  on public.commissioning_intake_categories
  for select to authenticated using ((select app.is_active_user()));

revoke all on function app.commissioning_blockers() from public, anon;
grant execute on function app.commissioning_blockers() to authenticated;
