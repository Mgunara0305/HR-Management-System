-- =============================================================================
-- Phase 2 / Migration 19: public notification RPC
-- =============================================================================
-- Server actions raise in-app notifications through this wrapper. Guarded so
-- ordinary users cannot spam arbitrary recipients: callers may notify
-- themselves, or must hold a people-administration permission.

create or replace function public.notify_user_rpc(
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
begin
  if p_user_id <> auth.uid()
     and not app.has_permission('employees.manage')
     and not app.has_permission('employees.approve_changes')
     and not app.has_permission('users.manage')
  then
    raise exception 'Not permitted to notify other users' using errcode = '42501';
  end if;

  return app.notify_user(
    p_user_id, p_type, p_title, p_body, p_company_id,
    p_entity_type, p_entity_id, p_action_path, p_priority, p_logical_key
  );
end;
$$;

grant execute on function public.notify_user_rpc(uuid, text, text, text, uuid, text, uuid, text, text, text)
  to authenticated, service_role;
