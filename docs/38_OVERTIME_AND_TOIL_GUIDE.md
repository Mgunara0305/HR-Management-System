# Overtime and Time-off-in-Lieu Guide

## Overtime types

Configured per company: code, name, category (`normal`, `rest_day`,
`public_holiday`, `night`), `rate_reference`, `toil_convertible`,
`toil_rate`, and an optional `max_monthly_hours`.

`rate_reference` is a **configuration reference only**. Phase 3 calculates no
money. Phase 4 payroll reads it together with the approved record.

## Flow

1. Employee (with `overtime.request`), manager, or overtime administrator
   submits a request: type, date, planned minutes, reason.
2. A manager in the reporting chain (`overtime.approve`) or an overtime
   administrator decides. **Approving your own overtime is refused in SQL.**
3. Approval creates an `overtime_records` row — the payroll-ready fact —
   with an idempotency key derived from the request id, so a retried
   approval cannot create a second record.

## Payroll interface (Phase 4 contract)

```
overtime_records where status = 'approved' and not locked_by_payroll
  → employee_id, work_date, minutes, overtime_type_id (→ rate_reference)
```

When payroll consumes a record it sets `locked_by_payroll = true`. A trigger
then blocks every further update or delete, so a paid record can never be
altered retrospectively.

## Time off in lieu

Approving overtime with **convert to TOIL** posts a `credit` to
`time_off_in_lieu_ledger` instead of leaving it for cash:

```
hours credited = minutes / 60 × overtime_type.toil_rate
```

The TOIL ledger is append-only with its own idempotency keys and supports
`credit`, `debit`, `expiry`, and `reversal`. Credits carry an expiry date
(90 days by default). `public.toil_balance(employee)` returns the current
balance for the employee, their manager, or anyone with `leave.read`; it
returns null to everyone else.

Employees spend TOIL by requesting leave against the TOIL leave type, which
allows hourly requests.

## Alerts

`max_monthly_hours` on the overtime type bounds sensible approval, and the
Time reports overtime tab surfaces totals per employee and per type so
excessive overtime, unapproved patterns and repeated weekend work are
visible before payroll runs.
