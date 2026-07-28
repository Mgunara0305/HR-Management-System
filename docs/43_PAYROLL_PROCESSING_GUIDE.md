# Payroll Processing Guide

## The lifecycle

```
draft → calculated → submitted → approved → locked → paid
                                              ↑
                                    reopen (permission + reason
                                     + new version) → draft
```

Each transition is a database function that checks permission, state, and
the separation-of-duties rules. Nothing else can move a run.

## Running a payroll

1. **Create the run** — payroll group, period, run type, reference.
   Only one live regular run per period is allowed.
2. **Calculate** (`payroll.process`). The engine builds a snapshot per
   employee: basic pay prorated for part-period service and unpaid days,
   recurring allowances, approved overtime from Phase 3, then the statutory
   rules, loan instalments, and other deductions.
3. **Review exceptions.** Blockers must be resolved or explicitly
   acknowledged with a reason; warnings are advisory.
4. **Recalculate** as often as needed — recalculation replaces results, it
   never duplicates them.
5. **Check reconciliation.** Five control checks must pass: gross equals the
   sum of earnings, deductions tie, employer contributions tie, gross minus
   deductions equals net, and headcount matches snapshots.
6. **Submit** (`payroll.process`).
7. **Approve** (`payroll.approve`) — **the person who submitted cannot
   approve.** The database refuses it regardless of permissions.
8. **Lock** (`payroll.approve`). Results become immutable, overtime records
   are marked consumed, and loan repayments post.
9. **Generate outputs**: payslips → publish; bank file → export CSV;
   accounting journal.
10. **Mark paid** with the payment reference.

## Exceptions

| Code | Severity | Meaning |
|---|---|---|
| `NEGATIVE_NET` | blocker | Deductions exceed pay |
| `MISSING_BANK` | blocker | No primary bank account |
| `DUPLICATE_BANK_ACCOUNT` | blocker | Two employees share an account number |
| `TERMINATED_EMPLOYEE` | blocker | A terminated employee is in the run |
| `MISSING_TAX_NUMBER` | warning | No tax number recorded |
| `ZERO_GROSS` | warning | No earnings this period |
| `NET_VARIANCE` | warning | Net differs from last period by more than 30% |
| `JOURNAL_UNBALANCED` | warning | Generated journal does not balance |

Acknowledging a blocker requires a written reason and is audited.

## Locking and reopening

A locked run is immutable: triggers reject any insert, update or delete on
its snapshots, earnings, deductions, contributions and source links, and the
totals on the run itself cannot change.

Reopening requires the `payroll.reopen` permission **and** a reason of at
least 10 characters. It:

1. writes the current version and totals to `payroll_run_versions`,
2. releases consumed overtime records so a recalculation can pick them up,
3. returns the run to draft with an incremented version,
4. records an approval-trail entry and an audit entry.

## Outputs

- **Payslips** — generated from a locked run, then published. Publishing
  notifies each employee and is what makes the payslip visible to them.
- **Bank file** — one line per employee with net pay above zero. Full
  account numbers exist only here and in the employee bank record; the
  export needs `payroll.export` and is audited with the row count.
- **Accounting journal** — debits earnings by GL account and cost centre
  plus employer contributions; credits each deduction type, the employer
  contribution liability, and net pay control. The journal must balance; a
  warning exception is raised if it does not.

## Who can do what

| Action | Permission |
|---|---|
| View runs and results | `payroll.read` |
| Create, calculate, submit, generate payslips | `payroll.process` |
| Approve, lock, publish, mark paid, bank file, journal | `payroll.approve` |
| Reopen a locked run | `payroll.reopen` |
| Configure rates, types, groups, periods | `payroll.configure` |
| Export bank files and registers | `payroll.export` |

Line managers have **no** payroll visibility: the reporting hierarchy that
governs leave and attendance deliberately does not extend to pay.
