# Reporting and Analytics Specification

## Metric governance

Every KPI needs a name, owner, business definition, formula, included/excluded statuses, date basis, organisational scope, refresh frequency, and data-quality conditions. Do not implement conflicting formulas under the same metric name.

## Core definitions

- **Headcount:** Active employee assignments at a specified date under the approved status policy.
- **Turnover:** Approved exits divided by the approved average-headcount denominator; show numerator, denominator, and voluntary/involuntary breakdown.
- **Attendance rate:** Approved attended scheduled time divided by scheduled working time, excluding configured non-working categories.
- **Absenteeism rate:** Approved absent scheduled time divided by scheduled working time using configured reason categories.
- **Leave liability:** Eligible unused leave multiplied by the approved compensation basis.
- **Performance score:** Weighted approved template score supported by evidence, not an opaque AI score.

## Dashboards

### Executive

Headcount, hires, exits, turnover, workforce cost, payroll trend, attendance, absenteeism, overtime, leave liability, performance distribution, training, vacancies, contract risk, and company comparison.

### HR

Pending approvals, unexplained absence, missing documents, contract/probation/review expiry, onboarding/offboarding, recruitment, cases, training compliance, tickets, and data-quality problems.

### Payroll

Period status, employee count, gross/net/employer cost, variance, exceptions, missing details, negative net, duplicates, and unapproved inputs.

### Manager

Direct reports, present/absent/on leave, late staff, approvals, team performance, overtime, upcoming leave, probation, contracts, and training.

### Employee

Leave, attendance, payslips, goals, reviews, training, assets, documents, announcements, and tickets.

## Report catalogue

- Employee master, movement, headcount, vacancies, demographics, and service
- Contracts and probation
- Leave balances, ledger, liability, ageing, usage, and clashes
- Attendance, absence, lateness, overtime, reasons, and days lost
- Payroll register, variance, earnings, deductions, contributions, bank, journals, YTD, and final settlement
- Benefits, loans, advances
- Recruitment funnel, time, cost, source
- Onboarding and offboarding
- Performance, goals, distribution, evidence, and improvement plans
- Training, skills gaps, certificates, cost, and completion
- Discipline, grievances, and safety under restricted permissions
- Assets, loss/damage, and clearance
- Travel and expenses
- Documents and policy acknowledgement
- Helpdesk and engagement
- Succession and retention risk
- Data quality

## Reporting controls

Permission-filtered sources, server-side filters, saved views, scheduled delivery, PDF/Excel/CSV/print, explicit export columns, sensitive-data warning, export audit, generation timestamp, filters used, freshness, and reconciliation totals.

## Data-quality dashboard

Track missing or invalid employee numbers, assignments, managers, contract dates, bank details, statutory identifiers, leave policies, payroll groups, calendars, required documents, duplicate identities/accounts, and unreconciled leave/payroll balances.
