-- =============================================================================
-- Phase 2 / Migration 20: drafts may be discarded
-- =============================================================================
-- Archive-not-delete applies to employment records. A wizard DRAFT that was
-- never finalised is not an employment record; HR may discard it. Active and
-- archived employees remain undeletable through the API roles.

create policy employees_delete_draft on public.employees
  for delete to authenticated
  using (
    record_status = 'draft'
    and (select app.has_permission_in_company('employees.manage', company_id))
  );
