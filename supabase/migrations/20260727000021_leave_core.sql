-- =============================================================================
-- Phase 3 / Migration 21: leave types, effective-dated policies, leave years,
-- the immutable leave ledger, projections, and the calculation engine
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Leave types (company_id null = group catalogue entry)
-- ---------------------------------------------------------------------------
create table public.leave_types (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid references public.companies (id),
  code            text not null,
  name            text not null,
  description     text,
  is_paid         boolean not null default true,
  balance_source  text not null default 'ledger'
                  check (balance_source in ('ledger','toil')),
  gender_restriction text check (gender_restriction in ('male','female')),
  sort_order      integer not null default 100,
  is_archived     boolean not null default false,
  created_by      uuid references auth.users (id),
  updated_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create unique index uq_leave_types_scope_code
  on public.leave_types (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_leave_types_updated
  before update on public.leave_types
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Policies (identity) + effective-dated rule versions
-- ---------------------------------------------------------------------------
create table public.leave_policies (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),  -- null = group default
  leave_type_id uuid not null references public.leave_types (id),
  name          text not null,
  is_archived   boolean not null default false,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_leave_policies_type on public.leave_policies (leave_type_id);

create trigger trg_leave_policies_updated
  before update on public.leave_policies
  for each row execute function app.set_updated_at();

create table public.leave_policy_rules (
  id                       uuid primary key default gen_random_uuid(),
  policy_id                uuid not null references public.leave_policies (id) on delete cascade,
  effective_from           date not null,
  effective_to             date,
  -- Entitlement and accrual
  accrual_frequency        text not null default 'monthly'
                           check (accrual_frequency in ('monthly','annual','none')),
  accrual_amount           numeric(6,2) not null default 2.5, -- per accrual event
  annual_entitlement_days  numeric(6,2),          -- for 'annual' frequency
  accrual_posting          text not null default 'month_end'
                           check (accrual_posting in ('month_end','month_start')),
  partial_month_treatment  text not null default 'none'
                           check (partial_month_treatment in ('none','half','full','pro_rata_days')),
  max_balance_days         numeric(6,2),
  -- Requests
  unit                     text not null default 'days' check (unit in ('days','hours')),
  min_request_days         numeric(5,2) not null default 0.5,
  max_request_days         numeric(6,2),
  allow_half_day           boolean not null default true,
  allow_hourly             boolean not null default false,
  notice_days              integer not null default 0,
  allow_backdate_days      integer not null default 0,
  max_future_days          integer not null default 365,
  -- Balance behaviour
  reserve_on_pending       boolean not null default true,
  allow_negative           boolean not null default false,
  max_negative_days        numeric(5,2) not null default 0,
  -- Carry-forward / encashment
  carry_forward_max_days   numeric(6,2) not null default 0,
  carry_forward_expiry_months integer,
  allow_encashment         boolean not null default false,
  -- Documents / verification
  document_required        boolean not null default false,
  document_required_over_days numeric(5,2),
  hr_verification_required boolean not null default false,
  -- Day counting
  count_weekends           boolean not null default false,
  count_public_holidays    boolean not null default false,
  count_rest_days          boolean not null default false,
  count_shutdown_days      boolean not null default false,
  -- Accrual eligibility toggles
  accrue_during_probation  boolean not null default true,
  accrue_during_unpaid_leave boolean not null default false,
  accrue_during_suspension boolean not null default false,
  accrue_during_maternity  boolean not null default true,
  min_service_months       integer not null default 0,
  -- Extension point for uncommon settings
  config                   jsonb not null default '{}'::jsonb,
  created_by               uuid references auth.users (id),
  created_at               timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_policy_rules_policy
  on public.leave_policy_rules (policy_id, effective_from desc);

-- ---------------------------------------------------------------------------
-- Policy assignments: most-specific scope wins
-- ---------------------------------------------------------------------------
create table public.leave_policy_assignments (
  id             uuid primary key default gen_random_uuid(),
  policy_id      uuid not null references public.leave_policies (id) on delete cascade,
  scope_type     text not null check (scope_type in
                   ('group','company','branch','employment_category','employment_type',
                    'job_grade','leave_group','employee')),
  company_id     uuid references public.companies (id),
  scope_ref      text,                     -- uuid or code depending on scope_type
  effective_from date not null default current_date,
  effective_to   date,
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from),
  check (scope_type = 'group' or company_id is not null or scope_type = 'employee')
);

create index idx_policy_assignments_policy on public.leave_policy_assignments (policy_id);
create index idx_policy_assignments_scope
  on public.leave_policy_assignments (scope_type, scope_ref);

-- ---------------------------------------------------------------------------
-- Leave years (per company; start month configurable via system_settings)
-- ---------------------------------------------------------------------------
create table public.leave_years (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  label      text not null,
  start_date date not null,
  end_date   date not null,
  status     text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now(),
  unique (company_id, label),
  check (end_date > start_date)
);

-- ---------------------------------------------------------------------------
-- The immutable leave ledger
-- ---------------------------------------------------------------------------
create table public.leave_ledger (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  employee_id     uuid not null references public.employees (id),
  leave_type_id   uuid not null references public.leave_types (id),
  policy_rule_id  uuid references public.leave_policy_rules (id),
  leave_year_id   uuid not null references public.leave_years (id),
  txn_type        text not null check (txn_type in
                    ('opening_balance','accrual','annual_entitlement','carry_forward',
                     'carry_forward_expiry','pending_reservation','reservation_release',
                     'approved_deduction','cancellation_reversal','manual_credit',
                     'manual_debit','encashment','adjustment_reversal',
                     'termination_adjustment','import_adjustment','toil_credit','expiry')),
  amount          numeric(7,2) not null,   -- signed: credits positive, debits negative
  effective_date  date not null,
  source_type     text,
  source_id       uuid,
  idempotency_key text not null,
  reason          text,
  reversal_of     uuid references public.leave_ledger (id),
  created_by      uuid references auth.users (id),
  approved_by     uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  unique (idempotency_key)
);

create index idx_leave_ledger_employee
  on public.leave_ledger (employee_id, leave_type_id, leave_year_id);
create index idx_leave_ledger_company on public.leave_ledger (company_id, created_at desc);
create index idx_leave_ledger_source on public.leave_ledger (source_type, source_id);

create trigger trg_leave_ledger_append_only
  before update or delete on public.leave_ledger
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Balance projections (rebuildable cache; the ledger is authoritative)
-- ---------------------------------------------------------------------------
create table public.leave_balance_projections (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  employee_id    uuid not null references public.employees (id) on delete cascade,
  leave_type_id  uuid not null references public.leave_types (id),
  leave_year_id  uuid not null references public.leave_years (id),
  opening        numeric(8,2) not null default 0,
  carried_forward numeric(8,2) not null default 0,
  accrued        numeric(8,2) not null default 0,
  adjustments    numeric(8,2) not null default 0,
  pending        numeric(8,2) not null default 0,  -- reserved, positive number
  taken          numeric(8,2) not null default 0,  -- deductions, positive number
  encashed       numeric(8,2) not null default 0,
  expired        numeric(8,2) not null default 0,
  available      numeric(8,2) not null default 0,
  last_txn_at    timestamptz,
  rebuilt_at     timestamptz not null default now(),
  unique (employee_id, leave_type_id, leave_year_id)
);

create index idx_projections_company on public.leave_balance_projections (company_id);

-- ---------------------------------------------------------------------------
-- Leave year resolution (creates the year row on demand)
-- ---------------------------------------------------------------------------
create or replace function app.get_leave_year(p_company uuid, p_date date)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start_month int;
  v_start date;
  v_end date;
  v_label text;
  v_id uuid;
begin
  v_start_month := coalesce(
    (app.get_setting('leave', 'leave_year_start_month', p_company, p_date))::text::int, 1);
  if extract(month from p_date)::int >= v_start_month then
    v_start := make_date(extract(year from p_date)::int, v_start_month, 1);
  else
    v_start := make_date(extract(year from p_date)::int - 1, v_start_month, 1);
  end if;
  v_end := (v_start + interval '1 year' - interval '1 day')::date;
  v_label := case when v_start_month = 1
    then extract(year from v_start)::text
    else extract(year from v_start)::text || '/' || extract(year from v_end)::text end;

  select id into v_id from public.leave_years
   where company_id = p_company and label = v_label;
  if v_id is null then
    insert into public.leave_years (company_id, label, start_date, end_date)
    values (p_company, v_label, v_start, v_end)
    on conflict (company_id, label) do nothing;
    select id into v_id from public.leave_years
     where company_id = p_company and label = v_label;
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Policy-rule resolution: most specific assignment wins
-- ---------------------------------------------------------------------------
create or replace function app.resolve_leave_policy_rule(
  p_employee uuid, p_leave_type uuid, p_on_date date default current_date
)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with emp as (
    select e.id, e.company_id, e.employee_category, e.employment_type,
           e.leave_group_code, a.job_grade_id, a.branch_id
    from public.employees e
    left join public.employee_assignments a
      on a.employee_id = e.id and a.effective_to is null and a.assignment_type = 'primary'
    where e.id = p_employee
  ),
  ranked as (
    select r.id as rule_id,
           case pa.scope_type
             when 'employee' then 1
             when 'job_grade' then 2
             when 'leave_group' then 3
             when 'employment_type' then 4
             when 'employment_category' then 5
             when 'branch' then 6
             when 'company' then 7
             else 8
           end as specificity,
           r.effective_from
    from public.leave_policy_assignments pa
    join public.leave_policies p on p.id = pa.policy_id and not p.is_archived
    join public.leave_policy_rules r on r.policy_id = p.id
    join emp on true
    where p.leave_type_id = p_leave_type
      and pa.effective_from <= p_on_date
      and (pa.effective_to is null or pa.effective_to >= p_on_date)
      and r.effective_from <= p_on_date
      and (r.effective_to is null or r.effective_to >= p_on_date)
      and (p.company_id is null or p.company_id = emp.company_id)
      and case pa.scope_type
        when 'group' then true
        when 'company' then pa.company_id = emp.company_id
        when 'branch' then pa.company_id = emp.company_id
                       and pa.scope_ref = emp.branch_id::text
        when 'employment_category' then pa.company_id = emp.company_id
                       and pa.scope_ref = emp.employee_category
        when 'employment_type' then pa.company_id = emp.company_id
                       and pa.scope_ref = emp.employment_type
        when 'job_grade' then pa.company_id = emp.company_id
                       and pa.scope_ref = emp.job_grade_id::text
        when 'leave_group' then pa.company_id = emp.company_id
                       and pa.scope_ref = emp.leave_group_code
        when 'employee' then pa.scope_ref = emp.id::text
        else false
      end
  )
  select rule_id from ranked
  order by specificity, effective_from desc
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Ledger posting: THE single write path. Idempotent via idempotency_key.
-- Returns the ledger id (existing id when the key was already posted).
-- ---------------------------------------------------------------------------
create or replace function app.post_leave_txn(
  p_employee uuid,
  p_leave_type uuid,
  p_txn_type text,
  p_amount numeric,
  p_effective_date date,
  p_idempotency_key text,
  p_policy_rule uuid default null,
  p_source_type text default null,
  p_source_id uuid default null,
  p_reason text default null,
  p_approved_by uuid default null,
  p_reversal_of uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_company uuid;
  v_year uuid;
  v_id uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Unknown employee' using errcode = 'P0002';
  end if;
  v_year := app.get_leave_year(v_company, p_effective_date);

  insert into public.leave_ledger (
    company_id, employee_id, leave_type_id, policy_rule_id, leave_year_id,
    txn_type, amount, effective_date, source_type, source_id,
    idempotency_key, reason, reversal_of, created_by, approved_by
  ) values (
    v_company, p_employee, p_leave_type, p_policy_rule, v_year,
    p_txn_type, p_amount, p_effective_date, p_source_type, p_source_id,
    p_idempotency_key, p_reason, p_reversal_of, auth.uid(), p_approved_by
  )
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.leave_ledger
     where idempotency_key = p_idempotency_key;
    return v_id;  -- already posted; projection already reflects it
  end if;

  perform app.apply_txn_to_projection(v_id);
  return v_id;
end;
$$;

-- Incrementally apply one ledger row to the projection cache.
create or replace function app.apply_txn_to_projection(p_ledger_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  l public.leave_ledger%rowtype;
begin
  select * into l from public.leave_ledger where id = p_ledger_id;
  if not found then return; end if;

  insert into public.leave_balance_projections as pr (
    company_id, employee_id, leave_type_id, leave_year_id
  ) values (l.company_id, l.employee_id, l.leave_type_id, l.leave_year_id)
  on conflict (employee_id, leave_type_id, leave_year_id) do nothing;

  update public.leave_balance_projections pr
     set opening        = pr.opening        + case when l.txn_type in ('opening_balance','import_adjustment') then l.amount else 0 end,
         carried_forward = pr.carried_forward + case when l.txn_type = 'carry_forward' then l.amount else 0 end,
         accrued        = pr.accrued        + case when l.txn_type in ('accrual','annual_entitlement','toil_credit') then l.amount else 0 end,
         adjustments    = pr.adjustments    + case when l.txn_type in ('manual_credit','manual_debit','adjustment_reversal','termination_adjustment') then l.amount else 0 end,
         pending        = pr.pending        + case when l.txn_type = 'pending_reservation' then -l.amount
                                                   when l.txn_type = 'reservation_release' then -l.amount
                                                   else 0 end,
         taken          = pr.taken          + case when l.txn_type = 'approved_deduction' then -l.amount
                                                   when l.txn_type = 'cancellation_reversal' then -l.amount
                                                   else 0 end,
         encashed       = pr.encashed       + case when l.txn_type = 'encashment' then -l.amount else 0 end,
         expired        = pr.expired        + case when l.txn_type in ('carry_forward_expiry','expiry') then -l.amount else 0 end,
         available      = pr.available      + case
                            when l.txn_type in ('pending_reservation','reservation_release') then l.amount
                            else l.amount end,
         last_txn_at    = l.created_at
   where pr.employee_id = l.employee_id
     and pr.leave_type_id = l.leave_type_id
     and pr.leave_year_id = l.leave_year_id;
end;
$$;

-- Full rebuild from the ledger (reconciliation and repair path).
create or replace function app.rebuild_leave_projection(
  p_employee uuid, p_leave_type uuid, p_leave_year uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.leave_balance_projections as pr (
    company_id, employee_id, leave_type_id, leave_year_id,
    opening, carried_forward, accrued, adjustments, pending, taken,
    encashed, expired, available, last_txn_at, rebuilt_at
  )
  select
    l.company_id, l.employee_id, l.leave_type_id, l.leave_year_id,
    coalesce(sum(l.amount) filter (where l.txn_type in ('opening_balance','import_adjustment')), 0),
    coalesce(sum(l.amount) filter (where l.txn_type = 'carry_forward'), 0),
    coalesce(sum(l.amount) filter (where l.txn_type in ('accrual','annual_entitlement','toil_credit')), 0),
    coalesce(sum(l.amount) filter (where l.txn_type in ('manual_credit','manual_debit','adjustment_reversal','termination_adjustment')), 0),
    coalesce(-sum(l.amount) filter (where l.txn_type in ('pending_reservation','reservation_release')), 0),
    coalesce(-sum(l.amount) filter (where l.txn_type in ('approved_deduction','cancellation_reversal')), 0),
    coalesce(-sum(l.amount) filter (where l.txn_type = 'encashment'), 0),
    coalesce(-sum(l.amount) filter (where l.txn_type in ('carry_forward_expiry','expiry')), 0),
    coalesce(sum(l.amount), 0),
    max(l.created_at),
    now()
  from public.leave_ledger l
  where l.employee_id = p_employee
    and l.leave_type_id = p_leave_type
    and l.leave_year_id = p_leave_year
  group by l.company_id, l.employee_id, l.leave_type_id, l.leave_year_id
  on conflict (employee_id, leave_type_id, leave_year_id) do update set
    opening = excluded.opening,
    carried_forward = excluded.carried_forward,
    accrued = excluded.accrued,
    adjustments = excluded.adjustments,
    pending = excluded.pending,
    taken = excluded.taken,
    encashed = excluded.encashed,
    expired = excluded.expired,
    available = excluded.available,
    last_txn_at = excluded.last_txn_at,
    rebuilt_at = now();
end;
$$;

-- Reconciliation: report projections that disagree with the ledger.
create or replace function public.reconcile_leave_balances(p_company uuid default null)
returns table (
  employee_id uuid, leave_type_id uuid, leave_year_id uuid,
  projected numeric, ledger_sum numeric, difference numeric
)
language sql
security definer
set search_path = public, pg_temp
as $$
  select pr.employee_id, pr.leave_type_id, pr.leave_year_id,
         pr.available,
         coalesce(l.total, 0),
         pr.available - coalesce(l.total, 0)
  from public.leave_balance_projections pr
  left join (
    select employee_id, leave_type_id, leave_year_id, sum(amount) as total
    from public.leave_ledger
    group by 1, 2, 3
  ) l using (employee_id, leave_type_id, leave_year_id)
  where (p_company is null or pr.company_id = p_company)
    and app.has_permission_in_company('leave.admin', pr.company_id)
    and abs(pr.available - coalesce(l.total, 0)) > 0.001;
$$;

grant execute on function public.reconcile_leave_balances(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Working-day calculation for a single employee and date range
-- ---------------------------------------------------------------------------
create table public.shutdown_periods (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  branch_id  uuid references public.branches (id),
  name       text not null,
  start_date date not null,
  end_date   date not null,
  treat_as   text not null default 'non_working'
             check (treat_as in ('non_working','annual_leave')),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create index idx_shutdowns_company on public.shutdown_periods (company_id, start_date);

create table public.calendar_special_days (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  day        date not null,
  kind       text not null check (kind in ('working','non_working')),
  name       text not null,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (company_id, day)
);

create table public.employee_calendar_assignments (
  id             uuid primary key default gen_random_uuid(),
  employee_id    uuid not null references public.employees (id) on delete cascade,
  calendar_id    uuid not null references public.working_calendars (id),
  effective_from date not null default current_date,
  effective_to   date,
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_emp_calendar_assignments
  on public.employee_calendar_assignments (employee_id, effective_from desc);

-- Per-day chargeability for a leave request window.
create or replace function public.calc_leave_days(
  p_employee uuid,
  p_leave_type uuid,
  p_start date,
  p_end date,
  p_start_half text default 'full',   -- full|pm  (pm = afternoon only on first day)
  p_end_half text default 'full'      -- full|am  (am = morning only on last day)
)
returns table (
  day date,
  portion numeric,
  chargeable boolean,
  exclusion_reason text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_emp public.employees%rowtype;
  v_rule public.leave_policy_rules%rowtype;
  v_calendar uuid;
  v_day date;
  v_weekday int;
  v_working boolean;
  v_reason text;
  v_portion numeric;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  -- Caller must be allowed to see this employee at all.
  if not app.can_view_employee(p_employee) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  select r.* into v_rule
  from public.leave_policy_rules r
  where r.id = app.resolve_leave_policy_rule(p_employee, p_leave_type, p_start);

  -- Effective calendar: employee assignment else employee default else company default
  select coalesce(
    (select eca.calendar_id from public.employee_calendar_assignments eca
      where eca.employee_id = p_employee
        and eca.effective_from <= p_start
        and (eca.effective_to is null or eca.effective_to >= p_start)
      order by eca.effective_from desc limit 1),
    v_emp.working_calendar_id,
    (select wc.id from public.working_calendars wc
      where wc.company_id = v_emp.company_id and wc.is_default and not wc.is_archived
      limit 1)
  ) into v_calendar;

  v_day := p_start;
  while v_day <= p_end loop
    v_weekday := extract(dow from v_day)::int;
    v_reason := null;

    -- Base working-day decision from the calendar (default Mon–Fri).
    if v_calendar is not null then
      select coalesce(cwd.is_working, v_weekday between 1 and 5)
        into v_working
      from (select v_weekday as wd) x
      left join public.calendar_working_days cwd
        on cwd.calendar_id = v_calendar and cwd.weekday = v_weekday;
    else
      v_working := v_weekday between 1 and 5;
    end if;

    -- Special-day overrides
    if exists (select 1 from public.calendar_special_days s
               where s.company_id = v_emp.company_id and s.day = v_day and s.kind = 'working') then
      v_working := true;
    elsif exists (select 1 from public.calendar_special_days s
                  where s.company_id = v_emp.company_id and s.day = v_day and s.kind = 'non_working') then
      v_working := false;
      v_reason := 'special_non_working';
    end if;

    if not v_working and v_reason is null then
      v_reason := 'weekend_or_rest_day';
    end if;

    -- Public holidays
    if v_working and exists (
      select 1 from public.public_holidays ph
      where ph.holiday_date = v_day
        and (ph.company_id = v_emp.company_id
             or (ph.company_id is null and ph.organisation_id is not null))
    ) then
      if not coalesce(v_rule.count_public_holidays, false) then
        v_working := false;
        v_reason := 'public_holiday';
      end if;
    end if;

    -- Shutdown periods
    if v_working and exists (
      select 1 from public.shutdown_periods sp
      where sp.company_id = v_emp.company_id
        and v_day between sp.start_date and sp.end_date
    ) then
      if not coalesce(v_rule.count_shutdown_days, false) then
        v_working := false;
        v_reason := 'shutdown';
      end if;
    end if;

    -- Weekend counting override (policy may charge weekends)
    if not v_working and v_reason = 'weekend_or_rest_day'
       and coalesce(v_rule.count_weekends, false) then
      v_working := true;
      v_reason := null;
    end if;

    v_portion := case
      when v_day = p_start and p_start_half = 'pm' then 0.5
      when v_day = p_end and p_end_half = 'am' then 0.5
      else 1.0 end;

    day := v_day;
    portion := case when v_working then v_portion else 0 end;
    chargeable := v_working;
    exclusion_reason := v_reason;
    return next;

    v_day := v_day + 1;
  end loop;
end;
$$;

grant execute on function public.calc_leave_days(uuid, uuid, date, date, text, text)
  to authenticated;
