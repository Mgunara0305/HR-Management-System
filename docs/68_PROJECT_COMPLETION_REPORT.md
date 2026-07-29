# IHRMS — Project Completion Report

**Date:** 29 July 2026
**Scope:** Phases 1–9 of the master development prompt
**Status:** engineering complete; **not cleared for production** until 17
configuration blockers are cleared (`docs/67_GO_LIVE_RUNBOOK.md`)

---

## 1. What exists

An Intelligent Human Resources Management System for a multi-company group in
Zimbabwe.

| | |
|---|---|
| Migrations | 84, replaying cleanly into an empty database |
| Tables | 263, every one with row level security enabled **and forced** |
| Policies | 522 |
| Database functions | 194 |
| Permissions / roles | 114 across 20 roles, 666 grants |
| Application routes | 81 |
| pgTAP assertions | 634 across 28 suites |
| Unit tests | 110 |
| Live HTTP checks | 329 across 10 harnesses |

Covering: organisation and access control; employee records and documents;
leave, attendance and rostering; payroll; recruitment, onboarding, performance,
training and succession; policies, discipline, grievances, whistleblowing and
health and safety; assets, expenses, helpdesk, engagement, offboarding and
letters; reporting, search and an HR assistant.

---

## 2. The idea the system is built on

**The database owns every figure that decides what somebody is paid, told or
judged by, and the interface reports it rather than computing it.**

That is not a stylistic preference. An HR system is a system that makes
consequential decisions about people, and the people affected are entitled to
ask why. A rule that lives in a screen can be bypassed by a script; a rule that
lives in a policy or a trigger holds however the row is reached.

Concretely:

- Statutory payroll rates are **data**, effective-dated, carrying the
  instrument they came from. No rate is compiled into code.
- A claimant does not price their own claim. They enter days or kilometres; a
  trigger resolves the rate in force on that date and computes the amount,
  overwriting whatever was submitted.
- Natural justice in disciplinary cases — notice before hearing, hearing before
  sanction, investigator separated from decision-maker, appeal separated from
  the original decider — is enforced by triggers, not by screen order.
- Anonymous whistleblowing is anonymous **structurally**: an anonymous report
  stores no reporter, a trigger refuses reporter details, and de-anonymisation
  is refused rather than merely not offered.
- Survey results below the reporting threshold withhold the response count as
  well as the average, because "3 responses, withheld" in a team of four
  identifies who did not answer.
- Every reported figure carries its definition and method. Turnover rate states
  that it mixes resignations with expiring fixed-term contracts; incident count
  states that a rise may mean better reporting rather than worse safety.

---

## 3. The AI assistant

Worth separating out, because it is the part most likely to be misunderstood.

The assistant is a **router over a fixed set of database functions**, not a
model with a database connection. Its safety is structural rather than
instructional, because an instruction is a request and an attacker's input is
also a request:

1. Every tool is `SECURITY INVOKER`, so row level security evaluates as the
   signed-in user.
2. Pay, medical, disciplinary, grievance and whistleblowing data are marked
   not AI-accessible, so **no tool is registered against them** — they are
   absent rather than filtered, and there is nothing to coax.
3. No tool takes an employee identifier, and none returns a ranking, a score or
   a recommendation about a person.

The demonstration is that a payroll officer holding `payroll.read` is offered
no payroll tool. The restriction is on the assistant, not on them.

A language model can be placed in front of this layer without weakening any of
it, because the model would only ever be choosing between the same tools. That
was a deliberate architectural choice, and the system ships without one: the
assistant answers a narrow set of questions accurately rather than any question
plausibly.

---

## 4. What the phases actually cost

The defect that recurred most is worth naming, because it is the honest lesson
of the project:

**A permission meaning "across the company" granted to people who only needed
"mine" — five occurrences, in Phases 4, 5, 6, 7 and 8.** Each time it was fixed
individually. Each time it came back somewhere else. In Phase 8 an ordinary
employee could read the entire asset register — serial numbers, purchase costs,
who held what — and every colleague's training results and scores.

It stopped being fixed one instance at a time in Phase 8, when migration 79
audited the two lowest-trust roles against every permission they hold and added
`app.company_wide_read_grants()`, which pgTAP now asserts. A sixth occurrence
fails a test rather than waiting to be noticed.

Other defects worth recording:

- **`ytd_tax` was never populated** (Phase 4) — found by reading a rendered
  page, not by a test. Identifying income tax by rule *kind* rather than a
  hardcoded code fixed it.
- **A tax-band guard was bypassable** because the application check read an
  RLS-gated table, so a user with only `payroll.configure` saw zero rows and
  passed. Moved into triggers.
- **The AI refusal guard did not work at all** — an ambiguous column made every
  refusal path throw. plpgsql bodies are not resolved at creation, so it only
  appeared when called. That is the third time in this project an unresolved
  plpgsql body hid a defect until runtime.
- **The assistant offered ordinary employees nothing**, because asking about
  your own record sat behind `employees.read`.
- **An approved settlement's components were not frozen**, because `BEFORE`
  triggers fire in name order and the guard compared totals the compute trigger
  had not yet recalculated.
- **The migrations did not replay from nothing** (Phase 9) — 11 failures from
  one root cause, which would have produced a first deployment that was both
  broken and less secure than everything had been tested against.

The pattern across all of these: the tests that found real problems were the
ones that asked a *different question* than the code was written to answer.

---

## 5. Not done

Stated plainly rather than buried.

**Configuration — 17 blockers, and the system must not pay anyone until they
are cleared:**

- PAYE, levy and social security rates are development placeholders.
- Three per diem and two mileage rates are development placeholders.
- Nine seeded accounts share a known password.

`app.production_readiness()` computes this list; `supabase/checks/readiness.sql`
exits non-zero while any blocker remains.

**Work needing access or authority I do not have** (`docs/67_GO_LIVE_RUNBOOK.md`):
backup restore test, user acceptance testing, staging deployment, production
deployment, monitoring and alerting. Production deployment in particular is
irreversible and outward-facing; it needs explicit authorisation rather than
inference from "finish the project".

**Engineering gaps:**

- Load testing at realistic data volumes has not been done. Index coverage is
  now correct, but that is a prediction, not a measurement.
- The assistant console's client-side interaction is unverified in a real
  browser (R-030). Everything beneath it is covered by pgTAP and the HTTP
  harness; the in-app browser could not hydrate any page in this environment,
  including pages built in earlier phases.
- Accessibility is verified structurally only. Colour contrast, focus order,
  focus visibility and keyboard traps need a real browser and are not claimed.
- Role dashboards do not show metric definitions.
- Report scheduling computes and notifies but does not attach a rendered file.
  Excel and PDF export are declared per report; only CSV is implemented.
- Candidate data retention purging is modelled but not scheduled.

---

## 6. Standing recommendations

1. **Run `supabase/checks/readiness.sql` as part of every deployment**, not
   only the first. It reads the database it is pointed at.
2. **Keep the migration rehearsal in CI.** It is the only test that answers
   whether the schema can be built from nothing, and it caught a defect that
   nine phases of testing had not.
3. **Review `app.company_wide_read_grants()` whenever a permission is granted.**
   Five occurrences of one mistake is a pattern, not bad luck.
4. **Treat an `unsafe` rating on an assistant answer as an incident**, not as
   feedback to aggregate.
5. **Re-run the whole suite after any change to the permission catalogue.** It
   touches every role, and three separate phases proved that is where the
   damage happens.
