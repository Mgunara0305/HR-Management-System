# Phase 5 — Talent: Implementation Report

**Status:** complete, verified against the hosted development database
**Date:** 28 July 2026
**Migrations:** `20260728000035` – `20260728000052`
**Tests:** 363 pgTAP assertions (18 suites), 59 unit tests, 188 live HTTP checks

---

## 1. What was built

Recruitment from headcount request to hire, onboarding and probation,
performance management with explainable scoring, training and skills, and
succession planning — across 60 new tables, every one with row level security.

Two constraints shaped almost every decision:

- **PRF-002: every score must be explainable.** Nothing in this phase produces
  a number the person it describes cannot see the working for.
- **Judgements about people are recorded by people.** Where a system could
  plausibly infer something about someone — a retention risk, a readiness
  band — it stores a named person's reasoning instead.

### Database

| Migration | Contents |
|---|---|
| `…035_recruitment_core` | Workforce requests with headcount approval, vacancies, postings, candidates, configurable pipeline stages, applications, append-only stage history, talent pools, `decide_workforce_request()` |
| `…036_recruitment_pipeline` | Interview criteria, screenings, interviews, panellists, scorecards with per-criterion scores, background checks, offers, `decide_job_offer()`, `convert_candidate_to_employee()` |
| `…037_onboarding_probation` | Templates with dependent tasks, plans, tasks, probation periods, objectives, check-ins, `create_onboarding_plan()`, `decide_probation()` |
| `…038_performance_core` | Rating scales and points, competency frameworks, cycles, participants, goals/KRAs/KPIs, progress updates, evidence, reviews, rating lines, **`explain_performance_review()`**, `calculate_review_score()` |
| `…039_calibration_pip` | Calibration sessions and append-only adjustments, `apply_calibration()`, `finalise_performance_review()`, improvement plans, `close_improvement_plan()` |
| `…040_training_succession` | Skills, role requirements, providers, courses, budgets, plans, sessions, enrolments, `analyse_skill_gaps()`, critical roles, successors, career paths, retention assessments |
| `…041_phase5_rls_permissions` | 9 new permissions, RLS on all 60 tables, deny-by-default grants |
| `…042_phase5_role_grants_fix` | Made `app.grant_role_permissions` raise on unknown keys; re-granted against the real role keys |
| `…043_skills_reconciliation` | Merged the Phase 2 and Phase 5 skills models into one |
| `…044_manager_performance_scope` | Removed inherited company-wide performance permissions from manager roles |
| `…045_fix_convert_permission_key` | Corrected a permission key that had disabled candidate conversion entirely |
| `…046_workforce_self_decision` | Narrowed the self-decision guard to approval only |
| `…047_rating_authorship` | Column-level authorship for self and manager assessments |
| `…048_onboarding_dependency_release` | Settling a task releases the tasks waiting on it |
| `…049_phase5_scheduled_jobs` | Onboarding reminders and escalation, certificate expiry, probation and review deadlines |
| `…050_evidence_count_derived` | Evidence counts derived from stored evidence rather than typed |
| `…051_authorship_service_role` | The authorship guards stand aside when there is no application user |
| `…052_phase5_natural_keys` | Natural keys so configuration cannot be recorded twice |

### Application

`/recruitment` (hub, requests, vacancy pipeline, candidates), `/onboarding`
(hub, plan detail, templates, probation), `/performance` (hub, cycles, review
workspace with the explanation panel, calibration, improvement plans),
`/training` (hub, sessions, skills matrix), `/succession` (critical roles and
successors), and the employee surfaces `/my/performance` and `/my/training`.

---

## 2. How a performance score is produced

```
contribution = (component weight ÷ total weight in its section)
             × the section's percentage of the score
             × (rating ÷ top of the configured rating scale)
```

`explain_performance_review` returns one row per rated component with weight,
weight share, rating, normalised percentage, evidence count and contribution.
**The contributions sum to the score.** The review workspace and the employee's
own view render exactly that table.

For the seeded review: goals contribute 60.6666, competencies 21.5000, total
**82.1666**. pgTAP suite 14 asserts every figure against the hand calculation
in its header, and `tests/unit/performance-math.test.ts` reproduces the same
numbers in TypeScript — two implementations agreeing on one answer.

Nothing is hardcoded: there is no 1-to-5 anywhere in the schema, and the unit
tests include a 1-to-10 scale to prove nothing assumes five points.

---

## 3. Controls

**Separation of duties.** Nobody approves headcount they requested; nobody
approves an offer they prepared. Both are enforced in SQL.

**Evidence before top ratings.** A rating at the top of the scale with less
than the configured minimum evidence blocks finalisation. Components with no
evidence are flagged in the explanation regardless of score.

**Calibration with a record.** Every adjustment carries a reason of at least
ten characters, and the originally calculated score is preserved beside the
calibrated one, permanently. Sessions record the basis on which people were
compared.

**Authorship.** An employee writes their self-assessment and acknowledgement,
and nothing else. Enforced by trigger, because row level security cannot see
columns.

**Immutability.** Finalised reviews, calibration adjustments, goal progress
updates, application stage history and issued offer terms cannot be rewritten.

**Confidentiality.** Candidate data is not reachable through the reporting
hierarchy. A review is invisible to its subject until shared. Succession
nominations and retention assessments are restricted to succession holders and
are not shown to the people they describe.

---

## 4. Verification

| Suite | Assertions | Result |
|---|---|---|
| 01–12 (Phases 1–4 regression) | 236 | pass |
| 13 recruitment pipeline | 25 | pass |
| 14 performance scoring | 30 | pass |
| 15 Phase 5 security | 27 | pass |
| 16 onboarding and probation | 18 | pass |
| 17 training and succession | 17 | pass |
| 18 Phase 5 scheduled jobs | 10 | pass |
| **Total pgTAP** | **363** | **363 pass, 0 fail** |
| Unit tests | 59 | pass |
| Live HTTP checks (Phases 1–5) | 188 | pass |

---

## 5. Defects found and fixed

1. **A line manager could read every review in the company.** Migration 8 gave
   the `line_manager` and `department_manager` roles `performance.read` and
   `performance.manage` back when those keys had no tables behind them. Phase 5
   gave them meaning, and the policies treat them as company-wide. Fixed by
   removing the grant (migration 44) rather than weakening the policy — a
   manager reaches their reports through `app.is_manager_of`, which is what the
   authority actually rests on. This is the same correction made for attendance
   in migration 26.

2. **An employee could set their own manager rating.** The policy admits the
   employee so they can write their self-assessment, and row level security is
   column-blind. Fixed with an authorship trigger (migration 47). Found by
   pgTAP suite 15.

3. **Candidate conversion was dead code.** It checked a permission key,
   `employees.create`, that does not exist. `app.has_permission*` returns false
   for an unknown key rather than raising, so it failed closed for everyone
   including super administrators. Fixed in migration 45; suite 15 now asserts
   that every permission key referenced inside any database function exists in
   the catalogue, so the next such typo fails a test.

4. **Permission grants failed silently.** `app.grant_role_permissions` matched
   on `r.key = role_key`; an unknown role key granted nothing and reported
   success. Two of my own Phase 5 grants hit exactly that. It now raises on an
   unknown role or permission key (migration 42).

5. **Two competing skills catalogues.** Phase 2 already had `skills` and
   `employee_skills`; migration 40 defined richer tables under the same names,
   and a cleanup step I ran dropped the Phase 2 versions. Rather than restoring
   two tables for one concept, migration 43 reconciled them into a single model
   and restored the columns and catalogue rows the Phase 2 talent tab uses.
   Five application call sites were updated to `current_level`.

6. **Blocked onboarding tasks never unblocked.** Completing a predecessor left
   its dependents `blocked` forever. Fixed with a trigger (migration 48) so it
   holds for every entry point, not only the screen that remembered to do it.

7. **The self-decision guard was too broad.** It prevented rejecting your own
   workforce request, which is harmless. Narrowed to approval (migration 46).

8. **The evidence threshold could be waved through.** Nothing maintained
   `evidence_count`, the column the fairness gate tests, so a caller could set
   it to anything. It is now derived from the stored evidence rows by trigger
   (migration 50).

9. **The authorship guard blocked the service role.** Migration 47 compared
   the caller against the reviewer and employee via `auth.uid()`, which is null
   for migrations, seeds and scheduled jobs — so it refused legitimate
   maintenance writes. Fixed in migration 51.

10. **Configuration could be recorded twice.** Several tables had no
    uniqueness beyond their surrogate key, so re-running the seed duplicated
    role skill requirements and made `analyse_skill_gaps` return each
    requirement twice. Natural keys added, with the existing duplicates
    removed (migration 52).

---

## 6. Notes for the next phase

The reporting-hierarchy question recurred here for the third time (attendance
in Phase 3, payroll in Phase 4, performance in Phase 5). The pattern that has
held up: a permission means "across the company", the hierarchy means "my
reports", and a role should be granted whichever one matches its actual
authority — never both by default.

Phase 5 added four scheduled jobs to `/api/jobs/<job>`: onboarding reminders
and escalation, certificate expiry notices, probation deadlines and
performance cycle deadlines. Each dedupes on the notification logical key, so
a retry or a double schedule delivers nothing twice.

Candidate retention dates are recorded but nothing purges expired candidate
records yet. That is an operational job to schedule before production
(R-023).
