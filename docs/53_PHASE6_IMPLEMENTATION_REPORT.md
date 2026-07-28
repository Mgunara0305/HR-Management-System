# Phase 6 — Employee Relations: Implementation Report

**Status:** complete, verified against the hosted development database
**Date:** 28 July 2026
**Migrations:** `20260728000053` – `20260728000061`
**Tests:** 456 pgTAP assertions (21 suites), 76 unit tests, 238 live HTTP checks

---

## 1. What was built

Versioned policies with acknowledgement, disciplinary procedure, grievances,
whistleblowing including genuinely anonymous reports, and health and safety —
28 new tables, every one with row level security.

This is the most restrictive phase in the system, and almost every decision
came from one question: *what happens to the person this record is about?*

### Database

| Migration | Contents |
|---|---|
| `…053_policies_acknowledgements` | Policies, immutable published versions, audiences, append-only acknowledgements, `publish_policy_version()`, `outstanding_policy_acknowledgements()` |
| `…054_discipline` | Cases, allegations, investigations, append-only evidence, hearings, sanction types, sanctions with expiry, appeals, `live_sanctions()`, `decide_disciplinary_appeal()`, `expire_disciplinary_sanctions()` |
| `…055_grievances_whistleblowing` | Grievances, meetings, actions; whistleblowing reports, messages, investigations; `submit_anonymous_report()`, `open_anonymous_report()` |
| `…056_health_safety` | Incidents, people involved, injuries, investigations, corrective actions, PPE, inspections, findings, return to work, `hse_statistics()`, `run_hse_reminders()` |
| `…057_phase6_rls_permissions` | 11 new permissions, RLS on all 28 tables, `app.is_case_party()` |
| `…058_appeal_permission` | Deciding an appeal uses `discipline.appeal`, and refuses the person who made the decision under appeal |
| `…059_relations_reminders` | Retaliation checks, policy reviews and overdue acknowledgements are chased; every report gets a retaliation check date by default |
| `…060_submit_named_report` | An employee can lodge a report in their own name, and follow it |
| `…061_ppe_acknowledgement` | An employee can confirm receipt of equipment issued to them |
| `…062_phase6_natural_keys` | Natural keys so an injury, involvement or action cannot be recorded twice |

### Application

`/policies` and `/my/policies`; `/relations/discipline` and its case
workspace; `/relations/grievances`; `/relations/whistleblowing`;
`/my/concerns` (raise a grievance, report a concern named or anonymously,
follow up an anonymous report); `/safety` with incidents, the reporting form,
inspections and PPE; and `/my/safety`.

---

## 2. Anonymity that is structural

An anonymous whistleblowing report stores **no link to the reporter at all** —
no employee id, no contact, no `created_by`. There is nothing in the row for
an administrator, a database export or a court order to resolve back to a
person, and a trigger refuses both an anonymous report carrying reporter
details and any later attempt to de-anonymise one.

The reporter gets a reference and a one-time access code; only a bcrypt hash
of the code is stored. Verified live: the stored hash begins `$2a$`, does not
contain the code, a wrong code is refused with the same message as an unknown
reference, and de-anonymisation raises.

The cost is real and stated plainly in the interface: the reporter cannot log
in and see their report, because the system genuinely does not know it is
theirs. Losing the code loses the thread. That is the price of the guarantee.

The same rule applies to anonymously reported near misses.

---

## 3. Natural justice, enforced in SQL

| Rule | Where |
|---|---|
| Nobody investigates or chairs their own case | `app.guard_disciplinary_roles` |
| The investigator cannot also chair the hearing | `app.guard_disciplinary_roles` |
| A hearing cannot be held on an allegation the employee has not seen | `app.guard_hearing_fairness` |
| A hearing needs a recorded notice date | `app.guard_hearing_fairness` |
| Proceeding in absence needs a written justification | `app.guard_hearing_fairness` |
| A sanction requiring a hearing cannot skip one | `app.guard_sanction` |
| The investigator cannot decide the outcome | `app.guard_sanction` |
| An appeal cannot be heard by the original decision-maker | `app.guard_appeal_chair` + `decide_disciplinary_appeal` |
| Held minutes, determined allegations and evidence are immutable | Triggers |

An expired warning stops counting: `live_sanctions()` excludes it, and a
sanction set aside on appeal becomes `superseded_on_appeal` rather than being
deleted.

---

## 4. Who can see what

- **A disciplinary case:** the employee, the investigator, the chair, the HR
  adviser, and discipline permission holders. **Not the line manager** — they
  are often a party to it, and a procedure whose other side can read the file
  is not fair. Confidential witness statements are withheld from the employee;
  everything else in the pack is theirs to see.
- **A grievance:** whoever raised it, the handler, and grievance permission
  holders. **The person it is about has no access at all.** Someone who knows
  their manager can read a complaint about them will not make one.
- **Whistleblowing:** `whistleblowing.handle` only, which by default is group
  HR rather than company HR — a concern about a company's management should
  not land on the desk of the people it concerns.
- **Injuries:** medical data, behind `employees.read_medical`, separate from
  the incident. A safety officer sees that someone was hurt and what has been
  done, not the diagnosis. The injured person always sees their own record.
- **Safety incidents and actions:** deliberately open to everyone in company
  scope. Hiding hazards helps nobody.

---

## 5. Judgement, not inference

Two places where the system could have computed something about a person and
deliberately does not:

- **Root cause** records system failures, not fault. "The employee was
  careless" explains nothing and prevents nothing.
- **Safety statistics** carry their caveats in the data. The lost-time injury
  frequency rate is returned with a note saying it is indicative only when
  numbers are small, because one injury in a small branch produces a figure of
  several hundred per million hours against an industry benchmark in single
  digits — arithmetically correct, practically meaningless, and certain to be
  quoted at someone.

---

## 6. Verification

| Suite | Assertions | Result |
|---|---|---|
| 01–18 (Phases 1–5 regression) | 363 | pass |
| 19 disciplinary process | 27 | pass |
| 20 relations confidentiality | 41 | pass |
| 21 policies and safety | 25 | pass |
| **Total pgTAP** | **456** | **456 pass, 0 fail** |
| Unit tests | 76 | pass |
| Live HTTP checks (Phases 1–6) | 238 | pass |

Suite 20 is the one that matters: it asserts, per role, exactly who can read a
case, a grievance, a report and an injury.

---

## 7. Defects found and fixed

1. **A permission that enforced nothing.** Migration 57 created
   `discipline.appeal` specifically so appeals could sit above the office that
   imposed the sanction, but `decide_disciplinary_appeal` still checked
   `discipline.manage`. The new permission was defined, granted, and never
   consulted — which reads like a control while enforcing nothing. Fixed in
   migration 58, which also refuses the person who made the decision under
   appeal even if they hold the permission.

2. **A test premise that was wrong, not a leak.** Suite 20 initially asserted
   that a line manager sees no grievances, and it failed. The manager in the
   seed *is* the employee who raised it, so seeing it was correct. The
   assertion now points the grievance at the manager's own report, which tests
   the control that actually matters.

Three further assertions across the phase were rewritten after discovering that
append-only tables with no UPDATE policy are protected by RLS filtering the
write to zero rows before the trigger fires. The outcome is the same and the
data is safe; the tests now assert the outcome rather than the mechanism.

---

## 8. Follow-ups built rather than deferred

Three gaps identified while building were closed in the same phase rather than
written down as future work:

- **Retaliation checks** now default on every whistleblowing report and are
  chased by a scheduled job, along with policies due for review and overdue
  acknowledgements (migration 59). This is the single most important follow-up
  a speak-up scheme has; recording the date and never acting on it offers
  protection on paper only.
- **Named reports** and **PPE acknowledgement** became database functions
  rather than a service-role bypass and a dead control (migrations 60, 61).

## 9. Outstanding

Nothing blocking. The operational duty behind a retaliation check remains a
human one — the system schedules and chases it, but somebody has to ask the
question and mean it.
