-- =============================================================================
-- Phase 3 / Migration 26: reporting-line managers must not hold company-wide
-- leave.read / attendance.read (mirror of the Phase 2 employees.read
-- correction). Their visibility flows exclusively through the reporting
-- hierarchy (app.is_manager_of) built into every Phase 3 policy.
-- Executives and payroll keep read access by design.
-- =============================================================================

delete from public.role_permissions rp
using public.roles r, public.permissions p
where rp.role_id = r.id
  and rp.permission_id = p.id
  and p.key in ('leave.read', 'attendance.read')
  and r.key in ('line_manager', 'supervisor', 'department_manager');
