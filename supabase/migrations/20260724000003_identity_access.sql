-- =============================================================================
-- Phase 1 / Migration 3: profiles, roles, permissions, scopes, delegation,
-- login history, and security events
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Profiles: one row per auth user
-- ---------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         citext not null unique,
  full_name     text not null default '',
  phone         text,
  avatar_path   text,
  timezone      text not null default 'Africa/Harare',
  locale        text not null default 'en',
  theme         text not null default 'system' check (theme in ('system','light','dark')),
  is_active     boolean not null default true,
  deactivated_at timestamptz,
  deactivated_by uuid references auth.users (id),
  must_reset_password boolean not null default false,
  last_login_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger trg_profiles_updated
  before update on public.profiles
  for each row execute function app.set_updated_at();

-- Keep profiles in sync with new auth users.
create or replace function app.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_on_auth_user_created on auth.users;
create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- Roles and permissions catalogue
-- ---------------------------------------------------------------------------
create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  name        text not null,
  description text,
  is_system   boolean not null default false, -- system roles cannot be deleted
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger trg_roles_updated
  before update on public.roles
  for each row execute function app.set_updated_at();

create table public.permissions (
  id           uuid primary key default gen_random_uuid(),
  key          text not null unique, -- e.g. 'employees.read'
  domain       text not null,        -- e.g. 'employees'
  description  text not null default '',
  is_sensitive boolean not null default false,
  created_at   timestamptz not null default now()
);

create index idx_permissions_domain on public.permissions (domain);

create table public.role_permissions (
  role_id       uuid not null references public.roles (id) on delete cascade,
  permission_id uuid not null references public.permissions (id) on delete cascade,
  granted_by    uuid references auth.users (id),
  granted_at    timestamptz not null default now(),
  primary key (role_id, permission_id)
);

-- Role assignments. company_id null means the role applies group-wide
-- (still constrained by company scopes for scoped permissions).
create table public.user_roles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role_id     uuid not null references public.roles (id) on delete cascade,
  company_id  uuid references public.companies (id),
  valid_from  date not null default current_date,
  valid_to    date,
  assigned_by uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  unique (user_id, role_id, company_id),
  check (valid_to is null or valid_to >= valid_from)
);

create index idx_user_roles_user on public.user_roles (user_id);

-- ---------------------------------------------------------------------------
-- Organisational scopes
-- ---------------------------------------------------------------------------
create table public.user_company_scopes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  granted_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (user_id, company_id)
);

create index idx_user_company_scopes_user on public.user_company_scopes (user_id);
create index idx_user_company_scopes_company on public.user_company_scopes (company_id);

create table public.user_branch_scopes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  branch_id  uuid not null references public.branches (id) on delete cascade,
  granted_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (user_id, branch_id)
);

create table public.user_department_scopes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  department_id uuid not null references public.departments (id) on delete cascade,
  granted_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  unique (user_id, department_id)
);

-- ---------------------------------------------------------------------------
-- Delegated approvals
-- ---------------------------------------------------------------------------
create table public.delegated_approvals (
  id               uuid primary key default gen_random_uuid(),
  delegator_user_id uuid not null references public.profiles (id) on delete cascade,
  delegate_user_id  uuid not null references public.profiles (id) on delete cascade,
  domain           text not null default 'all', -- 'all' or a workflow domain key
  starts_at        timestamptz not null default now(),
  ends_at          timestamptz not null,
  reason           text,
  is_revoked       boolean not null default false,
  revoked_at       timestamptz,
  created_at       timestamptz not null default now(),
  check (delegator_user_id <> delegate_user_id),
  check (ends_at > starts_at)
);

create index idx_delegated_approvals_delegate
  on public.delegated_approvals (delegate_user_id, ends_at desc);

-- ---------------------------------------------------------------------------
-- Login history and security events (append-only)
-- ---------------------------------------------------------------------------
create table public.login_history (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles (id) on delete set null,
  email       citext,
  event       text not null check (event in
              ('login_success','login_failure','logout','password_reset_requested',
               'password_reset_completed','session_revoked','account_locked')),
  ip_address  text,
  user_agent  text,
  occurred_at timestamptz not null default now()
);

create index idx_login_history_user on public.login_history (user_id, occurred_at desc);

create trigger trg_login_history_append_only
  before update or delete on public.login_history
  for each row execute function app.forbid_change();

create table public.security_events (
  id          uuid primary key default gen_random_uuid(),
  event_type  text not null,
  user_id     uuid references public.profiles (id) on delete set null,
  severity    text not null default 'info' check (severity in ('info','warning','critical')),
  details     jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create trigger trg_security_events_append_only
  before update or delete on public.security_events
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Access-decision helper functions (used by RLS and server logic)
-- All are SECURITY DEFINER so they can read access tables regardless of the
-- caller's own row filters, and STABLE so the planner caches them per query.
-- ---------------------------------------------------------------------------

create or replace function app.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active
  );
$$;

create or replace function app.has_permission(perm text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    join public.profiles pr on pr.id = ur.user_id
    where ur.user_id = auth.uid()
      and pr.is_active
      and p.key = perm
      and ur.valid_from <= current_date
      and (ur.valid_to is null or ur.valid_to >= current_date)
  );
$$;

-- True when the user holds the permission for a given company: either via a
-- group-wide role assignment plus company scope, or a company-bound role.
create or replace function app.has_permission_in_company(perm text, target_company uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    join public.profiles pr on pr.id = ur.user_id
    where ur.user_id = auth.uid()
      and pr.is_active
      and p.key = perm
      and ur.valid_from <= current_date
      and (ur.valid_to is null or ur.valid_to >= current_date)
      and (
        -- role bound to this company
        ur.company_id = target_company
        or (
          -- group-wide role: needs explicit company scope or the
          -- group-wide access permission
          ur.company_id is null
          and (
            exists (
              select 1 from public.user_company_scopes s
              where s.user_id = auth.uid() and s.company_id = target_company
            )
            or exists (
              select 1
              from public.user_roles ur2
              join public.role_permissions rp2 on rp2.role_id = ur2.role_id
              join public.permissions p2 on p2.id = rp2.permission_id
              where ur2.user_id = auth.uid()
                and ur2.company_id is null
                and p2.key = 'organisation.group_access'
                and ur2.valid_from <= current_date
                and (ur2.valid_to is null or ur2.valid_to >= current_date)
            )
          )
        )
      )
  );
$$;

-- Company visibility only (no specific action permission).
create or replace function app.in_company_scope(target_company uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    exists (
      select 1 from public.user_company_scopes s
      where s.user_id = auth.uid() and s.company_id = target_company
    )
    or exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.company_id = target_company
        and ur.valid_from <= current_date
        and (ur.valid_to is null or ur.valid_to >= current_date)
    )
    or app.has_permission('organisation.group_access');
$$;

grant execute on function app.is_active_user() to authenticated;
grant execute on function app.has_permission(text) to authenticated;
grant execute on function app.has_permission_in_company(text, uuid) to authenticated;
grant execute on function app.in_company_scope(uuid) to authenticated;
