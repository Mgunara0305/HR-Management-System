# Support and escalation

Who is called when payroll fails on the 25th, and **what they are authorised to
do when they answer**.

The second half is the part usually missing. An escalation matrix that names
people but not their authority produces a chain of five calls in which nobody
can decide anything.

---

## 1. Severity, defined by consequence

Not by how loud the reporter is.

| | Definition | Response | Resolution target |
|---|---|---|---|
| **S1** | People will not be paid correctly or on time, or confidential data has been exposed | 30 minutes, any hour | 4 hours |
| **S2** | A core function is unavailable — sign-in, leave approval, attendance capture | 2 hours, working hours | 1 working day |
| **S3** | A function is degraded or wrong for some users | 1 working day | 5 working days |
| **S4** | Cosmetic, or a request for change | Acknowledge in 2 days | Next release |

**Anything touching payroll in the five working days before a pay date is S1**,
regardless of how it would otherwise be graded. There is no time to be wrong
about severity in that window.

**Any suspected exposure of medical, disciplinary, grievance or whistleblowing
content is S1**, including "I think I saw someone else's record". A false alarm
costs an hour; the alternative costs a person's trust in the grievance channel.

---

## 2. The matrix

To be completed before go-live. Every row needs a name — "the HR team" is not a
name and cannot be telephoned at 03:00.

| Tier | Name | Role | Hours | Contact | Authorised to |
|---|---|---|---|---|---|
| First line | | | | | Reset a password, unlock an account, answer a how-do-I |
| Application on-call | | | | | Roll back a deployment, re-trigger a job, restart the app |
| Database on-call | | | | | Restore from backup, kill a query, change a grant |
| Payroll authority | | | | | **Decide to delay a pay run.** Nobody else may. |
| HR director | | | | | Decide on a data exposure, authorise a disclosure |
| Data protection contact | | | | | Decide whether a breach is notifiable |
| Vendor — Supabase | | support plan tier | | | |

### Authority that must be explicit

| Decision | Who alone may make it |
|---|---|
| Delay a payroll payment date | Payroll authority |
| Approve a payroll run | Named approver, never the preparer |
| Restore production from backup | Database on-call, with HR director informed |
| Disable a user's access immediately | IT administrator or HR director |
| Declare a data breach notifiable | Data protection contact |
| Deploy outside a release window | Application on-call, with a reason recorded |

---

## 3. Payroll-specific escalation

Payroll has a deadline that does not move, so it gets its own path.

**If a run cannot be calculated:** check whether the block is a *designed*
refusal before escalating. Uncommissioned statutory rates block finalisation by
trigger, and that is the system working. `node scripts/run-sql.mjs
supabase/checks/readiness.sql` names which.

**If a run is calculated but wrong:** do not approve it. A locked run is much
harder to correct than an unlocked one. Escalate to the payroll authority with
the variance.

**If the pay date is at risk:** the payroll authority decides between paying
late and paying an estimate. That is a business decision with legal
consequences and it is not engineering's to make.

**Never** bypass the commissioning gates to make a deadline. They exist because
paying people against an unverified tax table creates a liability that outlives
the deadline being missed.

---

## 4. Data exposure

1. **Contain.** Revoke the access, take down the export, disable the account.
2. **Do not delete the evidence.** The audit log is append-only for this reason.
3. **Establish scope** from `report_exports` and the audit log: what was read,
   by whom, when, how many rows.
4. **Notify the data protection contact within one hour.** Zimbabwe's Data
   Protection Act has notification obligations and the clock is not generous.
5. Record it. A near miss that is not written down happens again.

---

## 5. What first line can answer without escalating

Publishing this reduces S3 noise considerably.

| Question | Answer |
|---|---|
| "I can't see an employee I should see" | Row level security. Check their role and company assignment. Not a bug. |
| "The page loaded but says I don't have permission" | Correct behaviour. The shell renders before the permission check, so the status is 200. |
| "My export link stopped working" | Links last one minute. Re-download from **Your exports**. |
| "My export has vanished" | Files are deleted after a day, deliberately. Run the report again. |
| "A figure on the dashboard looks wrong" | Every tile has a definition. Read it first — most of these are a disagreement about what the figure counts. |
| "The payroll run won't approve" | Almost always an uncommissioned statutory rate. Check the readiness script before escalating. |

---

## 6. Sign-off

```sql
select public.attest_go_live_gate(
  'support_and_escalation',
  '<name>', '<role>',
  'docs/SUPPORT_AND_ESCALATION.md matrix completed <date>, all tiers named');
```

| | Name | Role | Date |
|---|---|---|---|
| Matrix agreed by | | | |
| Out-of-hours cover confirmed by | | | |
