-- =============================================================================
-- Phase 1 / Migration 9: public RPC surface
-- =============================================================================
-- PostgREST only exposes the public schema. These thin wrappers are the only
-- entry points the application uses; the underlying logic stays in app.*.

-- All permission keys held by the calling user (for UI gating; the database
-- and server actions re-check on every write).
create or replace function public.current_user_permissions()
returns table (permission_key text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct p.key
  from public.user_roles ur
  join public.role_permissions rp on rp.role_id = ur.role_id
  join public.permissions p on p.id = rp.permission_id
  join public.profiles pr on pr.id = ur.user_id
  where ur.user_id = auth.uid()
    and pr.is_active
    and ur.valid_from <= current_date
    and (ur.valid_to is null or ur.valid_to >= current_date);
$$;

grant execute on function public.current_user_permissions() to authenticated;

create or replace function public.user_has_permission(perm text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.has_permission(perm);
$$;

grant execute on function public.user_has_permission(text) to authenticated;

create or replace function public.user_has_permission_in_company(perm text, target_company uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.has_permission_in_company(perm, target_company);
$$;

grant execute on function public.user_has_permission_in_company(text, uuid) to authenticated;

create or replace function public.write_audit_entry(
  p_action             text,
  p_entity_type        text,
  p_entity_id          uuid default null,
  p_company_id         uuid default null,
  p_previous_values    jsonb default null,
  p_new_values         jsonb default null,
  p_reason             text default null,
  p_approval_reference text default null,
  p_ip_address         text default null,
  p_session_context    text default null,
  p_correlation_id     uuid default null
)
returns uuid
language sql
security definer
set search_path = public, pg_temp
as $$
  select app.write_audit(
    p_action, p_entity_type, p_entity_id, p_company_id,
    p_previous_values, p_new_values, p_reason, p_approval_reference,
    p_ip_address, p_session_context, p_correlation_id
  );
$$;

grant execute on function public.write_audit_entry(text, text, uuid, uuid, jsonb, jsonb, text, text, text, text, uuid)
  to authenticated, service_role;

create or replace function public.get_effective_setting(
  p_category   text,
  p_key        text,
  p_company_id uuid default null,
  p_on_date    date default current_date
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.get_setting(p_category, p_key, p_company_id, p_on_date);
$$;

grant execute on function public.get_effective_setting(text, text, uuid, date)
  to authenticated, service_role;

create or replace function public.allocate_number(p_company_id uuid, p_entity text)
returns text
language sql
security definer
set search_path = public, pg_temp
as $$
  select app.next_number(p_company_id, p_entity);
$$;

grant execute on function public.allocate_number(uuid, text) to authenticated, service_role;

-- Record the caller's own authentication events (success/logout/reset).
-- Failures for unknown users are written by the server with the service role.
create or replace function public.record_login_event(
  p_event      text,
  p_ip_address text default null,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_event not in ('login_success','logout','password_reset_requested',
                     'password_reset_completed') then
    raise exception 'Unsupported self-recorded login event: %', p_event;
  end if;

  insert into public.login_history (user_id, email, event, ip_address, user_agent)
  select auth.uid(), p.email, p_event, p_ip_address, p_user_agent
  from public.profiles p
  where p.id = auth.uid();

  if p_event = 'login_success' then
    update public.profiles set last_login_at = now() where id = auth.uid();
  end if;
end;
$$;

grant execute on function public.record_login_event(text, text, text) to authenticated;

-- Unread notification count for the header badge.
create or replace function public.unread_notification_count()
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(*) from public.notifications
  where user_id = auth.uid() and not is_read;
$$;

grant execute on function public.unread_notification_count() to authenticated;
