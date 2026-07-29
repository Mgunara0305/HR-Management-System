-- =============================================================================
-- Phase 7 / Migration 63: assets, assignment, acknowledgement, return,
-- condition, loss and damage, and recovery (AST-001)
-- =============================================================================
--
-- Two things shape this file.
--
-- An asset assignment is an accountability record: it says a named person
-- holds a specific item. So the acknowledgement is the employee's own act, and
-- an item cannot be held by two people at once — enforced, not assumed.
--
-- Recovering the cost of a lost or damaged item is a deduction from someone's
-- pay. It therefore requires a recorded decision with a reason, and the amount
-- is written once and frozen, because "we'll take it out of your wages" is
-- exactly the kind of figure that should not drift.

create table public.asset_categories (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),   -- null = group catalogue
  code          text not null,
  name          text not null,
  description   text,
  requires_return boolean not null default true,
  useful_life_months integer,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index uq_asset_categories_scope_code
  on public.asset_categories
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_asset_categories_updated
  before update on public.asset_categories
  for each row execute function app.set_updated_at();

create table public.assets (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  category_id   uuid not null references public.asset_categories (id),
  asset_tag     text not null,
  name          text not null,
  description   text,
  serial_number text,
  make          text,
  model         text,
  branch_id     uuid references public.branches (id),
  department_id uuid references public.departments (id),
  purchase_date date,
  purchase_cost numeric(16,2),
  currency_code text,
  supplier      text,
  warranty_expires_on date,
  condition     text not null default 'good'
                check (condition in ('new','good','fair','poor','damaged','beyond_repair')),
  status        text not null default 'available'
                check (status in
                  ('available','assigned','in_repair','lost','stolen',
                   'written_off','disposed','retired')),
  notes         text,
  disposed_on   date,
  disposal_reason text,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, asset_tag)
);

create index idx_assets_company on public.assets (company_id, status);
create index idx_assets_category on public.assets (category_id);
create unique index uq_assets_serial
  on public.assets (company_id, serial_number)
  where serial_number is not null;

create trigger trg_assets_updated
  before update on public.assets
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Assignments
-- ---------------------------------------------------------------------------
create table public.asset_assignments (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  asset_id      uuid not null references public.assets (id) on delete cascade,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  issued_on     date not null default current_date,
  issued_by     uuid references auth.users (id),
  purpose       text,
  condition_on_issue text not null default 'good'
                check (condition_on_issue in
                  ('new','good','fair','poor','damaged')),
  expected_return_date date,
  -- The employee's own confirmation that they have it.
  acknowledged_at timestamptz,
  acknowledgement_note text,
  returned_on   date,
  received_by   uuid references auth.users (id),
  condition_on_return text
                check (condition_on_return in
                  ('new','good','fair','poor','damaged','beyond_repair','not_returned')),
  return_note   text,
  status        text not null default 'issued'
                check (status in ('issued','returned','lost','damaged','written_off')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (returned_on is null or returned_on >= issued_on)
);

create index idx_asset_assignments_employee
  on public.asset_assignments (employee_id, status);
create index idx_asset_assignments_asset
  on public.asset_assignments (asset_id, status);

-- One live holder per asset. Anything else and the accountability record is
-- meaningless.
create unique index uq_asset_assignments_live
  on public.asset_assignments (asset_id)
  where status = 'issued';

create trigger trg_asset_assignments_updated
  before update on public.asset_assignments
  for each row execute function app.set_updated_at();

-- Keep the asset's own status in step with whether it is held.
create or replace function app.sync_asset_status()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    update public.assets
       set status = case new.status
                      when 'issued' then 'assigned'
                      when 'returned' then 'available'
                      when 'lost' then 'lost'
                      when 'damaged' then 'in_repair'
                      when 'written_off' then 'written_off'
                      else status end,
           condition = coalesce(new.condition_on_return, condition)
     where id = new.asset_id
       and status not in ('disposed','retired','stolen');
  end if;
  return new;
end;
$$;

create trigger trg_asset_assignments_sync
  after insert or update on public.asset_assignments
  for each row execute function app.sync_asset_status();

-- An asset that is not available cannot be issued.
create or replace function app.guard_asset_issue()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_status text;
begin
  if new.status <> 'issued' then return new; end if;

  select status into v_status from public.assets where id = new.asset_id;
  if v_status not in ('available','assigned') then
    raise exception 'This asset is recorded as % and cannot be issued.', v_status
      using errcode = '22000';
  end if;
  return new;
end;
$$;

create trigger trg_asset_assignments_issue_guard
  before insert on public.asset_assignments
  for each row execute function app.guard_asset_issue();

-- ---------------------------------------------------------------------------
-- Acknowledgement is the employee's own act
-- ---------------------------------------------------------------------------
create or replace function public.acknowledge_asset_assignment(
  p_assignment uuid,
  p_note       text default null
) returns timestamptz
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_row public.asset_assignments;
  v_at  timestamptz := now();
begin
  select * into v_row from public.asset_assignments where id = p_assignment;
  if not found then
    raise exception 'Assignment not found' using errcode = '22000';
  end if;

  if not app.is_own_employee(v_row.employee_id) then
    raise exception 'You can only acknowledge items issued to you'
      using errcode = '42501';
  end if;

  if v_row.status <> 'issued' then
    raise exception 'This assignment is recorded as % and cannot be acknowledged.',
      v_row.status using errcode = '22000';
  end if;

  if v_row.acknowledged_at is not null then
    return v_row.acknowledged_at;
  end if;

  update public.asset_assignments
     set acknowledged_at = v_at, acknowledgement_note = p_note
   where id = p_assignment;

  perform app.write_audit(
    'acknowledge', 'asset_assignment', p_assignment, v_row.company_id, null,
    jsonb_build_object('acknowledged_at', v_at),
    'Employee confirmed receipt of the asset');

  return v_at;
end;
$$;

comment on function public.acknowledge_asset_assignment(uuid, text) is
  'Lets an employee confirm receipt of an asset issued to them, and nothing else about the assignment.';

-- ---------------------------------------------------------------------------
-- Loss, damage and cost recovery
-- ---------------------------------------------------------------------------
create table public.asset_incidents (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  asset_id      uuid not null references public.assets (id) on delete cascade,
  assignment_id uuid references public.asset_assignments (id),
  employee_id   uuid references public.employees (id),
  incident_type text not null
                check (incident_type in ('loss','theft','damage','malfunction','other')),
  occurred_on   date not null default current_date,
  reported_on   date not null default current_date,
  description   text not null,
  police_reference text,
  estimated_cost numeric(16,2),
  currency_code text,
  -- Whether the employee is asked to contribute is a decision, taken by a
  -- named person, with a reason. It is never a default.
  recovery_decision text not null default 'undecided'
                check (recovery_decision in
                  ('undecided','no_recovery','partial_recovery','full_recovery')),
  recovery_amount numeric(16,2),
  recovery_reason text,
  decided_by    uuid references auth.users (id),
  decided_at    timestamptz,
  employee_statement text,
  employee_acknowledged_at timestamptz,
  status        text not null default 'open'
                check (status in ('open','under_review','decided','recovered','closed','waived')),
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_asset_incidents_asset on public.asset_incidents (asset_id);
create index idx_asset_incidents_employee on public.asset_incidents (employee_id, status);

create trigger trg_asset_incidents_updated
  before update on public.asset_incidents
  for each row execute function app.set_updated_at();

-- A recovery decision needs a reason and an amount that makes sense, and once
-- taken the figure is fixed: it becomes a deduction from someone's pay.
create or replace function app.guard_asset_recovery()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.recovery_decision in ('partial_recovery','full_recovery') then
    if coalesce(new.recovery_amount, 0) <= 0 then
      raise exception 'Recovering a cost requires the amount to be stated'
        using errcode = '22000';
    end if;
    if coalesce(length(trim(new.recovery_reason)), 0) < 10 then
      raise exception 'A decision to recover a cost from an employee must record its reasoning'
        using errcode = '22000';
    end if;
    if new.estimated_cost is not null
       and new.recovery_amount > new.estimated_cost then
      raise exception 'The amount recovered cannot exceed the estimated cost of %.',
        new.estimated_cost using errcode = '22000';
    end if;
  end if;

  if tg_op = 'UPDATE'
     and old.recovery_decision in ('partial_recovery','full_recovery')
     and old.decided_at is not null
     and (new.recovery_amount is distinct from old.recovery_amount
          or new.recovery_decision is distinct from old.recovery_decision) then
    raise exception 'This recovery decision has been made — record a new decision rather than changing the amount.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger trg_asset_incidents_recovery
  before insert or update on public.asset_incidents
  for each row execute function app.guard_asset_recovery();

-- ---------------------------------------------------------------------------
-- What an employee still holds — used by offboarding clearance
-- ---------------------------------------------------------------------------
create or replace function public.outstanding_assets(p_employee uuid)
returns table (
  assignment_id uuid,
  asset_tag     text,
  asset_name    text,
  category      text,
  issued_on     date,
  expected_return_date date,
  acknowledged  boolean,
  is_overdue    boolean
)
language sql
stable
security invoker
as $$
  select
    aa.id, a.asset_tag, a.name, c.name,
    aa.issued_on, aa.expected_return_date,
    aa.acknowledged_at is not null,
    aa.expected_return_date is not null and aa.expected_return_date < current_date
  from public.asset_assignments aa
  join public.assets a on a.id = aa.asset_id
  join public.asset_categories c on c.id = a.category_id
  where aa.employee_id = p_employee
    and aa.status = 'issued'
  order by aa.issued_on;
$$;

comment on function public.outstanding_assets(uuid) is
  'AST-001: the assets an employee still holds. Consumed by offboarding clearance.';
