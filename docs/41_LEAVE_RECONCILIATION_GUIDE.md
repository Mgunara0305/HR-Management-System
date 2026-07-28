# Leave Reconciliation Guide

## Why reconciliation exists

`leave_ledger` is authoritative and append-only.
`leave_balance_projections` is a cache maintained incrementally as each
transaction posts. Reconciliation proves the two agree — and repairs the
cache if they ever do not.

## Running it

**Leave administration → Reconciliation → Run**. It calls
`public.reconcile_leave_balances(company)` which returns one row per
employee/type/year whose projected `available` differs from the ledger sum by
more than 0.001:

| Column | Meaning |
|---|---|
| `projected` | Cached available balance |
| `ledger_sum` | Signed sum of every ledger row |
| `difference` | projected − ledger_sum |

An empty result means the ledger and the cache agree — the expected state.
The function is permission-scoped: it only reports companies where you hold
`leave.admin`.

## Repairing a discrepancy

Rebuild the affected projection from the ledger:

```sql
select app.rebuild_leave_projection(
  '<employee_id>', '<leave_type_id>', '<leave_year_id>');
```

The rebuild recomputes every bucket (opening, carried forward, accrued,
adjustments, pending, taken, encashed, expired, available) from the ledger
rows alone and stamps `rebuilt_at`. It never edits the ledger.

## Correcting a wrong balance

Never edit the ledger. Post a compensating transaction:

1. **Leave administration → Adjustments → New adjustment** with the
   employee, type, kind (`manual_credit` / `manual_debit` /
   `opening_balance` / `encashment` / `termination_adjustment`), amount,
   effective date, and a mandatory reason.
2. A second administrator approves it (approving your own adjustment
   requires `leave.admin`, and the reason is recorded either way).
3. Approval posts one immutable ledger row keyed `adjust:<adjustment_id>`
   and writes an audit entry.

## Routine checks

- After every accrual run.
- Before payroll close each month.
- After any bulk import that touched leave.
- Before a leave year is closed and carried forward.

## Cross-checks worth keeping

- `leave_requests.total_chargeable` versus the sum of its chargeable
  `leave_request_days` portions.
- Approved requests each having exactly one `approved_deduction` (and
  cancelled ones exactly one `cancellation_reversal`).
- Carry-forward rows whose `expiry_date` has passed all carrying an
  `expired_ledger_id`.
