-- =============================================================================
-- Phase 9 / Migration 89: travel rates are company policy, not statutory law
-- =============================================================================
--
-- Per diem and mileage rates were sitting alongside statutory rates in the
-- go-live gate, which blurred two different things.
--
-- A statutory rate is set by an instrument outside the company. Getting it
-- wrong is a compliance failure, and the only correct source is the
-- instrument. A travel rate is set by the company itself. Getting it wrong is
-- a fairness and cost problem, and the correct source is a board minute or an
-- HR policy — a different document, approved by different people, changing on
-- a different cycle.
--
-- They therefore get their own commissioning: their own status, their own
-- approver, and a reference to the policy document rather than to a statutory
-- instrument. What they share with statutory rates is that neither may be used
-- to pay anybody while it is still a placeholder.

do $$
declare t text;
begin
  foreach t in array array['per_diem_rates','mileage_rates'] loop
    execute format($f$
      alter table public.%I
        add column if not exists status text not null default 'draft'
          check (status in ('draft','verified','approved','superseded')),
        add column if not exists is_placeholder boolean not null default true,
        add column if not exists policy_document text,
        add column if not exists policy_reference text,
        add column if not exists policy_approved_on date,
        add column if not exists entered_by uuid references auth.users (id),
        add column if not exists verified_by uuid references auth.users (id),
        add column if not exists verified_at timestamptz,
        add column if not exists environment_scope text not null default 'development'
          check (environment_scope in ('development','staging','production')),
        add column if not exists version integer not null default 1
    $f$, t);
  end loop;
end $$;

comment on column public.per_diem_rates.policy_document is
  'The company policy or board minute that authorises this amount. A travel rate is company policy, not statutory law, so its source is an internal document and not an instrument.';
comment on column public.mileage_rates.policy_document is
  'The company policy or board minute that authorises this rate.';

-- ---------------------------------------------------------------------------
-- Commissioning control, same shape as the statutory one
-- ---------------------------------------------------------------------------
create or replace function app.enforce_travel_commissioning()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if not (
      (old.status = 'draft'    and new.status in ('verified','superseded'))
      or (old.status = 'verified' and new.status in ('approved','draft','superseded'))
      or (old.status = 'approved' and new.status = 'superseded')
    ) then
      raise exception 'Invalid travel commissioning transition % -> %',
        old.status, new.status using errcode = 'P0001';
    end if;
  end if;

  if new.status in ('verified','approved') then
    if new.is_placeholder then
      raise exception 'A placeholder travel rate cannot be %', new.status
        using errcode = 'P0001';
    end if;
    if new.policy_document is null or new.policy_approved_on is null then
      raise exception
        'A travel rate cannot be % without the policy document that authorises it and the date it was approved',
        new.status using errcode = 'P0001';
    end if;
    if new.source_reference is null
       or new.source_reference ~* 'placeholder|tbc|todo|as advised' then
      raise exception 'A travel rate cannot be % without a real source reference',
        new.status using errcode = 'P0001';
    end if;
  end if;

  if new.status = 'verified' then
    if new.verified_by is null or new.verified_by = new.entered_by then
      raise exception
        'A travel rate must be verified by somebody other than the person who entered it'
        using errcode = 'P0001';
    end if;
    new.verified_at := coalesce(new.verified_at, now());
  end if;

  if new.status = 'approved' then
    if new.approved_by is null then
      raise exception 'A travel rate cannot be approved without an approver'
        using errcode = 'P0001';
    end if;
    if new.verified_by is null then
      raise exception 'A travel rate must be verified before it is approved'
        using errcode = 'P0001';
    end if;
    if new.approved_by in (new.entered_by, new.verified_by) then
      raise exception
        'Approval of a travel rate must come from somebody other than the person who entered or verified it'
        using errcode = 'P0001';
    end if;
    new.approved_at := coalesce(new.approved_at, now());
  end if;

  return new;
end;
$$;

create trigger trg_per_diem_rates_commissioning
  before insert or update on public.per_diem_rates
  for each row execute function app.enforce_travel_commissioning();

create trigger trg_mileage_rates_commissioning
  before insert or update on public.mileage_rates
  for each row execute function app.enforce_travel_commissioning();

-- ---------------------------------------------------------------------------
-- Expense claims may not be paid on uncommissioned rates
-- ---------------------------------------------------------------------------
create or replace function app.uncommissioned_travel_rates(p_company uuid)
returns table (kind text, detail text, reason text)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select 'per_diem', p.destination_type,
         case when p.is_placeholder then 'still marked as a placeholder'
              when p.status = 'draft' then 'still in draft'
              when p.status = 'verified' then 'verified but not approved'
              else 'not approved' end
  from public.per_diem_rates p
  where p.company_id = p_company
    and (p.effective_to is null or p.effective_to >= current_date)
    and (p.is_placeholder or p.status <> 'approved')
  union all
  select 'mileage', m.vehicle_type,
         case when m.is_placeholder then 'still marked as a placeholder'
              when m.status = 'draft' then 'still in draft'
              when m.status = 'verified' then 'verified but not approved'
              else 'not approved' end
  from public.mileage_rates m
  where m.company_id = p_company
    and (m.effective_to is null or m.effective_to >= current_date)
    and (m.is_placeholder or m.status <> 'approved')
  order by 1, 2;
$$;

comment on function app.uncommissioned_travel_rates(uuid) is
  'Travel rates a company cannot yet reimburse against. Kept separate from the statutory list because the two are fixed by different people using different documents.';

create or replace function app.guard_expense_payment()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare v_list text; v_count integer;
begin
  if new.status = 'paid' and coalesce(old.status, '') <> 'paid' then
    select count(*), string_agg(kind || ' ' || detail || ' (' || reason || ')', ', ')
      into v_count, v_list
    from app.uncommissioned_travel_rates(new.company_id);

    if v_count > 0 then
      raise exception
        E'Expense payment is blocked: % travel rate(s) are not commissioned — %.\n'
        'These amounts were computed from development placeholders and must not '
        'be reimbursed. Commission the rates, then reprice the claim.',
        v_count, v_list using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_expense_claims_commissioning
  before update on public.expense_claims
  for each row execute function app.guard_expense_payment();

-- ---------------------------------------------------------------------------
-- The go-live gate now distinguishes the two
-- ---------------------------------------------------------------------------
create or replace function app.production_readiness()
returns table (severity text, area text, finding text, detail text)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  -- Statutory rates, set outside the company by an instrument.
  select 'blocker', 'payroll',
         'Statutory rule "' || s.code || '" (' || s.rule_type || ') is ' ||
         case when s.is_placeholder then 'a placeholder' else s.status end,
         'Commission it against the instrument that sets it. It must be entered, ' ||
         'verified by a second person and approved by a third before any payroll ' ||
         'using it can be approved, locked, paid or reported.'
  from public.statutory_rule_sets s
  where s.is_active and (s.is_placeholder or s.status <> 'approved')

  union all
  select 'blocker', 'payroll',
         'Statutory rule "' || s.code || '" was edited after approval',
         'Its checksum no longer matches its figures. Re-verify and re-approve it.'
  from public.statutory_rule_sets s
  where s.status = 'approved' and app.statutory_rule_tampered(s.id)

  union all
  -- A statutory rule type with no rule set at all is not necessarily wrong —
  -- not every employer pays every levy — but it must be a decision.
  select 'warning', 'payroll',
         'No rule set exists for statutory type "' || t.code || '"',
         'If this levy applies to the group, commission it. If it does not, ' ||
         'deactivate the type so its absence is a recorded decision.'
  from public.statutory_rule_types t
  where t.is_active
    and not exists (select 1 from public.statutory_rule_sets r where r.rule_type = t.code)

  union all
  -- Travel rates, set inside the company by policy.
  select 'blocker', 'expenses',
         'Travel rate ' || u.kind || ' "' || u.detail || '" is ' || u.reason,
         'Commission it against the company policy or board minute that ' ||
         'authorises it. Travel rates are company policy, not statutory law.'
  from public.companies c
  cross join lateral app.uncommissioned_travel_rates(c.id) u
  where not c.is_archived

  union all
  select 'blocker', 'access',
         'Seeded development account still present: ' || u.email,
         'These accounts share a known password. Remove them with ' ||
         'scripts/remove-dev-accounts.mjs before the system holds real data.'
  from auth.users u
  where u.email like '%@zimgroup.example'

  union all
  select 'blocker', 'documents',
         'Storage bucket "' || b.id || '" is public',
         'Employee documents must never be reachable without a signed URL.'
  from storage.buckets b
  where b.public

  union all
  select 'warning', 'payroll',
         'Company "' || c.name || '" has no payroll group',
         'Payroll cannot be run for this company until one exists.'
  from public.companies c
  where not c.is_archived
    and not exists (select 1 from public.payroll_groups g where g.company_id = c.id)

  order by 1, 2, 3;
$$;

revoke all on function app.uncommissioned_travel_rates(uuid) from public, anon;
grant execute on function app.uncommissioned_travel_rates(uuid) to authenticated;
