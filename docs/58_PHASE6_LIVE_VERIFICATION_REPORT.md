# Phase 6 — Employee Relations: Live Verification Report

**Date:** 28 July 2026
**Environment:** hosted Supabase development project, production Next.js build
served locally
**Result:** 456/456 pgTAP assertions, 76/76 unit tests, 238/238 live HTTP
checks. No failures.

---

## 1. What was verified

| Layer | Mechanism | Covers |
|---|---|---|
| pgTAP (21 suites) | SQL assertions in a rolled-back transaction against the hosted database | Process controls, immutability, anonymity, and RLS for every role |
| Unit tests (vitest) | Second implementation of the Phase 6 arithmetic in TypeScript | Warning expiry, acknowledgement deadlines, injury frequency rate |
| HTTP harnesses (8 scripts) | Real GoTrue sessions, real cookies, server-rendered pages | That the confidentiality rules hold through the actual request path |

Suite 20 is the one that matters in this phase: 35 assertions establishing, per
role, exactly who can read a disciplinary case, a grievance, a whistleblowing
report and an injury record.

## 2. Anonymity, verified as an unauthenticated visitor

The whistleblowing path was exercised as the `anon` role — the position of
someone with no account, or who does not want to sign in to raise a concern:

| Check | Result |
|---|---|
| An unauthenticated person can submit a report | reference `WB-2026-…` returned |
| Reporter id, contact and `created_by` on the stored row | all null |
| Stored access code | bcrypt (`$2a$`), does not contain the code |
| Reopening with the correct reference and code | returns the report |
| Reopening with a wrong code | refused, same message as an unknown reference |
| Reading `whistleblowing_reports` directly as `anon` | permission denied |
| De-anonymising the report afterwards | refused by trigger |
| Creating an anonymous report carrying reporter details | refused by trigger |

A concern that is too short to act on is refused before it is stored, so the
queue does not fill with empty reports.

## 3. Confidentiality through the request path

Verified per role over HTTP:

- **A line manager** cannot open the disciplinary case list, their own
  report's case, a grievance they do not handle, or whistleblowing. They *can*
  see safety incidents and outstanding actions — that is deliberate — but not
  the injury detail behind them.
- **Company HR** runs discipline and grievances, and cannot open
  whistleblowing: those go to group HR, so a concern about a company's
  management does not land on the desk of the people it concerns.
- **An employee** sees their own policies, their own safety record, and the
  three routes for raising something (grievance, named report, anonymous
  report, plus following up an anonymous one by reference and code). They
  cannot open the disciplinary queue, the grievance queue or whistleblowing
  administration.
- **The IT administrator** sees no employee-relations data at all.
- **Anonymous** requests to `/policies`, `/relations/discipline`, `/safety`
  and `/my/concerns` are redirected.

Injury detail is restricted from company HR in the rendered incident page —
checked by asserting the diagnosis text does not appear, not merely that a
section is hidden.

## 4. Statistics carry their caveats into the interface

The safety hub renders the note attached to each measure, verified live: the
near-miss figure carries its "usually a sign of good reporting" wording, and
the lost-time injury frequency rate carries its warning that small numbers
make it indicative only.

That matters because a bare near-miss count reads as bad news and quietly
teaches people to stop reporting, and a frequency rate computed over a few
thousand hours will otherwise be compared against an industry benchmark built
on millions.

## 5. Harness totals

| Harness | Phase | Checks |
|---|---|---|
| `verify-live.mjs` | 1 — auth, organisation, access | 24 |
| `verify-live2.mjs` | 1 — roles and permissions | 22 |
| `verify-live3.mjs` | 2 — employees, visibility | 21 |
| `verify-live4.mjs` | 2 — lifecycle, documents | 11 |
| `verify-live5.mjs` | 3 — leave, attendance, reports | 27 |
| `verify-live6.mjs` | 4 — payroll | 36 |
| `verify-live7.mjs` | 5 — talent | 47 |
| `verify-live8.mjs` | 6 — employee relations | 50 |
| **Total** | | **238, all passing** |

Phases 1–5 were re-run after the Phase 6 changes, which touched the permission
catalogue for every role including `employee` and `viewer`. Nothing regressed.

## 6. Defects found during the phase

1. **A permission that enforced nothing.** `discipline.appeal` was created so
   that appeals would sit above the office imposing the sanction, granted to
   group HR, and then never consulted — `decide_disciplinary_appeal` checked
   `discipline.manage`. A control that exists in the catalogue and not in the
   code is worse than no control, because it reads like protection. Fixed in
   migration 58, which additionally refuses the person who made the decision
   under appeal even where they hold the permission.

2. **A test premise that was wrong.** Suite 20 first asserted that a line
   manager sees no grievances, and failed. The manager in the seed *is* the
   employee who raised it, so seeing it was correct behaviour. The assertion
   now points the grievance at the manager's own report — which tests the
   control that actually matters, and passes.

Three assertions were rewritten after finding that append-only tables with no
UPDATE policy are protected by RLS filtering the write to zero rows before the
trigger fires. The data is equally safe either way; the tests now assert the
outcome rather than the mechanism, which is what should have been asserted in
the first place.

## 7. Follow-ups implemented rather than deferred

The implementation report originally listed retaliation checks and policy
review reminders as outstanding. Both were built (migration 59): a retaliation
check date now defaults on every whistleblowing report, and a scheduled job
chases retaliation checks, policies due for review, and overdue policy
acknowledgements — the last monthly rather than daily, so a reminder does not
become noise. Verified live: 12 overdue acknowledgements chased on the seeded
data.

## 8. Outstanding

Nothing blocking. The operational duty behind a retaliation check remains a
human one — the system schedules and chases it, but somebody has to ask the
question and mean it.
