# Leave, Attendance, Absence, Shift, and Overtime Rules

## Default leave policy

- Leave year: January 1 to December 31.
- Eligible employees accrue 2.5 days per completed eligible month.
- Twelve eligible months produce 30 days.
- Default posting time: end of the completed calendar month.
- Accrual must use a unique idempotency key for employee, leave type, policy version, and month.
- Joiner, leaver, probation, unpaid leave, suspension, maternity, and other eligibility treatment must be configurable.

## Balance presentation

Show opening, carry-forward, accrued, manual credits/debits, pending reservation, approved/taken, encashment, expiry, reversals, available, and projected year-end balance.

The ledger is authoritative.

## Chargeable-day calculation

For every requested date:

1. Resolve effective working calendar and shift.
2. Determine whether it is a working day.
3. Apply weekend and public-holiday rules.
4. Apply shutdown and special-working-day rules.
5. Apply half-day or hourly duration.
6. Exclude non-chargeable dates.
7. Store the calculation breakdown.

Cross-year requests must allocate charge lines to the appropriate leave years and policy versions.

## Leave lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Submitted
    Submitted --> PendingApproval
    PendingApproval --> Returned
    Returned --> Submitted
    PendingApproval --> Rejected
    PendingApproval --> Approved
    Approved --> Taken
    Approved --> CancellationRequested
    CancellationRequested --> Approved: cancellation rejected
    CancellationRequested --> Cancelled: cancellation approved
    Rejected --> [*]
    Cancelled --> [*]
    Taken --> [*]
```

## Ledger behaviour

- Submission: create a pending reservation when policy requires it.
- Rejection: release the reservation.
- Approval: release reservation and post exactly one deduction atomically.
- Cancellation before approval: release reservation.
- Approved cancellation after approval: post exactly one reversal.
- Date edits: recalculate and adjust reservation transactionally.

## Validation

- No overlapping leave.
- No conflicting shift/attendance assignment.
- Sufficient balance unless negative leave is allowed.
- Required notice and supporting documents.
- Employee eligibility.
- Maximum duration and annual limits.
- Blackout and staffing rules.
- Valid approval route.
- Dates within employment unless policy permits otherwise.

## Absence management

Record expected schedule, absence duration, reason/category, employee explanation, evidence, manager review, HR review, authorised/unauthorised outcome, payroll-impact decision, disciplinary referral where approved, return date, and return-to-work information.

The system must not automatically discipline or deduct pay solely from an attendance exception. Human review and configured approval are required.

## Attendance calculations

- Scheduled minutes: shift working time less planned unpaid breaks.
- Worked minutes: valid intervals less actual unpaid breaks.
- Late minutes: time after allowed start/grace.
- Early departure: time before allowed end.
- Missing events create exceptions rather than invented times.
- Overtime is payable only when configured rules and approvals are satisfied.

## Shift configuration

Start/end, breaks, grace, overnight shifts, rotations, rest periods, weekly limits, consecutive-day limits, allowances, overtime thresholds, holidays, and rest-day treatment must be configurable and legally validated.

## Critical tests

1. One 2.5-day accrual per eligible month.
2. Re-running the job does not duplicate.
3. Twelve months total 30 under default policy.
4. Joiner/leaver proration.
5. Pending reservation.
6. Rejection release.
7. Approval deduction once.
8. Cancellation reversal once.
9. Weekend/holiday rules.
10. Half-day/hourly rules.
11. Cross-year allocation.
12. Carry-forward and expiry.
13. Manual adjustment permission, reason, and audit.
14. Concurrent approvals cannot double-post.
15. Ledger and cached balance reconciliation.
