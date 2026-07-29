-- =============================================================================
-- Phase 7 / Migration 71: an approved settlement's components are frozen too
-- =============================================================================
--
-- `app.guard_approved_settlement` refused changes to `gross_payable`,
-- `total_deductions` and `net_payable`. But those three are derived by
-- `app.compute_final_settlement`, and BEFORE triggers fire in name order:
-- `trg_final_settlements_approved` runs before `trg_final_settlements_compute`.
--
-- So when someone edited a component — the notice payment, say — the guard
-- compared totals that had not yet been recalculated, saw no change, and
-- allowed it. The compute trigger then quietly moved the net payable on an
-- approved settlement. Found by pgTAP suite 24.
--
-- The fix is to freeze the components, which is what actually needed
-- protecting: the totals are only ever their sum.

create or replace function app.guard_approved_settlement()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if old.status not in ('approved', 'paid') then
    return new;
  end if;

  -- Recording the payment itself is the one thing that may still change.
  if new.outstanding_salary is distinct from old.outstanding_salary
     or new.leave_days_paid   is distinct from old.leave_days_paid
     or new.leave_payment     is distinct from old.leave_payment
     or new.notice_payment    is distinct from old.notice_payment
     or new.severance_payment is distinct from old.severance_payment
     or new.other_payments    is distinct from old.other_payments
     or new.loan_recovery     is distinct from old.loan_recovery
     or new.advance_recovery  is distinct from old.advance_recovery
     or new.asset_recovery    is distinct from old.asset_recovery
     or new.other_deductions  is distinct from old.other_deductions
     or new.currency_code     is distinct from old.currency_code
     or new.gross_payable     is distinct from old.gross_payable
     or new.total_deductions  is distinct from old.total_deductions
     or new.net_payable       is distinct from old.net_payable then
    raise exception 'This settlement has been approved — record a correction rather than changing its figures.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function app.guard_approved_settlement() is
  'Freezes every component and total of an approved settlement. Guards the components rather than only the derived totals, because the compute trigger runs after this one.';
