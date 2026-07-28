-- =============================================================================
-- Phase 5 / Migration 44: a manager's performance authority comes from the
-- reporting line, not from a company-wide permission
-- =============================================================================
--
-- Migration 8 granted `performance.read` and `performance.manage` to the
-- `line_manager` and `department_manager` roles. At the time those permission
-- keys had no tables behind them, so the grant was inert and reasonable.
--
-- Phase 5 gave them meaning. The Phase 5 policies treat
-- `has_permission_in_company('performance.read'|'performance.manage', …)` as
-- company-wide visibility, because that is what HR needs. Combined with the
-- inherited grant, every line manager could read every employee's goals,
-- evidence, reviews, scores and improvement plans across their whole company —
-- including people they have no relationship with, and including sensitive
-- improvement plans.
--
-- The fix is to remove the company-wide grant rather than to weaken the policy.
-- A manager already reaches their own reports through `app.is_manager_of`,
-- which every Phase 5 policy honours, so nothing they legitimately need is
-- lost. This mirrors the Phase 3 correction in migration 26, where manager
-- scope was similarly narrowed from "the company" to "their reports".

delete from public.role_permissions rp
using public.roles r, public.permissions p
where rp.role_id = r.id
  and rp.permission_id = p.id
  and r.key in ('line_manager','department_manager','supervisor')
  and p.key in ('performance.read','performance.manage');

-- What a manager actually needs: their own record, and their reports via the
-- hierarchy checks already present in the policies.
select app.grant_role_permissions('line_manager', array['performance.read_own']);
select app.grant_role_permissions('department_manager', array['performance.read_own']);
select app.grant_role_permissions('supervisor', array['performance.read_own']);

-- Improvement plans deserve saying out loud: the policy admits the employee,
-- their manager (via app.is_manager_of) and performance.manage holders. After
-- this change a line manager sees only their own reports' plans.
comment on table public.improvement_plans is
  'Performance improvement plans. Visible to the employee, their line manager, and holders of performance.manage. Managers reach only their own reports (migration 44).';

comment on table public.performance_reviews is
  'Performance reviews. An employee sees their own only once the review has been shared. Managers reach only their own reports; company-wide visibility requires performance.read or performance.manage, which is an HR-level grant (migration 44).';
