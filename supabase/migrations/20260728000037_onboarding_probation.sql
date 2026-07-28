-- =============================================================================
-- Phase 5 / Migration 37: onboarding templates with dependent tasks, onboarding
-- plans, probation objectives, check-ins, reviews and outcomes (ONB-001/002)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------------
create table public.onboarding_templates (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid references public.companies (id),   -- null = group default
  code           text not null,
  name           text not null,
  description    text,
  applies_to_employment_type text,
  department_id  uuid references public.departments (id),
  grade_id       uuid references public.job_grades (id),
  is_default     boolean not null default false,
  is_archived    boolean not null default false,
  created_by     uuid references auth.users (id),
  updated_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create unique index uq_onboarding_templates_scope_code
  on public.onboarding_templates
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_onboarding_templates_updated
  before update on public.onboarding_templates
  for each row execute function app.set_updated_at();

create table public.onboarding_template_tasks (
  id              uuid primary key default gen_random_uuid(),
  template_id     uuid not null references public.onboarding_templates (id) on delete cascade,
  code            text not null,
  title           text not null,
  description     text,
  task_order      integer not null default 100,
  owner_role      text not null default 'hr'
                  check (owner_role in
                    ('hr','line_manager','it','facilities','finance','employee','other')),
  owner_employee_id uuid references public.employees (id),
  -- Offsets are relative to the start date, so a template works for any hire.
  due_offset_days integer not null default 0,
  is_mandatory    boolean not null default true,
  requires_evidence boolean not null default false,
  evidence_note   text,
  document_category_id uuid references public.document_categories (id),
  depends_on_task_id uuid references public.onboarding_template_tasks (id),
  reminder_days_before integer,
  escalate_after_days integer,
  escalate_to_role text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (template_id, code)
);

create index idx_onboarding_template_tasks_template
  on public.onboarding_template_tasks (template_id, task_order);

create trigger trg_onboarding_template_tasks_updated
  before update on public.onboarding_template_tasks
  for each row execute function app.set_updated_at();

-- A task cannot depend on itself or on a task in another template.
create or replace function app.guard_template_dependency()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_template uuid;
  v_cursor uuid;
  v_hops int := 0;
begin
  if new.depends_on_task_id is null then return new; end if;
  if new.depends_on_task_id = new.id then
    raise exception 'A task cannot depend on itself' using errcode = '22000';
  end if;

  select template_id into v_template
  from public.onboarding_template_tasks where id = new.depends_on_task_id;
  if v_template is distinct from new.template_id then
    raise exception 'A task can only depend on another task in the same template'
      using errcode = '22000';
  end if;

  -- Walk the chain to refuse cycles.
  v_cursor := new.depends_on_task_id;
  while v_cursor is not null and v_hops < 50 loop
    if v_cursor = new.id then
      raise exception 'That dependency would create a loop' using errcode = '22000';
    end if;
    select depends_on_task_id into v_cursor
    from public.onboarding_template_tasks where id = v_cursor;
    v_hops := v_hops + 1;
  end loop;

  return new;
end;
$$;

create trigger trg_onboarding_template_tasks_dependency
  before insert or update on public.onboarding_template_tasks
  for each row execute function app.guard_template_dependency();

-- ---------------------------------------------------------------------------
-- Plans and tasks for a specific hire
-- ---------------------------------------------------------------------------
create table public.onboarding_plans (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  employee_id  uuid not null references public.employees (id) on delete cascade,
  template_id  uuid references public.onboarding_templates (id),
  application_id uuid references public.applications (id),
  start_date   date not null,
  target_completion_date date,
  status       text not null default 'not_started'
               check (status in ('not_started','in_progress','completed','cancelled')),
  completed_at timestamptz,
  cancelled_reason text,
  created_by   uuid references auth.users (id),
  updated_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index idx_onboarding_plans_employee on public.onboarding_plans (employee_id);
create index idx_onboarding_plans_company on public.onboarding_plans (company_id, status);

create trigger trg_onboarding_plans_updated
  before update on public.onboarding_plans
  for each row execute function app.set_updated_at();

create table public.onboarding_tasks (
  id             uuid primary key default gen_random_uuid(),
  plan_id        uuid not null references public.onboarding_plans (id) on delete cascade,
  template_task_id uuid references public.onboarding_template_tasks (id),
  code           text,
  title          text not null,
  description    text,
  task_order     integer not null default 100,
  owner_role     text not null default 'hr',
  owner_employee_id uuid references public.employees (id),
  due_date       date,
  is_mandatory   boolean not null default true,
  requires_evidence boolean not null default false,
  depends_on_task_id uuid references public.onboarding_tasks (id),
  status         text not null default 'pending'
                 check (status in ('pending','blocked','in_progress','completed','waived','overdue')),
  completed_at   timestamptz,
  completed_by   uuid references auth.users (id),
  evidence_document_id uuid references public.documents (id),
  waiver_reason  text,
  notes          text,
  reminder_sent_at timestamptz,
  escalated_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index idx_onboarding_tasks_plan on public.onboarding_tasks (plan_id, task_order);
create index idx_onboarding_tasks_owner on public.onboarding_tasks (owner_employee_id, status);

create trigger trg_onboarding_tasks_updated
  before update on public.onboarding_tasks
  for each row execute function app.set_updated_at();

-- A task that requires evidence cannot be completed without it, and a task
-- whose predecessor is outstanding cannot be completed at all. Both rules live
-- here so they hold no matter which screen or script does the update.
create or replace function app.guard_onboarding_task()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_dep_status text;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    if new.requires_evidence and new.evidence_document_id is null then
      raise exception 'This task requires evidence before it can be completed.'
        using errcode = '22000';
    end if;

    if new.depends_on_task_id is not null then
      select status into v_dep_status
      from public.onboarding_tasks where id = new.depends_on_task_id;
      if v_dep_status not in ('completed','waived') then
        raise exception 'The task this one depends on is still % — complete it first.',
          v_dep_status using errcode = '22000';
      end if;
    end if;

    new.completed_at := coalesce(new.completed_at, now());
    new.completed_by := coalesce(new.completed_by, auth.uid());
  end if;

  if new.status = 'waived' and coalesce(length(trim(new.waiver_reason)), 0) < 5 then
    raise exception 'Waiving a task requires a reason' using errcode = '22000';
  end if;

  return new;
end;
$$;

create trigger trg_onboarding_tasks_guard
  before update on public.onboarding_tasks
  for each row execute function app.guard_onboarding_task();

-- Keep the plan's status in step with its tasks.
create or replace function app.sync_onboarding_plan()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_plan uuid := coalesce(new.plan_id, old.plan_id);
  v_open int;
  v_done int;
begin
  select count(*) filter (where status not in ('completed','waived')),
         count(*) filter (where status in ('completed','waived'))
    into v_open, v_done
  from public.onboarding_tasks where plan_id = v_plan;

  update public.onboarding_plans
     set status = case when v_open = 0 and v_done > 0 then 'completed'
                       when v_done > 0 then 'in_progress'
                       else status end,
         completed_at = case when v_open = 0 and v_done > 0 then now() else completed_at end
   where id = v_plan and status not in ('cancelled');

  return coalesce(new, old);
end;
$$;

create trigger trg_onboarding_tasks_sync_plan
  after insert or update or delete on public.onboarding_tasks
  for each row execute function app.sync_onboarding_plan();

-- ---------------------------------------------------------------------------
-- Build a plan from a template
-- ---------------------------------------------------------------------------
create or replace function public.create_onboarding_plan(
  p_employee    uuid,
  p_template    uuid,
  p_start_date  date default null,
  p_application uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_emp   public.employees;
  v_plan  uuid := gen_random_uuid();
  v_start date;
  r_task  record;
  v_map   jsonb := '{}'::jsonb;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    raise exception 'Employee not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('onboarding.manage', v_emp.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if exists (select 1 from public.onboarding_plans
             where employee_id = p_employee and status <> 'cancelled') then
    raise exception 'This employee already has an onboarding plan' using errcode = '22000';
  end if;

  v_start := coalesce(p_start_date, v_emp.current_start_date, current_date);

  insert into public.onboarding_plans
    (id, company_id, employee_id, template_id, application_id, start_date,
     target_completion_date, status, created_by)
  values
    (v_plan, v_emp.company_id, p_employee, p_template, p_application, v_start,
     v_start + coalesce((select max(due_offset_days) from public.onboarding_template_tasks
                         where template_id = p_template), 0),
     'not_started', auth.uid());

  -- Two passes: create the tasks, then wire the dependencies, because a task
  -- may depend on one created later in the ordering.
  for r_task in
    select id, code, title, description, task_order, owner_role, owner_employee_id,
           due_offset_days, is_mandatory, requires_evidence
    from public.onboarding_template_tasks
    where template_id = p_template
    order by task_order
  loop
    declare v_new uuid := gen_random_uuid();
    begin
      insert into public.onboarding_tasks
        (id, plan_id, template_task_id, code, title, description, task_order,
         owner_role, owner_employee_id, due_date, is_mandatory, requires_evidence, status)
      values
        (v_new, v_plan, r_task.id, r_task.code, r_task.title, r_task.description,
         r_task.task_order, r_task.owner_role, r_task.owner_employee_id,
         v_start + r_task.due_offset_days, r_task.is_mandatory,
         r_task.requires_evidence, 'pending');
      v_map := v_map || jsonb_build_object(r_task.id::text, v_new::text);
    end;
  end loop;

  update public.onboarding_tasks t
     set depends_on_task_id = (v_map ->> tt.depends_on_task_id::text)::uuid
    from public.onboarding_template_tasks tt
   where t.template_task_id = tt.id
     and t.plan_id = v_plan
     and tt.depends_on_task_id is not null;

  -- A task waiting on another starts blocked rather than pretending to be ready.
  update public.onboarding_tasks
     set status = 'blocked'
   where plan_id = v_plan and depends_on_task_id is not null;

  perform app.write_audit(
    'create', 'onboarding_plan', v_plan, v_emp.company_id, null,
    jsonb_build_object('employee_id', p_employee, 'template_id', p_template,
                       'start_date', v_start));

  return v_plan;
end;
$$;

comment on function public.create_onboarding_plan(uuid, uuid, date, uuid) is
  'Builds an onboarding plan and its tasks from a template, preserving task dependencies.';

-- ---------------------------------------------------------------------------
-- Probation (ONB-002)
-- ---------------------------------------------------------------------------
create table public.probation_periods (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  start_date    date not null,
  end_date      date not null,
  original_end_date date,
  extension_count integer not null default 0,
  status        text not null default 'active'
                check (status in ('active','extended','confirmed','failed','cancelled')),
  outcome       text check (outcome in ('confirmed','extended','terminated')),
  outcome_note  text,
  decided_by    uuid references auth.users (id),
  decided_at    timestamptz,
  confirmation_letter_id uuid references public.documents (id),
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_date >= start_date)
);

create index idx_probation_periods_employee on public.probation_periods (employee_id);
create unique index uq_probation_active
  on public.probation_periods (employee_id) where status in ('active','extended');

create trigger trg_probation_periods_updated
  before update on public.probation_periods
  for each row execute function app.set_updated_at();

create table public.probation_objectives (
  id            uuid primary key default gen_random_uuid(),
  probation_id  uuid not null references public.probation_periods (id) on delete cascade,
  title         text not null,
  description   text,
  measure       text,
  target_date   date,
  weight        numeric(6,2) not null default 1 check (weight >= 0),
  status        text not null default 'open'
                check (status in ('open','met','partially_met','not_met','withdrawn')),
  assessment_note text,
  sort_order    integer not null default 100,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_probation_objectives_probation
  on public.probation_objectives (probation_id, sort_order);

create trigger trg_probation_objectives_updated
  before update on public.probation_objectives
  for each row execute function app.set_updated_at();

create table public.probation_checkins (
  id           uuid primary key default gen_random_uuid(),
  probation_id uuid not null references public.probation_periods (id) on delete cascade,
  checkin_date date not null,
  conducted_by uuid references public.employees (id),
  summary      text,
  employee_comment text,
  concerns_raised boolean not null default false,
  support_agreed text,
  document_id  uuid references public.documents (id),
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now()
);

create index idx_probation_checkins_probation
  on public.probation_checkins (probation_id, checkin_date);

-- ---------------------------------------------------------------------------
-- Probation decision
-- ---------------------------------------------------------------------------
create or replace function public.decide_probation(
  p_probation uuid,
  p_action    text,        -- 'confirm' | 'extend' | 'terminate'
  p_note      text default null,
  p_new_end   date default null
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_prob public.probation_periods;
  v_new  text;
  v_open int;
begin
  select * into v_prob from public.probation_periods where id = p_probation;
  if not found then
    raise exception 'Probation record not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('onboarding.manage', v_prob.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_prob.status not in ('active','extended') then
    raise exception 'This probation is already % .', v_prob.status using errcode = '22000';
  end if;

  -- A decision that affects someone's employment must rest on assessed
  -- objectives and a recorded reason, not on an empty form.
  select count(*) into v_open
  from public.probation_objectives where probation_id = p_probation and status = 'open';
  if v_open > 0 and p_action in ('confirm','terminate') then
    raise exception '% objective(s) have not been assessed yet.', v_open
      using errcode = '22000';
  end if;

  if coalesce(length(trim(p_note)), 0) < 10 then
    raise exception 'A probation decision must record its reasoning (at least 10 characters)'
      using errcode = '22000';
  end if;

  if p_action = 'confirm' then
    v_new := 'confirmed';
    update public.probation_periods
       set status = v_new, outcome = 'confirmed', outcome_note = p_note,
           decided_by = auth.uid(), decided_at = now()
     where id = p_probation;
    update public.employees set employment_status = 'active'
     where id = v_prob.employee_id and employment_status = 'probation';

  elsif p_action = 'extend' then
    if p_new_end is null or p_new_end <= v_prob.end_date then
      raise exception 'An extension needs a new end date later than the current one'
        using errcode = '22000';
    end if;
    v_new := 'extended';
    update public.probation_periods
       set status = v_new, outcome = 'extended', outcome_note = p_note,
           original_end_date = coalesce(original_end_date, end_date),
           end_date = p_new_end,
           extension_count = extension_count + 1,
           decided_by = auth.uid(), decided_at = now()
     where id = p_probation;

  elsif p_action = 'terminate' then
    v_new := 'failed';
    update public.probation_periods
       set status = v_new, outcome = 'terminated', outcome_note = p_note,
           decided_by = auth.uid(), decided_at = now()
     where id = p_probation;
    -- Employment status is not changed here: ending employment is a separate,
    -- deliberate act with its own process and approvals.

  else
    raise exception 'Unknown action %', p_action using errcode = '22000';
  end if;

  perform app.write_audit(
    'probation_' || p_action, 'probation_period', p_probation, v_prob.company_id,
    jsonb_build_object('status', v_prob.status),
    jsonb_build_object('status', v_new, 'employee_id', v_prob.employee_id), p_note);

  return v_new;
end;
$$;

comment on function public.decide_probation(uuid, text, text, date) is
  'Confirms, extends or fails a probation. Requires all objectives assessed and recorded reasoning. Terminating employment remains a separate process.';
