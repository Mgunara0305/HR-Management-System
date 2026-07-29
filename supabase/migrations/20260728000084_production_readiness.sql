-- =============================================================================
-- Phase 9 / Migration 84: a machine-checkable go-live gate
-- =============================================================================
--
-- The software is finished; the configuration is not. Three statutory rule
-- sets and five travel rates are still development placeholders, and every one
-- of them decides what a real person is paid or reimbursed.
--
-- A note in a document is the wrong place for that. Documents are read once,
-- at the wrong time, by somebody who is not the person deploying. So the list
-- of things that must be true before anyone is paid by this system lives in
-- the database, is computed rather than maintained, and is checked by the
-- go-live runbook and by pgTAP.
--
-- The rule is simple: `app.production_readiness()` must return no rows with
-- severity 'blocker' before the system goes live. It is deliberately not a
-- test that fails today — the placeholders are correct for development — it is
-- a gate that a deployment consults.

create or replace function app.production_readiness()
returns table (
  severity  text,
  area      text,
  finding   text,
  detail    text
)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  -- Statutory rates. Nobody can be paid against a placeholder tax table.
  select 'blocker', 'payroll',
         'Statutory rule set "' || s.code || '" carries a placeholder source',
         'Effective ' || s.effective_from || '. Replace with authorised figures ' ||
         'and record the instrument they come from in source_reference.'
  from public.statutory_rule_sets s
  where s.source_reference is null
     or s.source_reference ilike '%placeholder%'

  union all
  -- Travel rates. Nobody can be reimbursed against a placeholder either.
  select 'blocker', 'expenses',
         'Per diem rate for ' || coalesce(p.destination_type, 'unspecified') ||
         ' carries a placeholder source',
         'Effective ' || p.effective_from || '. Needs an authorised figure, a ' ||
         'source reference and an approver.'
  from public.per_diem_rates p
  where p.source_reference is null
     or p.source_reference ilike '%placeholder%'

  union all
  select 'blocker', 'expenses',
         'Mileage rate carries a placeholder source',
         'Effective ' || m.effective_from || '. Needs an authorised figure, a ' ||
         'source reference and an approver.'
  from public.mileage_rates m
  where m.source_reference is null
     or m.source_reference ilike '%placeholder%'

  union all
  -- Development identities must not survive into production.
  select 'blocker', 'access',
         'Seeded development account still present: ' || u.email,
         'These accounts share a known password. Remove them, or the system ' ||
         'ships with eight publicly documented ways in.'
  from auth.users u
  where u.email like '%@zimgroup.example'

  union all
  -- A company with no payroll group cannot run payroll at all.
  select 'warning', 'payroll',
         'Company "' || c.name || '" has no payroll group',
         'Payroll cannot be run for this company until one exists.'
  from public.companies c
  where not c.is_archived
    and not exists (select 1 from public.payroll_groups g where g.company_id = c.id)

  union all
  -- A rule set that is inactive or out of date will not be applied. Note that
  -- an *unassigned* rule set is not a problem: the engine treats "no
  -- assignment" as "applies to everyone in scope", which is the normal case
  -- for a statutory rate. Only inactivity or an expired window stops it.
  select 'warning', 'payroll',
         'Statutory rule set "' || s.code || '" will not be applied today',
         case when not s.is_active then 'It is marked inactive.'
              else 'Its effective window (' || s.effective_from || ' to ' ||
                   coalesce(s.effective_to::text, 'open') || ') does not cover today.' end
  from public.statutory_rule_sets s
  where not s.is_active
     or s.effective_from > current_date
     or (s.effective_to is not null and s.effective_to < current_date)

  union all
  -- Storage must not be public: documents are private by construction.
  select 'blocker', 'documents',
         'Storage bucket "' || b.id || '" is public',
         'Employee documents must never be reachable without a signed URL.'
  from storage.buckets b
  where b.public

  order by 1, 2, 3;
$$;

comment on function app.production_readiness() is
  'The go-live gate. Must return no rows with severity "blocker" before the system is used to pay anybody. Computed from the database rather than maintained by hand, so it cannot fall out of date.';

revoke all on function app.production_readiness() from public, anon, authenticated;
grant execute on function app.production_readiness() to authenticated;
