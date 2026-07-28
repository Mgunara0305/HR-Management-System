-- =============================================================================
-- Phase 5 / Migration 43: reconcile the Phase 2 and Phase 5 skills models
-- =============================================================================
--
-- Phase 2 (migration 14) already had a `skills` catalogue and `employee_skills`
-- link table supporting the employee talent tab: a group-wide catalogue keyed
-- on name, with `proficiency` (1..5) and `years_experience` per employee.
--
-- Phase 5 needs more from the same concept — a company-scoped catalogue, a
-- configurable proficiency scale rather than a hardcoded 1..5, certification
-- and expiry, and role requirements to compare against. Migration 40 defined
-- richer tables under the same names.
--
-- Two catalogues of "skills" would be the wrong answer: the same fact would be
-- recorded twice and drift. This migration keeps the Phase 5 shape as the
-- single model and restores what Phase 2 relied on, so both the talent tab and
-- the training module read one set of rows.
--
-- Restored here:
--   * years_experience, which the employee talent tab displays
--   * company_id filled automatically from the employee, so callers that do
--     not supply it (the Phase 2 seed and UI) keep working
--   * an optional code, so catalogue entries can be created by name alone
--   * name uniqueness within a scope, which Phase 2 relied on for its upserts

alter table public.employee_skills
  add column if not exists years_experience numeric(4,1);

comment on column public.employee_skills.years_experience is
  'Retained from the Phase 2 talent tab: how long the employee has practised this skill.';

comment on column public.employee_skills.current_level is
  'Proficiency on the skill''s rating scale. Supersedes the Phase 2 fixed 1..5 proficiency column.';

-- Fill company_id from the employee when a caller omits it.
create or replace function app.default_employee_skill_company()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.company_id is null then
    select company_id into new.company_id
    from public.employees where id = new.employee_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_employee_skills_company on public.employee_skills;
create trigger trg_employee_skills_company
  before insert or update on public.employee_skills
  for each row execute function app.default_employee_skill_company();

alter table public.employee_skills alter column company_id drop not null;

-- A catalogue entry may be created by name alone; the code stays optional and
-- unique only where it is used.
alter table public.skills alter column code drop not null;

drop index if exists uq_skills_scope_code;
create unique index uq_skills_scope_code
  on public.skills (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code)
  where code is not null;

create unique index if not exists uq_skills_scope_name
  on public.skills (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

-- Phase 2 allowed any active user to read the skills catalogue and let anyone
-- with employees.manage extend it. Migration 41 tied writes to training.manage
-- only, which would have silently broken the talent tab's "add a skill" path.
drop policy if exists skills_write on public.skills;
create policy skills_write on public.skills
  for all to authenticated
  using (case when company_id is null
           then (select app.has_permission('training.manage'))
                or (select app.has_permission('employees.manage'))
           else (select app.has_permission_in_company('training.manage', company_id))
                or (select app.has_permission_in_company('employees.manage', company_id)) end)
  with check (case when company_id is null
           then (select app.has_permission('training.manage'))
                or (select app.has_permission('employees.manage'))
           else (select app.has_permission_in_company('training.manage', company_id))
                or (select app.has_permission_in_company('employees.manage', company_id)) end);

-- Likewise, the talent tab lets a manager or HR record a report's skills; the
-- Phase 5 policy allowed training managers and line managers but not the
-- employee-record permissions the tab is gated on.
drop policy if exists employee_skills_write on public.employee_skills;
create policy employee_skills_write on public.employee_skills
  for all to authenticated
  using ((select app.can_manage_employee(employee_id))
         or (company_id is not null
             and (select app.has_permission_in_company('training.manage', company_id)))
         or (select app.is_manager_of(employee_id)))
  with check ((select app.can_manage_employee(employee_id))
         or (company_id is not null
             and (select app.has_permission_in_company('training.manage', company_id)))
         or (select app.is_manager_of(employee_id)));

-- Phase 2 read the employee's own skills through app.can_view_employee; keep
-- that alongside the Phase 5 talent visibility so neither surface regresses.
drop policy if exists employee_skills_select on public.employee_skills;
create policy employee_skills_select on public.employee_skills
  for select to authenticated
  using ((select app.can_view_employee(employee_id))
         or (select app.can_view_talent(employee_id))
         or (company_id is not null
             and (select app.has_permission_in_company('training.read', company_id))));

-- ---------------------------------------------------------------------------
-- Restore the Phase 2 catalogue rows that the reconciliation dropped
-- ---------------------------------------------------------------------------
insert into public.skills (company_id, name, category) values
  (null, 'Customer service',   'Retail'),
  (null, 'Cash handling',      'Retail'),
  (null, 'Stock control',      'Retail'),
  (null, 'Payroll processing', 'Finance'),
  (null, 'Bookkeeping',        'Finance'),
  (null, 'Recruitment',        'HR'),
  (null, 'Forklift operation', 'Logistics'),
  (null, 'Fleet scheduling',   'Logistics'),
  (null, 'Food safety',        'Production'),
  (null, 'Machine maintenance','Production')
on conflict do nothing;
