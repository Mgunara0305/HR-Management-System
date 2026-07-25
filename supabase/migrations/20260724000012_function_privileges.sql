-- =============================================================================
-- Phase 1 / Migration 12: close default EXECUTE-to-PUBLIC on functions
-- =============================================================================
-- PostgreSQL grants EXECUTE on new functions to PUBLIC by default, which
-- would let the anon role call RPC wrappers (e.g. reading effective
-- settings) without a session. Functions are now deny-by-default; only the
-- intended roles are re-granted.

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema app from public, anon;

-- Re-grant the intended surface (authenticated sessions and server role).
grant execute on function public.current_user_permissions() to authenticated;
grant execute on function public.user_has_permission(text) to authenticated;
grant execute on function public.user_has_permission_in_company(text, uuid) to authenticated;
grant execute on function public.write_audit_entry(text, text, uuid, uuid, jsonb, jsonb, text, text, text, text, uuid)
  to authenticated, service_role;
grant execute on function public.get_effective_setting(text, text, uuid, date)
  to authenticated, service_role;
grant execute on function public.allocate_number(uuid, text) to authenticated, service_role;
grant execute on function public.record_login_event(text, text, text) to authenticated;
grant execute on function public.unread_notification_count() to authenticated;

grant execute on function app.is_active_user() to authenticated;
grant execute on function app.has_permission(text) to authenticated;
grant execute on function app.has_permission_in_company(text, uuid) to authenticated;
grant execute on function app.in_company_scope(uuid) to authenticated;
grant execute on function app.write_audit(text, text, uuid, uuid, jsonb, jsonb, text, text, text, text, uuid)
  to authenticated, service_role;
grant execute on function app.notify_user(uuid, text, text, text, uuid, text, uuid, text, text, text)
  to authenticated, service_role;
grant execute on function app.get_setting(text, text, uuid, date) to authenticated, service_role;
grant execute on function app.next_number(uuid, text) to authenticated, service_role;

-- Future functions created by migrations are closed by default too.
alter default privileges for role postgres in schema public
  revoke execute on functions from public;
alter default privileges for role postgres in schema app
  revoke execute on functions from public;
