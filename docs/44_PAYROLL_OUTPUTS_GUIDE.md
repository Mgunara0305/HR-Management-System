# Payslips, Bank Files and Accounting Journals

All three outputs are generated **from a locked run**, so what an employee
sees, what the bank is instructed to pay, and what finance posts are all
derived from the same immutable results.

## Payslips

`generate_payslips(run_id)` creates one `payslips` row per employee snapshot
with a payslip number (`PS-<run reference>-<employee number>`) and a frozen
JSON document containing the employer and employee details, every earning
and deduction line, employer contributions, the net figure and year-to-date
totals. Regenerating replaces unpublished payslips; published ones are never
silently overwritten.

`publish_payslips(run_id)` sets `published_at` and notifies each employee.
**Publishing is the gate for employee visibility** — the RLS policy on
`payroll_employee_snapshots`, `payroll_earnings` and `payroll_deductions`
admits an employee to their own rows only when a published payslip exists
for that run. An unpublished draft is invisible to the person it concerns.

Employees read their payslips at `/my/payslips`. They can view any published
payslip and download it. They cannot see anyone else's, and they cannot see
the run it came from.

## Bank payment files

`generate_bank_batch(run_id)` creates a `bank_payment_batches` row and one
`bank_payment_items` row per employee with net pay above zero, carrying the
account name, account number, branch code and amount. The batch stores
`item_count` and `total_amount`, which must equal the run's `total_net` —
pgTAP suite 11 asserts exactly that.

Exporting the CSV requires `payroll.export`. The export is audited with the
batch id and row count. **This file contains full account numbers**: it is
the only place in the system where they leave the database, the UI never
renders them, and every payroll screen shows the masked form instead.

Employees with no primary bank account raise a `MISSING_BANK` blocker during
calculation, and two employees sharing an account number raise
`DUPLICATE_BANK_ACCOUNT` — both must be resolved before submission.

## Accounting journals

`generate_payroll_journal(run_id)` builds a balanced double entry:

| Side | Lines |
|---|---|
| Debit | Each earning type's GL account, grouped by cost centre |
| Debit | Employer contributions (employer cost) |
| Credit | Each deduction type's GL account (statutory and other liabilities) |
| Credit | Employer contribution payable (the liability matching the expense) |
| Credit | Net pay control |

The employer-contribution credit exists because the employer's share is both
an expense and a liability until it is remitted; without it the journal does
not balance. Totals are stored on `accounting_journals` and a
`JOURNAL_UNBALANCED` warning exception is raised if debits and credits
differ by more than a cent.

GL accounts come from `earning_types.gl_account` and
`deduction_types.gl_account`, with the control and liability accounts held
in system settings. Configure them before the first production run;
unmapped types post to the default account and will need reclassification.

## Reconciliation

`reconcile_payroll_run(run_id)` returns five checks:

| Check | Assertion |
|---|---|
| `gross_vs_earnings` | Run gross equals the sum of all earning lines |
| `deductions_tie` | Run deductions equal the sum of all deduction lines |
| `employer_contributions_tie` | Run employer total equals the sum of contribution lines |
| `net_identity` | Gross minus deductions equals net |
| `headcount` | The run's employee count equals the number of snapshots |

The workspace shows this as a table with an OK/FAIL badge per row. Run it
before submitting and again after locking; a failure means the results are
internally inconsistent and the run must be recalculated, not approved.
