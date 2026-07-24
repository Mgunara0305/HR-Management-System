# User Acceptance Testing Scripts

Record tester, environment, date, test data, result, evidence, defects, and sign-off.

## UAT-01 — Employee creation

Create an employee with contract, assignment, manager, leave group, payroll group, and required documents. Verify search, history, permission masking, and audit.

## UAT-02 — Leave lifecycle

Confirm opening/accrued balance, submit leave, verify chargeable-day breakdown, approve, confirm one deduction, cancel, approve cancellation, and confirm one reversal.

## UAT-03 — Attendance and absence

Create a roster, record missing attendance, submit employee explanation and evidence, review as manager/HR, authorise or reject, and verify payroll-impact decision.

## UAT-04 — Payroll

Open a period, import approved sources, calculate, review anomalies, correct, approve, lock, generate payslip/bank/journal, publish, and reconcile totals.

## UAT-05 — Performance

Create goals and weights, complete self and manager review, attach evidence, calibrate, finalise, and verify calculation explanation and permissions.

## UAT-06 — Recruitment to onboarding

Create requisition/vacancy, add candidate, interview/score, approve offer, convert to employee, and complete onboarding tasks.

## UAT-07 — Restricted case

Create a disciplinary or grievance case. Verify unauthorised users cannot search, open, export, or retrieve it through AI.

## UAT-08 — Offboarding

Start exit, calculate leave/final-pay inputs, return assets, complete department clearances, remove access, generate exit documents, and archive employee.

## UAT-09 — AI absence query

Ask which employees were absent in a specific month. Verify dates, scope, reasons, method, evidence links, freshness, and denial outside scope.

## UAT-10 — AI performance query

Ask who performed best in three months. Verify configured weights, evidence, missing-data warnings, ties, and no automatic promotion action.

## UAT-11 — Cross-company security

As a user scoped to Company A, attempt to access Company B through UI, URL, API, export, storage, reports, and AI. Every attempt must be denied or return no data.

## UAT-12 — Backup restoration

Restore the approved backup to an isolated environment and verify employees, leave ledger, payroll snapshots, documents, RLS, and audit.
