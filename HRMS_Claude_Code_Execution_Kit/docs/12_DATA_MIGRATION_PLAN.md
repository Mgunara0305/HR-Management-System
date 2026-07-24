# Data Migration Plan

## Objective

Move trusted HR information into the system without losing history, creating duplicate employees, exposing confidential data, or corrupting leave/payroll balances.

## Source inventory

List employee spreadsheets, leave trackers, attendance registers, payroll files, document folders, recruitment records, reviews, training, assets, loans, benefits, and onboarding/offboarding sources. Record owner, date range, completeness, confidentiality, format, and whether the source is authoritative.

## Stages

1. Inventory and classify sources.
2. Define field mapping and transformation.
3. Profile and clean invalid/duplicate values.
4. Load organisation and references.
5. Load employees, assignments, contracts, and status.
6. Load restricted compensation, bank, and statutory details.
7. Load leave opening balances or full history.
8. Load attendance and payroll history where approved.
9. Load documents and metadata.
10. Load talent, assets, loans, benefits, and lifecycle history.
11. Reconcile counts, balances, totals, and samples.
12. Obtain data-owner sign-off.
13. Freeze or control changes and migrate deltas.
14. Cut over and retain the approved read-only archive.

## Import workflow

Upload, choose template, map columns, preview, validate, detect duplicates, download error file, correct, confirm, import transactionally, audit, and show reconciliation summary.

## Duplicate detection

Use employee number, national ID, passport, personal/work email, phone, bank account, and name/date-of-birth combinations. Do not automatically merge high-risk potential duplicates.

## Leave

Choose opening-balance cutover with signed reconciliation or full ledger migration with source references. Every opening transaction requires employee, leave type, year, units, date, source, approval, and reason.

## Payroll

Load historical payroll as immutable snapshots or approved summaries. Do not recalculate history using current rules.

## Reconciliation

Employee counts by company/status, active assignments, salary totals, bank completeness, leave balances/liability, payroll period totals, loan balances, assets, and documents.

## Security

Limit migration access, encrypt transfers, avoid unsecured email, remove temporary files safely, and audit imports and corrections.
