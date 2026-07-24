# Indexing and Reporting Plan

## Common index dimensions

- `company_id`
- `employee_id`
- `department_id`
- `manager_employee_id`
- status
- effective date range
- payroll period
- leave year and leave type
- attendance date
- workflow assignee and status
- document owner/category/expiry
- created timestamp

Use composite indexes based on actual query order. Index foreign keys used in joins. Use partial indexes for active/current records and unique indexes for idempotency keys. Prevent effective-date overlap with exclusion constraints or guarded functions.

## Search

Use permission-filtered search. Consider PostgreSQL full-text or trigram indexes for employee names, employee numbers, positions, departments, candidates, documents, and tickets. Never build search indexes that bypass RLS or expose restricted text.

## Reporting strategy

- Operational pages query normalised tables with server pagination.
- Dashboards use approved views or aggregation functions.
- Expensive historical reports may use materialised views.
- Every materialised view exposes refresh time.
- Restricted fields must be excluded at the function/view boundary.

## Query review before production

Capture and review query plans for employee directory, organisation chart, monthly attendance, leave balance/ledger, payroll register/variance, performance trend, global search, and executive dashboard. Define slow-query alerts and remediation.
