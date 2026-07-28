# Phase 4 — Payroll: Implementation Report

**Status:** complete, verified against the hosted development database
**Date:** 28 July 2026
**Migrations:** `20260728000027` – `20260728000034`
**Tests:** 236 pgTAP assertions (12 suites), 41 unit tests, 36 live HTTP checks

---

## 1. What was built

A complete payroll engine that calculates gross-to-net for a group of
companies, with an immutable audit trail from the source record (a timesheet,
an overtime approval, a loan schedule) through to the bank instruction and
the accounting journal.

The defining constraint of this phase was that **no statutory figure is
written in code**. Tax bands, contribution rates, ceilings and thresholds are
effective-dated rows in `statutory_rule_sets` and `tax_bands`, each carrying a
`source_reference` and an approver. The engine reads whatever is effective on
the period end date and records which version it used on every employee
snapshot, so a run from two years ago can be re-explained exactly.

### Database

| Migration | Contents |
|---|---|
| `…027_employee_payroll_master` | `employee_compensation` (effective-dated, history-guarded), `employee_bank_accounts`, `employee_statutory_details`, `set_employee_compensation()` |
| `…028_payroll_configuration` | Payroll groups, periods, earning and deduction types, **statutory rule sets and tax bands**, rule assignments, exchange rates, recurring items, `app.resolve_statutory_rules()`, `app.calc_statutory()`, `app.pay_round()` |
| `…029_benefits_loans` | Benefit types/plans/enrolments, loan types, `employee_loans`, repayment schedules, append-only `loan_repayments`, salary advances, `decide_employee_loan()` |
| `…030_payroll_runs` | Runs and versions, employee snapshots, earning/deduction/employer-contribution lines, source links, exceptions, approvals, payslips, bank batches, accounting journals, and the immutability triggers |
| `…031_payroll_engine` | `calculate_payroll_run()`, `transition_payroll_run()`, `generate_payslips()`, `publish_payslips()`, `generate_bank_batch()`, `generate_payroll_journal()` |
| `…032_payroll_rls_permissions` | RLS on every payroll table, `payroll.export` and `payslips.read_own` permissions, `reconcile_payroll_run()` |
| `…033_tax_band_immutability` | Triggers freezing the bands and figures of a statutory rule version once it has priced a locked or paid run |
| `…034_ytd_tax_fix` | Accumulates `ytd_tax`, which was never written (found in live UI verification) |

### Application

- `src/domains/payroll/` — server actions for the full lifecycle, compensation
  and bank maintenance, loans, and statutory rule versioning.
- `/payroll` — run list; `/payroll/[id]` — the processing workspace with
  control totals, reconciliation, exceptions, per-employee results, outputs
  and approval history.
- `/payroll/configuration` — groups, periods, earning and deduction types,
  statutory rules and bands.
- `/payroll/loans` — loan requests, decisions and repayment schedules.
- `/my/payslips` — employee self-service with a printable payslip.
- `/employees/[id]/payroll` — compensation history, bank, statutory details
  and payroll history, each independently permission-gated.

---

## 2. Calculation order

The order matters more than any individual formula, because each step changes
the base of the next.

```
1. Basic pay          prorated for part-period service and unpaid days
2. Recurring earnings  fixed amounts or percentages of basic
3. Approved overtime   (minutes ÷ 60) × (basic ÷ hourly_divisor) × rate multiplier
   → gross
4. Recurring deductions  pre-tax ones reduce taxable pay
5. Statutory rules in kind order:
      social_security (1) → pension (2) → income_tax (3) → levy (4)
   each subtracting from taxable pay when its deduction type sets reduces_taxable
6. Loan instalments due in the period
   → total deductions, net pay, employer contributions, cost to company, YTD
7. Anomaly detection
```

Step 5's ordering was a **defect found and fixed during this phase**: social
security was originally computed after taxable pay had been fixed, so income
tax was charged on an unreduced base. Correcting it moved the reference
employee's tax from 1180.00 to 1170.55 on a taxable base of 4768.50. pgTAP
suite 10 now asserts the whole chain against an independent hand calculation
recorded in the file header, and `tests/unit/payroll-math.test.ts` reproduces
the same figures in TypeScript — two independent implementations agreeing on
one answer.

---

## 3. Controls

**Immutability.** Locking a run makes its snapshots, earning lines, deduction
lines, employer contributions and source links reject every insert, update
and delete via trigger, and freezes the totals on the run itself.
Recalculating a locked run is refused.

**Separation of duties.** The person who submits a run cannot approve it. This
is enforced in the database function, not the UI, so it holds regardless of
permissions or entry point.

**Controlled reopen.** Requires `payroll.reopen` and a reason of at least ten
characters. The previous version and its totals are archived to
`payroll_run_versions` before the run returns to draft with an incremented
version number.

**Source consumption.** Overtime records are marked `locked_by_payroll` and
loan schedule rows become `paid` when the run locks, so nothing is paid
twice. Reopening releases the overtime; loan repayments, being financial
postings, stay posted.

**Reconciliation.** Five control checks tie the run totals to the underlying
lines and the headcount to the snapshots.

**Confidentiality.** Line managers have no payroll visibility at all — the
reporting hierarchy that governs leave and attendance deliberately does not
extend to pay. Employees see their own snapshot and lines **only once their
payslip is published**. Full bank account numbers appear nowhere in the UI;
the masked form is used everywhere, and the CSV export is gated on
`payroll.export` and audited.

---

## 4. Verification

| Suite | Assertions | Result |
|---|---|---|
| 01–09 (Phases 1–3 regression) | 161 | pass |
| 10 payroll calculation | 25 | pass |
| 11 payroll lifecycle | 30 | pass |
| 12 payroll security | 21 | pass |
| **Total pgTAP** | **236** | **236 pass, 0 fail** |
| Unit tests | 41 | pass |
| Live HTTP checks (Phase 4) | 36 | pass |

Defects found and fixed during the phase: the `reduces_taxable` ordering
described above; an accounting journal that did not balance because employer
contributions were debited as expense without a matching liability credit; a
loan instalment that was not deducted because the seed had already marked it
paid; year-to-date tax that was never accumulated, so every payslip would
have shown zero tax paid to date; a tax-band edit guard that could be bypassed by a `payroll.configure`
user without `payroll.read` (the guard read an RLS-gated table, so it saw
nothing to protect — moved into database triggers in migration 33); and
several test-harness errors (plan counts, an incorrect assumption about which
role holds `payroll.reopen`, and RLS INSERT raising rather than silently
filtering).

The June 2026 run was calculated **live** (not only inside rolled-back test
transactions) against the hosted development database: 32 employees, gross
35,386.00, deductions 6,943.48, net 28,442.52, employer contributions 969.32,
zero exceptions, and all five reconciliation checks tying exactly. ACA-0001's
figures match the hand calculation in the suite 10 header to the cent.

---

## 5. Before this is used to pay anyone

The seeded rates are **illustrative placeholders**, labelled as such in
`supabase/seed_phase4.sql` and on the configuration screen. They are not
Zimbabwean law and not any jurisdiction's law.

Production readiness requires: the current authorised rates entered as
effective-dated versions with source references and an approver; independent
manual calculations for a representative sample of employees; a parallel run
against the existing trusted process; full reconciliation; and written
sign-off from payroll, finance, HR and management. This is tracked as risk
**R-020** and in `docs/21_ZIMBABWE_CONFIGURATION_CHECKLIST.md`.
