-- =============================================================================
-- Phase 7 / Migration 72: seeing your own claim is not the same permission as
-- seeing everybody's
-- =============================================================================
--
-- Migration 70 granted `expenses.claim` and `expenses.read` together to every
-- ordinary role, on the reasoning that anyone who can submit a claim should be
-- able to look at it.
--
-- But the row level security policy treats `expenses.read` as company-wide
-- sight, so that grant let an ordinary employee — and the IT administrator —
-- read every expense claim in the company: what colleagues spent, where they
-- travelled, and when. Found by the Phase 7 live harness.
--
-- Seeing your own claim needs no permission at all: the policy already admits
-- `app.is_own_employee`, and a manager reaches their reports through
-- `app.is_manager_of`. `expenses.read` is therefore what it always should have
-- been — the company-wide view, for the people who administer expenses.
--
-- Note the deliberate contrast with `assets.read`, which stays broad. An asset
-- register says who holds which laptop, which is operationally useful and
-- mildly sensitive. An expense claim says where somebody stayed and what they
-- spent, which is neither.

delete from public.role_permissions rp
using public.roles r, public.permissions p
where rp.role_id = r.id
  and rp.permission_id = p.id
  and p.key = 'expenses.read'
  and r.key in (
    'employee','viewer','supervisor','line_manager','department_manager',
    'executive','it_admin','recruitment_officer','training_officer',
    'safety_officer','payroll_officer','payroll_manager','hr_officer'
  );

-- Everyone keeps the ability to submit and follow their own claims.
do $$
declare v_role text;
begin
  foreach v_role in array array[
    'employee','line_manager','department_manager','supervisor','executive',
    'hr_officer','recruitment_officer','training_officer','safety_officer',
    'payroll_officer','payroll_manager','finance_officer','finance_manager',
    'it_admin'
  ] loop
    perform app.grant_role_permissions(v_role, array['expenses.claim']);
  end loop;
end $$;

comment on table public.expense_claims is
  'Expense claims. Visible to the claimant, their line manager, and holders of expenses.read or expenses.manage — which are administrative grants, not something every employee holds (migration 72).';
