# Phase 5 — Talent: Live Verification Report

**Date:** 28 July 2026
**Environment:** hosted Supabase development project, production Next.js build
served locally
**Result:** 363/363 pgTAP assertions, 59/59 unit tests, 188/188 live HTTP
checks. No failures.

---

## 1. Verification layers

| Layer | Mechanism | Covers |
|---|---|---|
| pgTAP (18 suites) | SQL assertions in a rolled-back transaction against the hosted database | Scoring arithmetic, lifecycle rules, immutability, RLS for every role, scheduled jobs |
| Unit tests (vitest) | Second implementation of the scoring maths in TypeScript | That the SQL figures are not merely self-consistent |
| HTTP harnesses (7 scripts) | Real GoTrue sessions, real cookies, server-rendered pages | That permissions hold through the actual request path |

`tests/unit/performance-math.test.ts` recomputes the review score, the
interview scorecard percentage and the skill gap independently, and asserts the
same **82.1666**, **86.1538** and gap values the database produced. It also
exercises a 1-to-10 rating scale, because a scoring system that silently
assumes five points is not really configurable.

## 2. Live results

The seeded review was calculated live and committed, so the development
database holds real results rather than only rolled-back test state:

| Figure | Value |
|---|---|
| Goal component | 60.6666 |
| Competency component | 21.5000 |
| **Calculated score** | **82.1666** |
| Explanation rows | 7 |
| Sum of contributions | 82.1666 |
| Components flagged "No evidence recorded" | 3 |

The review workspace and `/my/performance` render that decomposition directly
from `explain_performance_review`; the total shown is the database's stored
score, not a figure the page adds up for itself.

## 3. HTTP verification

| Harness | Phase | Checks |
|---|---|---|
| `verify-live.mjs` | 1 — auth, organisation, access | 24 |
| `verify-live2.mjs` | 1 — roles and permissions | 22 |
| `verify-live3.mjs` | 2 — employees, visibility | 21 |
| `verify-live4.mjs` | 2 — lifecycle, documents | 11 |
| `verify-live5.mjs` | 3 — leave, attendance, reports | 27 |
| `verify-live6.mjs` | 4 — payroll | 36 |
| `verify-live7.mjs` | 5 — talent | 47 |
| **Total** | | **188, all passing** |

Phases 1–4 were re-run after the Phase 5 changes — including the skills
reconciliation, which touched Phase 2 surfaces — and nothing regressed.

### Confidentiality checks

Verified through the real request path, per role:

- A **line manager** sees no candidates, no applications, no offers, no
  succession records and no critical roles. They reach their own reports'
  goals and reviews through the hierarchy, and nothing wider.
- An **employee** sees their own goals, training and career interests, and
  their review **only once it has been shared**. They cannot open the
  performance hub, the manager review workspace, or any recruitment screen.
- **Company HR** runs recruitment, onboarding and performance but is offered
  neither headcount approval nor calibration.
- The **IT administrator** sees no candidate or review data at all.
- The **auditor** is offered no create or manage controls.
- **Anonymous** requests to `/recruitment`, `/performance`, `/succession` and
  `/my/performance` are all redirected.
- No national identity number is rendered anywhere in the recruitment UI.

## 4. Defects found during verification

Seven, all fixed. The three worth reading:

1. **A line manager could read every review in the company.** Phase 1 granted
   `line_manager` and `department_manager` company-wide `performance.read` and
   `performance.manage` at a time when those keys had no tables behind them.
   Phase 5 gave them meaning. Fixed by removing the grant (migration 44), not
   by weakening the policy — a manager's authority over performance comes from
   the reporting line, which `app.is_manager_of` already expresses. This is the
   third phase in which the same distinction has mattered.

2. **An employee could set their own manager score.** The policy admits the
   employee so they can write their self-assessment, and row level security
   cannot see columns. Fixed with an authorship trigger (migration 47), then
   corrected again (migration 51) when it turned out to block the service role,
   which has no `auth.uid()` — a guard meant for application users was
   refusing migrations and seeds.

3. **The evidence threshold could be waved through.** `finalise_performance_review`
   refuses a top rating with too little evidence, but nothing maintained the
   `evidence_count` it tests — whoever wrote the rating could put any number
   there. Counts are now derived from the stored evidence rows by trigger and a
   caller-supplied value is ignored (migration 50). A gate is only worth having
   if the thing it measures cannot be set by the person it constrains.

Also fixed: a permission key typo that had disabled candidate conversion for
everyone; silent no-op permission grants; two competing skills catalogues; and
onboarding tasks that stayed blocked forever after their predecessor completed.

### A mistake worth recording

While reconciling the skills tables I ran a cleanup script that dropped
`skills` and `employee_skills` with `CASCADE` — believing them to be partial
remnants of my own migration. They were the **Phase 2** tables, with their
data. The error was diagnosing an "already exists" message as my own
half-applied work without first checking what else defined those names.

The recovery was to build one reconciled model rather than restore two tables
for one concept (migration 43), and the Phase 2 catalogue rows and the columns
its UI uses were restored. pgTAP suite 17 now asserts the Phase 2 surface
explicitly. The lesson: before dropping anything, establish who created it.

## 5. Environment note

As in Phase 4, a dev server started through the preview tool has no outbound
network in this sandbox and cannot reach Supabase. Verification runs against
`next start` with network access. Port 3000 must also be free — an orphaned
server from an earlier phase served a stale build and produced 29 spurious
failures before it was found.

## 6. Outstanding

Candidate `retention_until` dates are recorded but nothing purges expired
candidate records. That job should be scheduled before production (R-023).

Training budget `committed_amount` and `spent_amount` are maintained by hand;
linking them to approved plans and completed sessions is a reasonable
follow-up but was not in this phase's scope.
