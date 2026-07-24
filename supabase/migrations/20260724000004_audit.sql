-- =============================================================================
-- Phase 1 / Migration 4: immutable audit framework
-- =============================================================================

create table public.audit_logs (
  id                 uuid primary key default gen_random_uuid(),
  occurred_at        timestamptz not null default now(),
  user_id            uuid references auth.users (id),
  action             text not null,          -- e.g. 'company.created'
  entity_type        text not null,          -- e.g. 'companies'
  entity_id          uuid,
  company_id         uuid references public.companies (id),
  previous_values    jsonb,
  new_values         jsonb,
  reason             text,
  approval_reference text,
  ip_address         text,
  session_context    text,
  correlation_id     uuid
);

create index idx_audit_logs_entity on public.audit_logs (entity_type, entity_id);
create index idx_audit_logs_user on public.audit_logs (user_id, occurred_at desc);
create index idx_audit_logs_company on public.audit_logs (company_id, occurred_at desc);
create index idx_audit_logs_occurred on public.audit_logs (occurred_at desc);

-- Audit rows are immutable through every normal path.
create trigger trg_audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function app.forbid_change();

-- Definer function so authorised server code can write audit entries without
-- granting broad INSERT on the table.
create or replace function app.write_audit(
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
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into public.audit_logs (
    user_id, action, entity_type, entity_id, company_id,
    previous_values, new_values, reason, approval_reference,
    ip_address, session_context, correlation_id
  ) values (
    auth.uid(), p_action, p_entity_type, p_entity_id, p_company_id,
    p_previous_values, p_new_values, p_reason, p_approval_reference,
    p_ip_address, p_session_context, p_correlation_id
  )
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function app.write_audit(text, text, uuid, uuid, jsonb, jsonb, text, text, text, text, uuid)
  to authenticated, service_role;
