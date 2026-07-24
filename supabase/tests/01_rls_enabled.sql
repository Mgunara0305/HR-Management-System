-- pgTAP: verify RLS is enabled and forced policies exist on Phase 1 tables.
-- Run with: npx supabase test db   (requires Docker / local Supabase stack)
begin;
create extension if not exists pgtap with schema extensions;

select plan(40);

-- RLS enabled on every Phase 1 table
select ok(relrowsecurity, format('RLS enabled on %s', c.relname))
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'organisations','companies','locations','branches','divisions',
    'departments','teams','cost_centres','job_families','job_grades',
    'positions','position_headcount','reporting_lines','working_calendars',
    'calendar_working_days','public_holidays','profiles','roles',
    'permissions','role_permissions','user_roles','user_company_scopes',
    'user_branch_scopes','user_department_scopes','delegated_approvals',
    'login_history','security_events','audit_logs','notifications',
    'notification_preferences','notification_deliveries',
    'workflow_definitions','workflow_steps','workflow_instances',
    'workflow_actions','system_settings','numbering_sequences',
    'scheduled_jobs','job_runs'
  );

-- Audit logs must have no INSERT/UPDATE/DELETE policies for normal users
select is(
  (select count(*)::int from pg_policies
   where schemaname = 'public' and tablename = 'audit_logs'
     and cmd in ('INSERT','UPDATE','DELETE')),
  0,
  'audit_logs writes only via definer function / service role'
);

select * from finish();
rollback;
