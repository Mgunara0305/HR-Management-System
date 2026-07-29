# Phase 7 — Supporting Operations: Implementation Report

**Status:** complete, verified against the hosted development database
**Date:** 29 July 2026
**Migrations:** `20260728000063` – `20260728000072`
**Tests:** 534 pgTAP assertions (24 suites), 97 unit tests, 285 live HTTP checks

---

## 1. What was built

Assets, travel and expenses, the HR helpdesk, engagement, offboarding and
letter generation — 30 new tables, every one with row level security.

The through-line of this phase is that **the database owns every figure that
decides what somebody is paid, told or judged by**, and the interface reports
it rather than computing it.

### Database

| Migration | Contents |
|---|---|
| `…063_assets` | Categories, assets, assignments with one live holder enforced, acknowledgement, incidents with a frozen recovery decision, `outstanding_assets()` |
| `…064_travel_expenses` | Effective-dated per diem and mileage rates, expense categories, travel requests and advances, claims and lines, database-side pricing, duplicate detection, `decide_expense_claim()` |
| `…065_helpdesk` | Categories, effective-dated SLA targets stamped onto each ticket, tickets, messages, `rate_helpdesk_ticket()`, `helpdesk_sla_performance()`, `run_helpdesk_escalation()` |
| `…066_engagement` | Surveys with declared reporting attributes, questions, anonymous responses, answers, participation, `survey_results()` with suppression, suggestions, recognition |
| `…067_offboarding` | Cases, clearance items, final settlements with derived totals, exit interviews, `generate_clearance_list()`, `approve_final_settlement()`, `complete_offboarding()` |
| `…068_clearance_leave_reference` | Corrected the leave table the clearance generator reads, and stated leave per type |
| `…069_letter_templates` | Versioned templates with declared merge fields, `generate_letter()`, `issue_letter()` |
| `…070_phase7_rls_permissions` | 17 new permissions, RLS on all 30 tables |
| `…071_settlement_component_guard` | Froze the components of an approved settlement, not only its totals |
| `…072_expenses_read_scope` | Narrowed `expenses.read` to an administrative grant; seeing your own claim needs no permission |

---

## 2. Rates are configuration, not code

Per diem and mileage rates are effective-dated rows carrying a
`source_reference` and an approver — the same treatment payroll's statutory
rates get, for the same reason: they change, they differ by destination and
vehicle, and a figure compiled into code is an invisible assumption that
quietly underpays or overpays people.

**The claimant does not price their own claim.** For a per diem line they
enter days; for mileage, kilometres. A trigger resolves the rate in force on
that date and computes the amount, overwriting whatever was sent. A rate
change therefore cannot be applied selectively, and an old claim keeps the
rate that applied when it was incurred.

Verified live against the seeded claim: 4 days × 45.00 = 180.00; 880 km
priced with the taper as 500 × 0.45 + 380 × 0.25 = 320.00; total 740.00.
`tests/unit/operations-math.test.ts` reproduces those figures independently.

The seeded rates are **illustrative placeholders**, labelled as such in the
`source_reference` and surfaced by the rates screen. They must be replaced
with authorised figures before anybody is reimbursed (R-027).

---

## 3. Two ways an anonymous survey leaks, and both are closed

**Storing who responded.** `survey_responses` has no employee column
populated on an anonymous survey, refused by trigger. Who was invited and
whether they replied lives in a separate table that never records what
anyone said.

**Filtering.** If results can be split by department and a department has
three people, the filter identifies them. So a survey declares which
attributes it will report on, and **anything not declared is stripped from
the response on insert** — never stored, so it cannot narrow a group later.
Results below `minimum_responses_to_report` return no average **and no
response count**: reporting "3 responses, withheld" in a team of four tells
you exactly who did not answer.

Suppression happens inside `survey_results`, so an export, a dashboard and a
printed summary all inherit it. Raw response rows are readable only by
engagement managers, for administration.

---

## 4. Clearance is generated from what the records actually say

`generate_clearance_list` builds an offboarding clearance list from the
assets someone still holds, their outstanding loan balances, any unaccounted
travel advance, and their leave balance per type — plus the standard items.
Each carries its `source`, so the list is evidence rather than a form
somebody filled in, and it can be regenerated as things settle without
duplicating anything.

Final pay cannot be approved while a mandatory item is open. Completion
archives the employee record rather than deleting it, because payroll
records, disciplinary outcomes and leave ledgers all still refer to them.

---

## 5. Verification

| Suite | Assertions | Result |
|---|---|---|
| 01–21 (Phases 1–6 regression) | 456 | pass |
| 22 assets and expenses | 27 | pass |
| 23 engagement and helpdesk | 23 | pass |
| 24 offboarding and letters | 28 | pass |
| **Total pgTAP** | **534** | **534 pass, 0 fail** |
| Unit tests | 97 | pass |
| Live HTTP checks (Phases 1–7) | 285 | pass |

---

## 6. Defects found and fixed

1. **The clearance generator queried a table that does not exist.** It read
   `public.leave_balances`; the Phase 3 projection is
   `leave_balance_projections`, and the column is `available`. A plpgsql body
   is not resolved at creation, so this would first have failed when somebody
   generated a clearance list for a real leaver. Fixed in migration 68, which
   also states leave per type rather than as one number — annual and sick
   leave settle very differently and a combined figure on a final payment
   would mislead.

2. **An ordinary employee could read every expense claim in the company.**
   Migration 70 granted `expenses.claim` and `expenses.read` together to every
   role, on the reasoning that anyone who can submit a claim should be able to
   look at it. The policy treats `expenses.read` as company-wide sight, so an
   employee — and the IT administrator — could see what colleagues spent and
   where they travelled. Seeing your own claim needs no permission at all: the
   policy already admits `app.is_own_employee`, and a manager reaches their
   reports through `app.is_manager_of`. Narrowed in migration 72, found by the
   live harness rather than by a unit test.

   This is the fourth phase in which the same mistake has appeared in a
   different guise — a permission meaning "across the company" handed to
   people who only needed "mine". It is now the first thing to check when
   granting anything.

3. **An approved settlement's components were not frozen.** The guard
   compared `gross_payable`, `total_deductions` and `net_payable` — but those
   are derived by a second trigger, and `BEFORE` triggers fire in name order,
   so `…_approved` ran before `…_compute`. Editing a component therefore
   passed a guard comparing totals that had not yet been recalculated, and the
   compute trigger then quietly moved the net payable on an approved
   settlement. Found by pgTAP suite 24; fixed in migration 71 by freezing the
   components, which is what actually needed protecting.

Also corrected during the phase: two test premises of mine were wrong rather
than the code — the seeded claimant *is* the HR manager, so "approve
succeeds" hit the self-approval guard correctly, and the self-approval check
runs before the other gates, so those needed a different actor.

---

## 7. Outstanding

The seeded per diem and mileage rates are development placeholders. Like the
payroll statutory rates, they need authorised figures with a source reference
and an approver before anyone is reimbursed against them (R-027).
