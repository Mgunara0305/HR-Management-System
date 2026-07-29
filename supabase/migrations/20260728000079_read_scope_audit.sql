-- =============================================================================
-- Phase 8 / Migration 79: "across the company" versus "mine", audited across
-- every role rather than fixed one permission at a time
-- =============================================================================
--
-- This is the fifth time the same defect has appeared: a permission whose
-- policy means "everything in the company" granted to people who only needed
-- "mine". Phases 4, 5, 6 and 7 each produced one. Fixing them individually has
-- not worked, so this migration audits the two lowest-trust roles against
-- every permission they hold and fixes what that audit found.
--
-- Phase 8 is the right moment because it is the phase that makes the exposure
-- reachable. A latent over-grant is bounded by whether any screen happens to
-- query the table; a global search box and a downloadable report remove that
-- accident of navigation and hand the whole table over on request.
--
-- Two findings.
--
-- `assets.read` — granted to every role including `employee` and `viewer`.
-- Migration 72 considered this and let it stand, reasoning that an asset
-- register "says who holds which laptop, which is operationally useful and
-- mildly sensitive". That reasoning was about the assignment, but the grant is
-- over the register, which also carries `purchase_cost`, `serial_number` and
-- `supplier`. Serial numbers and costs are not "who holds which laptop", and
-- the justification never covered them.
--
-- `training.read` — granted to `employee` and `viewer`, and used by the
-- policies on `training_enrolments`, `employee_skills`, `training_plans` and
-- `training_plan_items` as a company-wide grant. So an ordinary employee could
-- read every colleague's course results, scores, certificate numbers and
-- effectiveness ratings.
--
-- In both cases the self-service need is already met without the permission:
-- `asset_assignments` admits `app.is_own_employee` and `app.is_manager_of`,
-- `can_view_talent` admits both as well, and the course and session catalogues
-- are readable by any active user.

-- ---------------------------------------------------------------------------
-- An asset you hold is visible to you without the register permission
-- ---------------------------------------------------------------------------
-- Narrowing the grant alone would have broken a real screen: the assignment
-- row was always visible, but the asset it points at was gated by
-- `assets.read`, so a person would have seen an issue record naming nothing.
drop policy if exists assets_select on public.assets;
create policy assets_select on public.assets
  for select to authenticated
  using (
    (select app.has_permission_in_company('assets.read', company_id))
    or exists (
      select 1 from public.asset_assignments a
      where a.asset_id = assets.id
        and a.status = 'issued'
        and ((select app.is_own_employee(a.employee_id))
             or (select app.is_manager_of(a.employee_id)))
    )
  );

comment on policy assets_select on public.assets is
  'The asset register — including cost, serial number and supplier — needs assets.read, which is an administrative grant. An asset currently issued to you, or to somebody who reports to you, is visible without it (migration 79).';

delete from public.role_permissions rp
using public.roles r, public.permissions p
where rp.role_id = r.id and rp.permission_id = p.id
  and p.key = 'assets.read'
  and r.key in (
    'employee','viewer','supervisor','line_manager','department_manager',
    'recruitment_officer','training_officer','safety_officer',
    'payroll_officer','payroll_manager'
  );

-- ---------------------------------------------------------------------------
-- Your own training record is not the same as everybody's
-- ---------------------------------------------------------------------------
delete from public.role_permissions rp
using public.roles r, public.permissions p
where rp.role_id = r.id and rp.permission_id = p.id
  and p.key = 'training.read'
  and r.key in ('employee','viewer','supervisor');

comment on table public.training_enrolments is
  'Course enrolments with results, scores and certificates. Visible to the employee, their manager, and holders of training.read or performance.read — administrative grants, not something every employee holds (migration 79).';

-- ---------------------------------------------------------------------------
-- A standing check, so this class of defect fails a test rather than waiting
-- for somebody to notice it again
-- ---------------------------------------------------------------------------
create or replace function app.company_wide_read_grants()
returns table (role_key text, permission_key text, used_by_policies bigint)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select r.key, p.key,
         (select count(*) from pg_policy pol
          where pg_get_expr(pol.polqual, pol.polrelid)
                like '%has_permission_in_company(''' || p.key || '''%')
  from public.roles r
  join public.role_permissions rp on rp.role_id = r.id
  join public.permissions p on p.id = rp.permission_id
  where r.key in ('employee','viewer')
    and p.key like '%.read'
    and p.key not like '%_own'
  order by 1, 2;
$$;

comment on function app.company_wide_read_grants() is
  'Lists every `.read` permission held by the two lowest-trust roles together with how many policies treat it as company-wide sight. A non-zero count is not automatically wrong — policies.read is meant to be universal — but each one has to be justified. Asserted by pgTAP suite 25 so the fifth occurrence of this defect is the last one found by accident.';

revoke all on function app.company_wide_read_grants() from public, anon;
grant execute on function app.company_wide_read_grants() to authenticated;
