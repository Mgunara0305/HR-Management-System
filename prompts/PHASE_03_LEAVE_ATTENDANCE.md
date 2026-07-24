# Claude Code Prompt — Phase 3: Leave and Attendance

Implement `docs/06_LEAVE_ATTENDANCE_RULES.md` exactly:

- Working calendars, public holidays, shifts, and special days
- Leave types, policies, versions, assignments, and immutable ledger
- Default 2.5-day monthly accrual, January to December
- Idempotent accrual jobs and job-run ledger
- Proration, carry-forward, expiry, encashment, negative and eligibility configuration
- Charge calculation, overlap/staffing validation, pending reservation, approval deduction, rejection release, cancellation reversal, notifications, and calendars
- Attendance sources, raw events, daily records, breaks, exceptions, corrections, absence explanation/review, payroll-impact decision
- Shift patterns, rosters, swaps, overtime, rest/understaffing alerts
- Reports and reconciliation

Add concurrency tests and all critical leave tests. Do not complete while ledger and cached balances can disagree undetected.
