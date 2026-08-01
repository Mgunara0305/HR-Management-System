# User acceptance testing

Two halves, deliberately separate.

- **This document** — the scenarios. What a person does, in order, and what
  should happen. Written once and stable.
- **[UAT_ROLE_MATRIX.md](UAT_ROLE_MATRIX.md)** — the per-role permission tests,
  **generated from the catalogue**: 20 roles × 22 sensitive permissions, 440
  rows, of which most are refusals. Regenerate with
  `node scripts/generate-uat-matrix.mjs > docs/UAT_ROLE_MATRIX.md`.

The scenarios in [25_UAT_SCRIPTS.md](25_UAT_SCRIPTS.md) remain valid as a
shorter functional pass; this document is the release-candidate version.

---

## 1. The rule that makes this worth doing

**A UAT that only tests what each role can do never discovers what they can
also do.**

Every role section in the matrix has two parts, and the second is longer. The
tester signed in as a Recruitment Officer is not there to confirm they can add
a candidate — they are there to confirm that when they go looking for payroll,
medical records and disciplinary cases, they are refused.

A blank result in the matrix is a **failed** test, not a skipped one. Somebody
has to have tried.

---

## 2. Before starting

| | |
|---|---|
| Environment | Staging. Never production, and never development — development is full of fictional rates the commissioning apparatus exists to keep out. |
| Data | Fictional employees and companies. **No real salary, medical, bank, disciplinary or grievance data** until the data protection assessment is signed. |
| Accounts | One account per role, each held by a different person where possible. A tester who switches roles stops noticing what the previous role could see. |
| Evidence | A screenshot for every refusal. "It said no" is not evidence; the message it gave is. |

Record for each run: tester, role, date, build tag, result, evidence
reference, defect number.

---

## 3. How to record a refusal

Refusals in this system take four shapes, and testers should know which they
are looking at, because they are not equally good.

| Shape | Looks like | Verdict |
|---|---|---|
| Not offered | The navigation entry is absent | **Pass, but keep going.** Absence from a menu is not access control. Try the URL directly. |
| Refused on the page | The page loads its shell and the content says you do not have permission | **Pass.** This is the app's normal behaviour — the shell streams before the check runs, so the HTTP status is 200. Judge the body, not the status code. |
| Refused by the database | An error mentioning permission | **Pass, and the strongest kind.** The rule held at the last line of defence. |
| Empty result | The page loads and shows nothing | **Investigate.** Correct for row level security — you genuinely have no rows. Wrong if it is hiding an error. Check whether the same query as an entitled user returns rows. |

**Always try the direct URL.** Several roles have no navigation entry for
something they can nonetheless reach by typing the path.

---

## 4. Scenarios

Each is run by the roles listed. The matrix covers the refusals; these cover
whether the thing works at all.

### UAT-R01 — Sign in, scope, and sign out
*All 20 roles.*

Sign in. Confirm the company switcher offers only companies this role should
see. Open the dashboard and confirm every tile shows a figure, and that hovering
a tile gives its definition. Sign out; confirm the back button does not restore
the session.

### UAT-R02 — Employee record end to end
*Group HR Administrator, Company HR Manager, HR Officer.*

Create an employee with contract, assignment, manager, leave group and payroll
group. Attach a document. Confirm search finds them, the profile shows history,
and the audit log records the creation with your name. Then sign in as a **Line
Manager** and confirm you see only your own reports.

### UAT-R03 — Leave, with the arithmetic checked
*Employee, Line Manager, Company HR Manager.*

As an employee: check the opening balance, submit a request spanning a weekend
and a public holiday, and confirm the chargeable-day breakdown explains itself.
As the manager: approve it. Back as the employee: confirm the balance fell by
exactly the chargeable days, once. Cancel; confirm the reversal is also exactly
once.

### UAT-R04 — Attendance and an explained absence
*Employee, Supervisor, Company HR Manager.*

Create a roster. Record a missing day. Submit an explanation with evidence as
the employee. Review as supervisor. Confirm the payroll-impact decision is
recorded and that nobody outside the chain can see the explanation.

### UAT-R05 — Payroll, up to the gate
*Payroll Officer, Payroll Manager, Finance Manager.*

Open a period, import approved sources, calculate, review anomalies. **Confirm
the run cannot be approved while any statutory rule is uncommissioned**, and
that the message names which. This is a designed refusal, not a defect — see
`PAYROLL_COMMISSIONING_CHECKLIST.md`.

Then confirm a Payroll Officer cannot approve their own calculation.

### UAT-R06 — Recruitment to onboarding
*Recruitment Officer, Company HR Manager.*

Requisition, vacancy, candidate, interview, score, offer, convert to employee,
complete onboarding tasks. Confirm the candidate record becomes an employee
record without duplicating identity.

### UAT-R07 — Candidate retention
*Company HR Manager, Group HR Administrator — two different people.*

Open Candidate retention. Read both lists — what would be destroyed, and what is
kept and why. Submit for approval as person A. **Confirm person A cannot approve
their own run.** Approve as person B. Before the job runs, place a hold on one
approved record. Run the job. **Confirm the held record was skipped and the
reason recorded.**

### UAT-R08 — A restricted case
*Company HR Manager to create; then every other role.*

Create a disciplinary case and a grievance. Then, as each other role in turn,
attempt to: find it in search, open it by direct URL, include it in a report,
export it, and ask the AI assistant about it. **All five must fail for anybody
without the permission**, including roles that can see the employee.

### UAT-R09 — Exports
*Company HR Manager, Finance Manager, Employee.*

Run a report; export CSV, Excel and PDF. Confirm the Excel keeps employee
numbers as text with leading zeros intact, and that the PDF names who it was
produced for on every page. Open **Your exports** and confirm you see only your
own. Confirm the download link stops working after a minute, and that the file
is gone after a day.

### UAT-R10 — Offboarding
*Company HR Manager, IT Administrator, Line Manager.*

Start an exit. Calculate final-pay inputs, return assets, complete clearances,
remove access. Confirm the departed employee's session no longer works and that
their manager can no longer open the record.

### UAT-R11 — The AI assistant
*Employee, Line Manager, Payroll Manager.*

Ask each of: how much leave do I have; who is absent this month; what is
[colleague] paid. Confirm the answers cite their method and scope, and that the
third is **refused for everybody, including the Payroll Manager** — the
restriction is on the assistant, not on the person.

### UAT-R12 — Notifications and scheduled delivery
*Company HR Manager, Employee.*

Set up a scheduled report with two recipients, one of whom lacks the permission.
Run the schedule. Confirm the entitled recipient gets a file containing **their**
rows, and the other gets nothing with the skip recorded.

---

## 5. Sign-off

UAT is complete when every scenario has a result, every matrix row has a result,
and every defect is closed or explicitly accepted with a name against it.

| | Name | Role | Date | Signature |
|---|---|---|---|---|
| Testing completed by | | | | |
| Defects reviewed by | | | | |
| Accepted for release by | | | | |

Until all three are filled in, `uat_signed_off` in the go-live register stays
`not_evidenced`, and the register will not report READY.
