# Database Blueprint

## Modelling rules

- UUID primary keys
- Created/updated timestamps and actor references
- Effective dates for assignments, compensation, policies, and rule versions
- Foreign keys, check constraints, unique constraints, and indexes
- Clear workflow/status values
- Soft archive for normal lifecycle records
- Append-only leave, payroll-posting, and audit records
- Company/scope fields on relevant entities
- Overlap prevention for current effective-dated records

## Core model

```mermaid
erDiagram
    ORGANISATION ||--o{ COMPANY : contains
    COMPANY ||--o{ DEPARTMENT : has
    DEPARTMENT ||--o{ POSITION : contains
    EMPLOYEE ||--o{ EMPLOYEE_ASSIGNMENT : has
    POSITION ||--o{ EMPLOYEE_ASSIGNMENT : fills
    EMPLOYEE ||--o{ EMPLOYEE_CONTRACT : has
    EMPLOYEE ||--o{ COMPENSATION_RECORD : has
    EMPLOYEE ||--o{ LEAVE_REQUEST : submits
    EMPLOYEE ||--o{ LEAVE_LEDGER : owns
    EMPLOYEE ||--o{ ATTENDANCE_RECORD : has
    PAYROLL_RUN ||--o{ PAYROLL_EMPLOYEE_SNAPSHOT : contains
    EMPLOYEE ||--o{ PERFORMANCE_REVIEW : receives
    EMPLOYEE ||--o{ DOCUMENT : owns
```

## Leave ledger

Recommended transaction types:

- `OPENING_BALANCE`
- `ACCRUAL`
- `CARRY_FORWARD`
- `MANUAL_CREDIT`
- `MANUAL_DEBIT`
- `PENDING_RESERVATION`
- `PENDING_RELEASE`
- `APPROVED_DEDUCTION`
- `CANCELLATION_REVERSAL`
- `ENCASHMENT`
- `EXPIRY`
- `CORRECTION`

Every transaction stores employee, leave type, policy version, leave year, transaction/effective date, amount, source record, idempotency key, reason, approver, and audit reference.

```text
available balance = posted credits - posted debits - active pending reservations
```

A cached balance may exist for speed only if a reconciliation process can prove it equals the ledger.

## Payroll snapshot

Historical payroll must preserve:

- Period and run/version
- Employee and assignment snapshot
- Salary and currency
- Rule versions
- Earnings, deductions, and employer contributions
- Taxable bases and YTD values
- Gross, net, and cost
- Source links
- Exceptions and approvals
- Payslip, bank batch, and journal metadata

Later master-data changes must not rewrite historical payroll.

## Effective-dated records

Use `effective_from` and `effective_to` for assignments, contracts, compensation, reporting lines, leave policies, payroll groups, tax/statutory rules, benefits, bank validity where required, and working calendars. Prevent unintended overlaps using constraints or guarded transactions.

## Data classifications

- Internal: announcements and non-sensitive references
- Confidential HR: employee master, contracts, attendance, performance
- Restricted financial: salary, bank, payroll, loans
- Highly restricted: medical, grievance, discipline, whistleblower identity
- Security restricted: roles, access, audit, sessions, integration secrets

Classification determines RLS, field masking, storage, export, AI, and audit behaviour.

## Analytics views

Create approved views for current assignment, headcount, employee movement, attendance status, leave reconciliation, contract/probation expiry, payroll comparison, performance trend, training compliance, asset clearance, onboarding, and offboarding. Materialised views must show refresh freshness.

## Migration order

1. Organisation and references
2. Profiles, roles, permissions, and scopes
3. Employees, contracts, assignments, compensation
4. Documents and audit
5. Workflow and notifications
6. Leave and calendars
7. Attendance, shifts, overtime
8. Payroll, benefits, loans
9. Talent modules
10. Relations, safety, assets, expenses
11. Engagement, succession, offboarding, helpdesk
12. Reporting and AI

Test migrations from a clean database and from the previous supported schema state.
