-- =============================================================================
-- Phase 2 / Migration 18: permission catalogue additions and corrections
-- =============================================================================

insert into public.permissions (key, domain, description, is_sensitive) values
  ('employees.approve_changes',         'employees', 'Approve or reject employee data-change requests', true),
  ('employees.import',                  'employees', 'Run bulk employee data imports', true),
  ('employees.read_notes_confidential', 'employees', 'Read confidential HR notes', true)
on conflict (key) do nothing;

-- Super admin receives every new permission.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r
cross join public.permissions p
where r.key = 'super_admin'
  and p.key in ('employees.approve_changes','employees.import','employees.read_notes_confidential')
on conflict do nothing;

select app.grant_role_permissions('group_hr_director', array[
  'employees.approve_changes','employees.import','employees.read_notes_confidential'
]);

select app.grant_role_permissions('group_hr_admin', array[
  'employees.approve_changes','employees.import'
]);

select app.grant_role_permissions('company_hr_manager', array[
  'employees.approve_changes','employees.import','employees.read_notes_confidential'
]);

-- ---------------------------------------------------------------------------
-- Correction: reporting-line managers must NOT hold company-wide
-- employees.read — their visibility flows exclusively through the reporting
-- hierarchy (app.is_manager_of). Department-level scopes arrive with the
-- department-scope enforcement work; until then department managers are also
-- hierarchy-scoped.
-- ---------------------------------------------------------------------------
delete from public.role_permissions rp
using public.roles r, public.permissions p
where rp.role_id = r.id
  and rp.permission_id = p.id
  and p.key = 'employees.read'
  and r.key in ('line_manager','supervisor','department_manager');
