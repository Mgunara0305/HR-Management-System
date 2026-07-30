-- =============================================================================
-- Phase 9 / Migration 92: source documents, the emergency override, and the
-- parallel payroll comparison
-- =============================================================================
--
-- Three additions, each closing a gap between "we intend to do this properly"
-- and "the database will not let us do otherwise".
--
-- **A source reference is a string; a source document is a file.** Until now a
-- rule could be approved carrying `source_reference = 'Finance Act 2026'` and
-- nothing to check it against. Commissioning now requires the instrument itself
-- to be attached, so a reviewer in two years can read what the figure was taken
-- from rather than what somebody typed about it.
--
-- **Separation of duties needs an escape hatch that is worse than the rule.**
-- Three people are not always available, and a system with no override gets one
-- anyway — informally, by sharing a login. So the override exists, is recorded
-- against a named authoriser with a reason, expires, and is reported by the
-- readiness gate for as long as it is in force.
--
-- **A parallel run is the only test that is not marking its own homework.**
-- Every worked example in this repository compares the engine against
-- arithmetic I wrote. A parallel run compares it against figures the payroll
-- officer or accountant prepared independently, which is the only evidence that
-- the model itself is right rather than internally consistent.

-- ---------------------------------------------------------------------------
-- The instrument itself, attached
-- ---------------------------------------------------------------------------
alter table public.statutory_rule_sets
  add column if not exists source_document_id uuid references public.documents (id);
alter table public.per_diem_rates
  add column if not exists policy_document_id uuid references public.documents (id);
alter table public.mileage_rates
  add column if not exists policy_document_id uuid references public.documents (id);

comment on column public.statutory_rule_sets.source_document_id is
  'The stored copy of the instrument the figures were taken from. A source_reference says what somebody typed; this is the thing a reviewer can actually read.';

create index if not exists idx_statutory_rule_sets_source_document
  on public.statutory_rule_sets (source_document_id);

-- ---------------------------------------------------------------------------
-- Emergency override of separation of duties
-- ---------------------------------------------------------------------------
create table public.commissioning_overrides (
  id            uuid primary key default gen_random_uuid(),
  rule_set_id   uuid references public.statutory_rule_sets (id) on delete cascade,
  scope         text not null default 'statutory'
                check (scope in ('statutory','travel')),
  travel_kind   text check (travel_kind in ('per_diem','mileage')),
  travel_ref    uuid,
  -- What is being waived. Deliberately narrow: this cannot waive the need for
  -- a source document, only the requirement for three distinct people.
  waives        text not null default 'separation_of_duties'
                check (waives in ('separation_of_duties')),
  reason        text not null,
  authorised_by uuid not null references auth.users (id),
  authorised_at timestamptz not null default now(),
  expires_on    date not null,
  revoked_at    timestamptz,
  revoked_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  constraint commissioning_overrides_reason_length
    check (length(btrim(reason)) >= 20),
  constraint commissioning_overrides_expiry
    check (expires_on > authorised_at::date)
);

create index idx_commissioning_overrides_rule
  on public.commissioning_overrides (rule_set_id);

comment on table public.commissioning_overrides is
  'Recorded waiver of the three-person rule. It exists because a system with no override acquires one informally by shared login. It waives only the separation of duties, never the need for a source document, it expires, and it is reported by the readiness gate while in force.';

create or replace function app.override_in_force(p_rule uuid)
returns boolean
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select exists (
    select 1 from public.commissioning_overrides o
    where o.rule_set_id = p_rule
      and o.revoked_at is null
      and o.expires_on >= current_date);
$$;

-- Rewire the commissioning trigger: a source document is now required, and the
-- three-person rule may be waived only by a recorded override.
create or replace function app.enforce_statutory_commissioning()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_required_source boolean;
  v_override boolean := false;
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if not (
      (old.status = 'draft'    and new.status in ('verified','superseded'))
      or (old.status = 'verified' and new.status in ('approved','draft','superseded'))
      or (old.status = 'approved' and new.status = 'superseded')
    ) then
      raise exception 'Invalid commissioning transition % -> % for %',
        old.status, new.status, new.code using errcode = 'P0001';
    end if;
  end if;

  if new.status in ('verified','approved') then
    v_override := app.override_in_force(new.id);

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

    -- The attached instrument is not waivable, by an override or anything else.
    if new.source_document_id is null then
      raise exception
        'Rule % cannot be % without the source instrument attached. A reference '
        'to a document is not the document.',
        new.code, new.status using errcode = 'P0001';
    end if;

    if new.is_placeholder then
      raise exception 'Rule % is still marked as a placeholder and cannot be %',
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
    if new.verified_by = new.entered_by and not v_override then
      raise exception
        'Rule %: the person who entered a statutory figure cannot also verify it. '
        'An emergency override must be recorded first.',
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
    if new.approved_by in (new.entered_by, new.verified_by) and not v_override then
      raise exception
        'Rule %: approval must come from somebody other than the person who '
        'entered or verified it. An emergency override must be recorded first.',
        new.code using errcode = 'P0001';
    end if;
    new.approved_at := coalesce(new.approved_at, now());
  end if;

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

-- ---------------------------------------------------------------------------
-- Parallel payroll comparison
-- ---------------------------------------------------------------------------
create table public.parallel_payroll_comparisons (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  run_id        uuid references public.payroll_runs (id),
  name          text not null,
  period_label  text not null,
  -- Who produced the independent figures, and from what. The point of a
  -- parallel run is that this is not the system.
  prepared_by   text not null,
  prepared_role text not null,
  prepared_on   date not null,
  source_description text not null,
  status        text not null default 'draft'
                check (status in ('draft','in_review','signed_off','abandoned')),
  signed_off_by uuid references auth.users (id),
  signed_off_at timestamptz,
  notes         text,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, period_label, name)
);

create trigger trg_parallel_payroll_comparisons_updated
  before update on public.parallel_payroll_comparisons
  for each row execute function app.set_updated_at();

create table public.parallel_payroll_lines (
  id            uuid primary key default gen_random_uuid(),
  comparison_id uuid not null references public.parallel_payroll_comparisons (id) on delete cascade,
  employee_id   uuid not null references public.employees (id),
  measure       text not null check (measure in (
                  'basic_salary','taxable_earnings','non_taxable_earnings',
                  'paye','aids_levy','nssa_employee','nssa_employer',
                  'nec_employee','nec_employer','zimdef',
                  'other_deductions','gross_pay','net_pay','employer_cost',
                  'ytd_gross','ytd_tax','ytd_net')),
  expected_value numeric(16,2) not null,
  actual_value   numeric(16,2),
  -- Stored rather than generated so a recalculation of the run does not
  -- silently rewrite the variance somebody already explained and signed.
  difference     numeric(16,2),
  within_threshold boolean,
  reason        text,
  resolution    text,
  reviewed_by   uuid references auth.users (id),
  reviewed_at   timestamptz,
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (comparison_id, employee_id, measure)
);

create index idx_parallel_payroll_lines_comparison
  on public.parallel_payroll_lines (comparison_id);
create index idx_parallel_payroll_lines_employee
  on public.parallel_payroll_lines (employee_id);

create trigger trg_parallel_payroll_lines_updated
  before update on public.parallel_payroll_lines
  for each row execute function app.set_updated_at();

comment on table public.parallel_payroll_lines is
  'One measure for one employee: what the independent preparer expected, what the system produced, and — where they differ — why, what was done, who reviewed it and who approved it.';

-- ---------------------------------------------------------------------------
-- Variance thresholds
-- ---------------------------------------------------------------------------
create table public.variance_thresholds (
  measure       text primary key,
  absolute_tolerance numeric(10,2) not null default 0,
  percentage_tolerance numeric(6,3) not null default 0,
  rationale     text not null,
  created_at    timestamptz not null default now()
);

comment on table public.variance_thresholds is
  'What counts as an acceptable difference. Statutory figures are zero-tolerance: a cent of unexplained PAYE is a cent remitted wrongly. A tolerance here only decides whether a difference is flagged automatically — it never excuses one from being explained before sign-off.';

insert into public.variance_thresholds (measure, absolute_tolerance, percentage_tolerance, rationale) values
  ('paye', 0, 0, 'Statutory. A difference is remitted wrongly to the revenue authority.'),
  ('aids_levy', 0, 0, 'Statutory.'),
  ('nssa_employee', 0, 0, 'Statutory.'),
  ('nssa_employer', 0, 0, 'Statutory.'),
  ('nec_employee', 0, 0, 'Contractual under a council agreement.'),
  ('nec_employer', 0, 0, 'Contractual under a council agreement.'),
  ('zimdef', 0, 0, 'Statutory.'),
  ('net_pay', 0, 0, 'What lands in somebody''s account.'),
  ('gross_pay', 0, 0, 'Drives every downstream figure.'),
  ('basic_salary', 0, 0, 'Contractual.'),
  ('taxable_earnings', 0.01, 0, 'One cent of rounding may differ between two implementations; anything more is a modelling difference.'),
  ('non_taxable_earnings', 0.01, 0, 'As above.'),
  ('other_deductions', 0.01, 0, 'As above.'),
  ('employer_cost', 0.01, 0, 'Derived; a cent may come from rounding order.'),
  ('ytd_gross', 0, 0, 'Feeds statutory returns.'),
  ('ytd_tax', 0, 0, 'Feeds statutory returns.'),
  ('ytd_net', 0, 0, 'Feeds statutory returns.')
on conflict (measure) do nothing;

-- ---------------------------------------------------------------------------
-- Sign-off requires every variance to be explained
-- ---------------------------------------------------------------------------
create or replace function app.parallel_run_open_variances(p_comparison uuid)
returns table (
  employee_number text,
  measure       text,
  expected      numeric,
  actual        numeric,
  difference    numeric,
  missing       text
)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select e.employee_number, l.measure, l.expected_value, l.actual_value,
         l.difference,
         nullif(concat_ws(', ',
           case when l.actual_value is null then 'not yet compared' end,
           case when l.reason is null or btrim(l.reason) = '' then 'no reason' end,
           case when l.resolution is null or btrim(l.resolution) = '' then 'no resolution' end,
           case when l.reviewed_by is null then 'not reviewed' end,
           case when l.approved_by is null then 'not approved' end
         ), '')
  from public.parallel_payroll_lines l
  join public.employees e on e.id = l.employee_id
  where l.comparison_id = p_comparison
    and (
      l.actual_value is null
      or (coalesce(l.difference, 0) <> 0 and (
            l.reason is null or btrim(l.reason) = ''
            or l.resolution is null or btrim(l.resolution) = ''
            or l.reviewed_by is null
            or l.approved_by is null))
    )
  order by e.employee_number, l.measure;
$$;

comment on function app.parallel_run_open_variances(uuid) is
  'Lines that stop a parallel run being signed off: not yet compared, or differing without a reason, a resolution, a reviewer and an approver. Zero unexplained variance is the bar, and a small difference is not the same as an explained one.';

create or replace function app.guard_parallel_signoff()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare v_open integer;
begin
  if new.status = 'signed_off' and coalesce(old.status,'') <> 'signed_off' then
    select count(*) into v_open from app.parallel_run_open_variances(new.id);
    if v_open > 0 then
      raise exception
        'Parallel run "%" cannot be signed off: % line(s) are uncompared or have '
        'an unexplained variance. Every difference needs a reason, a resolution, '
        'a reviewer and an approver.',
        new.name, v_open using errcode = 'P0001';
    end if;
    if new.signed_off_by is null then
      raise exception 'Sign-off requires a named signatory' using errcode = 'P0001';
    end if;
    new.signed_off_at := coalesce(new.signed_off_at, now());
  end if;
  return new;
end;
$$;

create trigger trg_parallel_payroll_signoff
  before update on public.parallel_payroll_comparisons
  for each row execute function app.guard_parallel_signoff();

-- ---------------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'commissioning_overrides','parallel_payroll_comparisons',
    'parallel_payroll_lines','variance_thresholds'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

create policy variance_thresholds_select on public.variance_thresholds
  for select to authenticated using ((select app.is_active_user()));
create policy variance_thresholds_write on public.variance_thresholds
  for all to authenticated
  using ((select app.has_permission('payroll.configure')))
  with check ((select app.has_permission('payroll.configure')));

create policy commissioning_overrides_select on public.commissioning_overrides
  for select to authenticated
  using ((select app.has_permission('payroll.read'))
         or (select app.has_permission('audit.read')));
create policy commissioning_overrides_write on public.commissioning_overrides
  for all to authenticated
  using ((select app.has_permission('payroll.configure')))
  with check ((select app.has_permission('payroll.configure')));

create policy parallel_payroll_comparisons_select on public.parallel_payroll_comparisons
  for select to authenticated
  using ((select app.has_permission_in_company('payroll.read', company_id)));
create policy parallel_payroll_comparisons_write on public.parallel_payroll_comparisons
  for all to authenticated
  using ((select app.has_permission_in_company('payroll.process', company_id)))
  with check ((select app.has_permission_in_company('payroll.process', company_id)));

create policy parallel_payroll_lines_select on public.parallel_payroll_lines
  for select to authenticated
  using (exists (select 1 from public.parallel_payroll_comparisons c
                 where c.id = comparison_id
                   and (select app.has_permission_in_company('payroll.read', c.company_id))));
create policy parallel_payroll_lines_write on public.parallel_payroll_lines
  for all to authenticated
  using (exists (select 1 from public.parallel_payroll_comparisons c
                 where c.id = comparison_id
                   and (select app.has_permission_in_company('payroll.process', c.company_id))))
  with check (exists (select 1 from public.parallel_payroll_comparisons c
                 where c.id = comparison_id
                   and (select app.has_permission_in_company('payroll.process', c.company_id))));

revoke all on function app.override_in_force(uuid) from public, anon;
revoke all on function app.parallel_run_open_variances(uuid) from public, anon;
grant execute on function app.override_in_force(uuid) to authenticated;
grant execute on function app.parallel_run_open_variances(uuid) to authenticated;
