# Employee Import Guide

Bulk-loading employee data from CSV or Excel, safely. Requires the
`employees.import` permission (Group HR Director/Administrator and Company
HR Manager by default) and applies to the active company only.

## What can be imported

| Kind | Target | Key |
|---|---|---|
| Employees (master) | employees + identity + assignment + contract + hire history | — |
| Qualifications | employee_qualifications | `employee_number` |
| Skills | skills + employee_skills | `employee_number` |
| Dependants | dependants | `employee_number` |

Download the matching template from **People → Imports → New import** (or
`/employees/imports/templates/<kind>`); templates contain the exact headers
plus one fictional example row.

## The import flow

1. **Upload** — choose the kind and a `.csv` or `.xlsx` file (max 2 000
   rows). Parsing happens on the server; the file itself is not stored.
2. **Map columns** — exact header matches are pre-mapped; adjust as needed.
3. **Validate** — every row is checked: required fields, enumerations,
   date normalisation (`YYYY-MM-DD` or `DD/MM/YYYY`), department/branch
   codes resolved against the company, email format, and duplicates.
4. **Fix errors if any** — invalid rows are listed with row numbers and an
   error CSV can be downloaded. **A file with any invalid row cannot be
   committed** — nothing is imported silently or partially by design.
5. **Commit** — each employee row is created as a draft and finalised
   through the same atomic database function the wizard uses
   (`finalize_employee`): the employee number is allocated from the
   company sequence and the `hired` history entry is written in the same
   transaction.
6. **Summary** — the job records totals, and one audit entry
   (`employees.imported`) captures the count.

## Duplicate handling

Validation flags a row when any of these match an existing employee (or an
earlier row in the same file): **national ID, personal email, phone,
name + date of birth** (via the same detector the wizard uses). Duplicates
are **never merged automatically** — the error names the matched employee
number(s) so an authorised HR user can decide (fix the file, or accept a
legitimate rehire by clearing the conflicting value and handling the rehire
through the wizard).

## Failure semantics

If the database rejects a row mid-commit (rare — validation runs first),
that row is marked invalid with the database error, the job is marked
`failed`, and the summary reports imported-vs-failed counts honestly.
Already-imported rows keep their `employee_id` link, and re-running commit
skips them — re-runs cannot double-import.

## After importing

- Imported employees appear in the directory immediately (RLS-scoped).
- Opening balances for leave arrive with Phase 3 imports; payroll inputs
  with Phase 4.
- Spot-check a few profiles and the dashboard counts; every import row
  keeps its raw source values on the job for traceability.
