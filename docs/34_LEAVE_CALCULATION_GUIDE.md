# Leave Calculation Guide

## The ledger is the only truth

Balances are never stored as a single editable number. Every movement is an
immutable row in `leave_ledger` with a signed amount. The displayed balance
is a cached projection (`leave_balance_projections`) that can be rebuilt
from the ledger at any time.

| Bucket | Fed by transaction types |
|---|---|
| Opening | `opening_balance`, `import_adjustment` |
| Carried forward | `carry_forward` |
| Accrued | `accrual`, `annual_entitlement`, `toil_credit` |
| Adjustments | `manual_credit`, `manual_debit`, `adjustment_reversal`, `termination_adjustment` |
| Pending | `pending_reservation` (−), `reservation_release` (+) |
| Taken | `approved_deduction` (−), `cancellation_reversal` (+) |
| Encashed | `encashment` |
| Expired | `carry_forward_expiry`, `expiry` |
| **Available** | the signed sum of everything above |

## Monthly accrual

`run_leave_accrual(period)` walks active employees × ledger-backed leave
types, resolves the policy rule that applied at month end, and posts one
`accrual` transaction per employee/type/rule/month.

- Default rule: **2.5 days per completed eligible month → 30 days a year.**
- Idempotency key: `accrual:<employee>:<type>:<rule>:<YYYY-MM>`. Re-running
  is safe and reports `processed: 0`.
- Only completed months accrue; the function refuses a month that has not
  ended.
- Skipped when: hired after month end, service requirement unmet, on
  probation with `accrue_during_probation = false`, suspended with
  `accrue_during_suspension = false`, or the maximum balance is reached
  (a partial top-up is posted instead).

### Partial months (joiners)

`partial_month_treatment` decides the hire month:

| Setting | Result for a 15 August hire |
|---|---|
| `none` (default) | 0 for August; accrual starts in September |
| `half` | 1.25 |
| `full` | 2.50 |
| `pro_rata_days` | 2.5 × 17/31 ≈ 1.37 |

Leavers are handled by a `termination_adjustment` posted during offboarding.

## Chargeable days

`calc_leave_days(employee, type, start, end, start_half, end_half)` returns
one row per date with `portion`, `chargeable`, and an `exclusion_reason`.
The order of decisions per date:

1. Working day from the effective calendar (employee assignment → employee
   default → company default; Monday–Friday when none is configured).
2. Special working / non-working day overrides.
3. Public holidays — excluded unless `count_public_holidays`.
4. Shutdown periods — excluded unless `count_shutdown_days`.
5. Weekends — charged only when `count_weekends`.
6. Half-day portions: `pm` on the first date, `am` on the last.

Hourly leave converts at `config.hours_per_day` (default 8).

## Request lifecycle and the ledger

| Event | Ledger effect |
|---|---|
| Submit | `pending_reservation` (−total) when `reserve_on_pending` |
| Return for correction | `reservation_release` (+total) |
| Reject | `reservation_release` (+total) |
| Approve | `reservation_release` (+total) **and** `approved_deduction` (−total) |
| Cancel before approval | `reservation_release` (+total) |
| Approved cancellation | `cancellation_reversal` (+total) |

Every posting uses a request-scoped idempotency key, so a retried approval
cannot deduct twice.

## Cross-year requests

Charge lines are stamped with the leave year of each individual date, so a
request spanning 31 December allocates days to the correct years and to the
policy rule in force on each date.
