-- =============================================================================
-- Phase 1 / Migration 5: workflow engine foundation, notifications, job ledger
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Workflow engine foundation (used by leave, overtime, payroll, etc. later)
-- ---------------------------------------------------------------------------
create table public.workflow_definitions (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references public.companies (id), -- null = group default
  domain      text not null,   -- e.g. 'leave', 'overtime', 'expense'
  key         text not null,
  name        text not null,
  description text,
  is_active   boolean not null default true,
  created_by  uuid references auth.users (id),
  updated_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, domain, key)
);

create trigger trg_workflow_definitions_updated
  before update on public.workflow_definitions
  for each row execute function app.set_updated_at();

create table public.workflow_steps (
  id            uuid primary key default gen_random_uuid(),
  definition_id uuid not null references public.workflow_definitions (id) on delete cascade,
  step_no       integer not null check (step_no > 0),
  name          text not null,
  approver_type text not null check (approver_type in
                ('line_manager','department_head','role','named_user','hr','finance','executive')),
  approver_role_id uuid references public.roles (id),
  approver_user_id uuid references public.profiles (id),
  mode          text not null default 'single' check (mode in ('single','parallel_all','parallel_any')),
  threshold_amount numeric(14,2), -- step applies only above this amount when set
  is_optional   boolean not null default false,
  unique (definition_id, step_no)
);

create table public.workflow_instances (
  id            uuid primary key default gen_random_uuid(),
  definition_id uuid not null references public.workflow_definitions (id),
  company_id    uuid not null references public.companies (id),
  entity_type   text not null,
  entity_id     uuid not null,
  status        text not null default 'pending' check (status in
                ('pending','in_progress','approved','rejected','returned','cancelled')),
  current_step  integer not null default 1,
  requested_by  uuid not null references public.profiles (id),
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (entity_type, entity_id, definition_id)
);

create index idx_workflow_instances_entity on public.workflow_instances (entity_type, entity_id);
create index idx_workflow_instances_status on public.workflow_instances (company_id, status);

create trigger trg_workflow_instances_updated
  before update on public.workflow_instances
  for each row execute function app.set_updated_at();

create table public.workflow_actions (
  id            uuid primary key default gen_random_uuid(),
  instance_id   uuid not null references public.workflow_instances (id) on delete cascade,
  step_no       integer not null,
  actor_id      uuid not null references public.profiles (id),
  delegated_from uuid references public.profiles (id),
  action        text not null check (action in
                ('approved','rejected','returned','cancelled','commented','escalated')),
  comment       text,
  attachment_path text,
  acted_at      timestamptz not null default now()
);

create index idx_workflow_actions_instance on public.workflow_actions (instance_id);

create trigger trg_workflow_actions_append_only
  before update or delete on public.workflow_actions
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  company_id  uuid references public.companies (id),
  type        text not null,                -- e.g. 'leave.request.submitted'
  title       text not null,
  body        text not null default '',
  priority    text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  entity_type text,
  entity_id   uuid,
  action_path text,                          -- in-app route to open
  is_read     boolean not null default false,
  read_at     timestamptz,
  -- idempotency: the same logical notification is only delivered once
  logical_key text,
  created_at  timestamptz not null default now()
);

create unique index uq_notifications_logical
  on public.notifications (user_id, logical_key)
  where logical_key is not null;

create index idx_notifications_user_unread
  on public.notifications (user_id, is_read, created_at desc);

create table public.notification_preferences (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  category   text not null,                 -- e.g. 'leave', 'payroll', 'announcements'
  in_app     boolean not null default true,
  email      boolean not null default false,
  sms        boolean not null default false,
  whatsapp   boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, category)
);

create trigger trg_notification_preferences_updated
  before update on public.notification_preferences
  for each row execute function app.set_updated_at();

create table public.notification_deliveries (
  id              uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications (id) on delete cascade,
  channel         text not null check (channel in ('in_app','email','sms','whatsapp')),
  status          text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  provider_ref    text,
  error           text,
  attempted_at    timestamptz,
  created_at      timestamptz not null default now()
);

-- Definer function for server code to raise notifications.
create or replace function app.notify_user(
  p_user_id     uuid,
  p_type        text,
  p_title       text,
  p_body        text default '',
  p_company_id  uuid default null,
  p_entity_type text default null,
  p_entity_id   uuid default null,
  p_action_path text default null,
  p_priority    text default 'normal',
  p_logical_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into public.notifications (
    user_id, type, title, body, company_id,
    entity_type, entity_id, action_path, priority, logical_key
  ) values (
    p_user_id, p_type, p_title, p_body, p_company_id,
    p_entity_type, p_entity_id, p_action_path, p_priority, p_logical_key
  )
  on conflict (user_id, logical_key) where logical_key is not null
  do nothing
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function app.notify_user(uuid, text, text, text, uuid, text, uuid, text, text, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Scheduled jobs ledger (idempotent background jobs)
-- ---------------------------------------------------------------------------
create table public.scheduled_jobs (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,          -- e.g. 'leave.monthly_accrual'
  name        text not null,
  description text,
  schedule    text not null,                 -- cron expression, documentation only
  is_enabled  boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger trg_scheduled_jobs_updated
  before update on public.scheduled_jobs
  for each row execute function app.set_updated_at();

create table public.job_runs (
  id          uuid primary key default gen_random_uuid(),
  job_key     text not null,
  -- logical_key makes re-runs idempotent, e.g. 'leave.monthly_accrual:2026-07'
  logical_key text not null,
  status      text not null default 'running' check (status in
              ('running','succeeded','failed','skipped')),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  detail      jsonb not null default '{}'::jsonb,
  error       text,
  unique (job_key, logical_key)
);

create index idx_job_runs_job on public.job_runs (job_key, started_at desc);
