# Claude Code Prompt — Phase 4: Payroll

Implement `docs/07_PAYROLL_SPECIFICATION.md` without hardcoding changeable statutory values:

- Payroll groups, periods, frequencies, currencies, rates, earnings, deductions, contributions, and effective-dated rule sets
- Restricted employee payroll master and recurring items
- Approved-source imports from attendance, leave, overtime, benefits, loans, and adjustments
- Reproducible employee snapshot and source links
- Validation and anomaly engine
- Draft, recalculate, submit, approve, lock, controlled reopen, archive, and payment status
- Payslips, bank files, journals, registers, variances, YTD, final settlement, and reconciliation
- Benefits, loans, and advances

Add RLS, audit, unit/integration/E2E tests, and parallel-run tools. Production requires approved Zimbabwe configuration and signed reconciliation.
