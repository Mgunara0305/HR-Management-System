# Data retention policy

How long each category of personal data is kept, on what basis, and what
happens at the end of it.

**This is a template.** The periods are blank because they are a legal and
business decision, not an engineering one, and a default of "forever" arrived at
by nobody deciding is the outcome this document exists to prevent.

The `retention_policy_agreed` gate stays `not_evidenced` until the table is
filled in, signed, and the configuration matches it.

---

## 1. What the system holds

| Category | Where | Sensitivity |
|---|---|---|
| Identity — names, national IDs, dates of birth, addresses | `employees`, `candidates` | High |
| Bank details | `employee_bank_accounts` | High |
| Compensation and payslips | `payroll_*`, `payslips` | High |
| Medical — certificates, fitness, occupational health | `documents`, `employee_medical_*` | **Special category** |
| Disciplinary findings | `disciplinary_*` | High |
| Grievances | `grievances` | High |
| Whistleblowing reports | `whistleblowing_reports` | **Special category** — may identify a reporter |
| Attendance and leave | `attendance_records`, `leave_requests` | Medium |
| Candidate records for unsuccessful applicants | `candidates`, `applications` | High — people with no relationship to the organisation |
| Audit log | audit tables | Retained for its own sake |

---

## 2. The schedule

| Category | Retained for | From what event | Then | Legal basis |
|---|---|---|---|---|
| Employee record after leaving | | last working day | archive / anonymise / delete | |
| Payroll records | | end of tax year | | ZIMRA requires a minimum — confirm the figure |
| Bank details | | last payment made | | |
| Medical records | | last working day | | Occupational health rules may require longer than the employee record |
| Disciplinary — expired sanctions | | sanction expiry | | A spent sanction that stays visible is used against people |
| Disciplinary — findings | | case closure | | |
| Grievances | | case closure | | |
| Whistleblowing | | case closure | | Consider longer: patterns emerge across years |
| Attendance | | record date | | |
| Leave | | end of leave year | | |
| **Unsuccessful candidates** | **12 months (configured)** | last decision on their application | **anonymise** | Answering queries about the decision |
| Candidates who consented to being kept on file | as consented | consent date | delete | Consent |
| Audit log | | entry date | never deleted | Accountability |

Two of these need thought rather than a number.

**Expired disciplinary sanctions.** A sanction that has expired should stop
being visible in a way that influences decisions, even if the record is
retained for a longer period. Retention and visibility are different questions.

**Whistleblowing.** The instinct is to purge quickly because the data is
sensitive. The opposite may be right: a pattern of reports about the same person
over four years is exactly what a shorter retention would destroy.

---

## 3. What is implemented

Only candidate retention is automated. Everything else is manual and depends on
somebody remembering, which is worth stating plainly rather than implying
coverage that does not exist.

| Category | Automated? |
|---|---|
| Candidates | **Yes** — configurable period, two-person approval, archive before destroy, holds respected |
| Everything else | **No.** Deletion is manual and unprompted. |

Candidate retention is configured in `retention_policies` and operated from
**Recruitment → Candidate retention**. Its safety properties:

- Nothing is deleted without two different people; the database refuses when
  the approver is the requester.
- Every exemption is re-evaluated at execution, so a hold placed after approval
  wins.
- The record is archived as JSON before anything is destroyed.
- Anonymisation is the default; it removes the person and keeps the recruitment
  statistics that demonstrate the process was fair.
- Six exemptions, each giving a reason: legal hold, hired, open application,
  do-not-hire, consent-based retention, and no active policy — because the
  absence of a rule is not permission to destroy personal data.

---

## 4. Deletion versus anonymisation

| | Keeps | Loses | Use when |
|---|---|---|---|
| **Anonymise** | Counts, trends, the shape of history | The person | The statistics matter — recruitment fairness, headcount trends |
| **Delete** | Nothing | Everything | The record should not exist at all |
| **Archive then delete** | An offline copy | Live access | A legal minimum applies but the data should not be reachable day to day |

Deleting candidate rows destroys the evidence that hiring was fair. That is a
real cost and it is why anonymisation is the default here.

---

## 5. Sign-off

| | Name | Role | Date | Signature |
|---|---|---|---|---|
| Schedule drafted by | | | | |
| Legal basis confirmed by | | | | |
| Approved by | | | | |

- [ ] Every category has a period and a basis
- [ ] The configured candidate period matches the row above
- [ ] Categories with no automation are listed as manual, with an owner
- [ ] Reviewed against the data protection impact assessment

```sql
select public.attest_go_live_gate(
  'retention_policy_agreed',
  '<name>', '<role>',
  'docs/DATA_RETENTION_POLICY.md signed <date>; configuration matches');
```
