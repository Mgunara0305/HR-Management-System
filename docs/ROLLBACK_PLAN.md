# Rollback plan

What to do when a release is wrong, and — more importantly — **which parts
cannot be rolled back at all**.

---

## 1. The asymmetry

The application rolls back in a minute. The database does not.

| Layer | Reversible? | How |
|---|---|---|
| Application code | Yes, minutes | Redeploy the previous build |
| Configuration | Yes | Restore the previous environment values |
| Additive migration (new table, column, index, function) | Yes, cheaply | The old code ignores it |
| Destructive migration (drop, rename, type change) | **No** | Only a restore, losing everything since |
| Data written by the new release | **No** | Rows are rows |
| A payroll run approved and locked | **No** | Reversal entries, not deletion |
| Bank file sent | **No** | The money has gone |
| A retention purge executed | **No** | The archive holds a copy; the record does not come back |
| An email or notification sent | **No** | |

**Everything in the second half of that table is why the release checklist
front-loads the irreversible steps behind gates and second approvers.**

---

## 2. Deciding

Roll back when the release has broken something people depend on and the fix is
not obvious within thirty minutes.

Do **not** roll back reflexively when:

- The migration was destructive. Rolling back the code leaves the new schema
  with old code against it, which is usually worse than the bug. Fix forward.
- Payroll has been approved under the new release. Roll the code back and the
  figures no longer reconcile with the engine that produced them.
- The problem is a *designed* refusal. An uncommissioned statutory rate
  blocking a payroll run is the system working; rolling back does not help and
  removes the guard.

---

## 3. Rolling back the application

1. Redeploy the previous build.
2. Confirm sign-in, the dashboard and one payroll read.
3. **Check the background jobs.** They fail silently, and a rollback that
   reverts a grant migration will stop them. Look for a successful `job_runs`
   entry after the rollback, not just an absence of errors.
4. Confirm `node scripts/security-review.mjs` reports no critical or high — a
   rollback can restore an old grant state.

---

## 4. Rolling back a migration

There is no `down` migration in this project, deliberately. A `down` script is
written when the schema is fresh in mind and run when it is not, against data
that did not exist when it was written.

For an **additive** migration: leave it. An unused column costs nothing and the
old code does not see it.

For a **destructive** one: it must not have been deployed without a rehearsal
against a restored copy. If it was, the only route is a restore, and
`BACKUP_RESTORE_DRILL.md` is the procedure — with the data written since the
restore point lost.

This is why the release checklist requires the rehearsal
(`node scripts/rehearse-migrations.mjs`) to reconcile all nine inventories with
zero drift before anything ships.

---

## 5. Rolling back a payroll run

Never by deletion. The commissioning apparatus and the audit trail both assume
runs are append-only.

| State | What to do |
|---|---|
| Calculated, not approved | Recalculate. Nothing has left the system. |
| Approved, not locked | Transition back if the state machine allows; otherwise correct in the next period. |
| Locked, payslips unpublished | Correct in the next period with an adjustment line. |
| Payslips published | As above, and tell the affected employees before they notice. |
| Bank file sent | Recovery is manual and involves the bank. The payroll authority leads, not engineering. |

---

## 6. After any rollback

- [ ] Record what was rolled back, when, by whom, and why
- [ ] Confirm the background jobs are running
- [ ] Run the pgTAP suite against production if the rollback touched the schema
- [ ] Run the security review
- [ ] Write down what would have caught this before deployment, and add it

The last line is the only part that makes the next rollback less likely.
