# Payroll Specification

## Principles

- No hardcoded changeable statutory values
- Effective-dated configuration
- Full source traceability
- Reproducible historical results
- Separation of preparation, review, approval, and payment
- Immutable locked results
- Control totals and reconciliation

## Configuration

Company, payroll group, frequency, period calendar, currency, exchange-rate source, earning/deduction types, taxability, employer contributions, rounding, cost-centre/GL mapping, rule versions, payslip/bank templates, and approval routes.

## Inputs

Effective compensation, recurring items, approved overtime, leave/absence effects, benefits, loans, commissions, bonuses, retroactive items, and approved manual adjustments. Every input retains source record and effective period.

## Lifecycle

```mermaid
flowchart LR
    O[Open] --> I[Import and Validate]
    I --> C[Calculate Draft]
    C --> X[Review Exceptions]
    X --> R[Recalculate]
    R --> A[Submit]
    A --> L[Approve and Lock]
    L --> P[Payslips]
    L --> B[Bank File]
    L --> J[Journal]
    P --> U[Publish]
    B --> M[Record Payment]
    J --> Z[Reconcile and Archive]
```

## Employee snapshot

Preserve employee/assignment, salary/currency, rule versions, earnings, deductions, contributions, taxable bases, YTD, gross/net/cost, source links, exceptions, approvals, and lock information.

## Controls and anomalies

- Headcount and employee-count reconciliation
- Gross-to-net control
- Period variance
- Duplicate bank account/payment
- Negative net
- Missing bank/statutory details
- Inactive or terminated employee
- Duplicate earning/deduction
- Unapproved source transaction
- Unexpected zero/extreme value
- Invalid exchange rate

## Lock and reopen

A locked run is immutable. Reopening requires explicit permission, reason, approval, preserved version history, recalculation, and re-lock audit.

## Outputs

Payslips, payroll register, earnings/deductions/contributions, bank file, accounting journal, department/cost-centre reports, variance, exceptions, YTD, employee history, final settlement, and configured statutory reports.

## Production validation

1. Obtain approved current rules.
2. Enter effective-dated configuration.
3. Create representative independent manual calculations.
4. Reconcile components and totals.
5. Run parallel payroll against the trusted process.
6. Obtain payroll, finance, HR, and management sign-off.

This document intentionally omits current rates because they change and require authorised verification.
