# Phase 7 — Supporting Operations: Live Verification Report

**Date:** 29 July 2026
**Environment:** hosted Supabase development project, production Next.js build
served locally
**Result:** 534/534 pgTAP assertions, 97/97 unit tests, 285/285 live HTTP
checks. No failures.

---

## 1. Layers

| Layer | Mechanism | Covers |
|---|---|---|
| pgTAP (24 suites) | SQL assertions in a rolled-back transaction against the hosted database | Pricing, process guards, immutability, suppression, RLS per role |
| Unit tests (vitest) | Second implementation of the Phase 7 arithmetic in TypeScript | Per diem, mileage taper, settlement totals, suppression, SLA deadlines |
| HTTP harnesses (9 scripts) | Real GoTrue sessions, real cookies, server-rendered pages | That the rules hold through the actual request path |

## 2. Pricing verified end to end

The seeded claim was priced by the database and the figures read back through
the rendered page:

| Line | Input | Rate | Amount |
|---|---|---|---:|
| Per diem | 4 days | 45.00 domestic | 180.00 |
| Mileage | 880 km | 0.45 to 500 km, 0.25 above | 320.00 |
| Accommodation | receipt | as entered | 240.00 |
| **Total** | | | **740.00** |

`tests/unit/operations-math.test.ts` recomputes all three independently and
asserts the same figures, plus properties the SQL tests cannot easily express
— that mileage never rewards a shorter journey with more money, and that the
taper is continuous at the threshold.

pgTAP suite 22 additionally proves that a claimant setting the amount on a
per-diem line has it overwritten by the trigger.

## 3. Suppression verified

Survey results were checked at both sides of the threshold. With one response
the group returns `is_suppressed`, no average **and no response count**; with
five it reports an average of 4.00. Grouping by an attribute the survey did
not declare raises rather than returning a misleading empty split, and the
undeclared attributes are stripped from the response on insert.

The rendered survey page shows the withholding note and no figures.

## 4. Offboarding verified

Clearance generated from real records produced seven items, including one
naming the actual asset the employee still holds and one derived from their
leave balance. Approving final pay was refused — "6 mandatory clearance
item(s) are still open" — until the items were cleared, then succeeded.
Completion archived the employee record and set the status from the reason;
the record still exists.

## 5. Harness totals

| Harness | Phase | Checks |
|---|---|---|
| `verify-live.mjs` | 1 | 24 |
| `verify-live2.mjs` | 1 | 22 |
| `verify-live3.mjs` | 2 | 21 |
| `verify-live4.mjs` | 2 | 11 |
| `verify-live5.mjs` | 3 | 27 |
| `verify-live6.mjs` | 4 | 36 |
| `verify-live7.mjs` | 5 | 47 |
| `verify-live8.mjs` | 6 | 50 |
| `verify-live9.mjs` | 7 | 47 |
| **Total** | | **285, all passing** |

Phases 1–6 were re-run after the Phase 7 changes, which touched the permission
catalogue for every role. Nothing regressed.

## 6. Defects found

Three, of which one was found only by running the harness.

1. **An ordinary employee could read every expense claim in the company.**
   Migration 70 granted `expenses.claim` and `expenses.read` together to every
   role, on the reasoning that anyone who can submit a claim should be able to
   look at it. But the policy treats `expenses.read` as company-wide sight, so
   an employee — and the IT administrator — could see what colleagues spent
   and where they travelled. Seeing your own claim needs no permission at all;
   the policy already admits `app.is_own_employee`, and a manager reaches
   their reports through `app.is_manager_of`. Narrowed in migration 72.

   This is the fourth phase in which the same mistake has appeared in a
   different guise: a permission that means "across the company" handed to
   people who only needed "mine". It is now the first thing to check when
   granting anything.

2. **The clearance generator queried a table that does not exist.** It read
   `leave_balances`; the Phase 3 projection is `leave_balance_projections`. A
   plpgsql body is not resolved at creation, so this would first have failed
   for a real leaver (migration 68).

3. **An approved settlement's components were not frozen.** The guard compared
   the derived totals, but `BEFORE` triggers fire in name order and the
   compute trigger runs second — so editing a component passed a guard
   comparing figures that had not yet been recalculated, and the net payable
   then moved on an approved settlement (migration 71).

One harness assertion of mine was also wrong rather than the code: the
`/letters` check matched the word "template" inside a Tailwind class name.
The page was correctly showing an employee no letters at all.

## 7. Outstanding

The seeded per diem and mileage rates are development placeholders carrying
that wording in `source_reference`, surfaced by the rates screen. Like the
payroll statutory rates, they need authorised figures with a source and an
approver before anybody is reimbursed against them (R-027).
