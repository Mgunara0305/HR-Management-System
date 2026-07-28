# Phase 3 Live Verification Report

- **Date:** 2026-07-27
- **Environment:** Local dev server against the hosted **IHRMS Development**
  Supabase project (migrations 1–26 applied, Phase 1–3 seeds loaded).
- **Result: PASS** — every Phase 3 completion criterion that can be tested in
  this environment passes; Phase 1 and Phase 2 regressions remain green.

## 1. Quality gate

| Check | Result |
|---|---|
| `npm run lint` | PASS — 0 problems |
| `npm run typecheck` | PASS — 0 errors |
| `npm test` (vitest) | PASS — 5 files, 25 tests |
| `npm run build` | PASS — 39 routes |

## 2. Database verification — pgTAP on the hosted project

`node scripts/run-pgtap.mjs` → **160 passed, 0 failed, 9 suites.**

| Suite | Assertions | Focus |
|---|---|---|
| 01–04 (Phase 1) | 70 | RLS enabled, company isolation, profile protection, sensitive-permission boundaries |
| 05–06 (Phase 2) | 33 | Employee visibility matrix, history immutability, documents |
| **07 (new)** | **25** | Accrual, ledger, request lifecycle, day calculation |
| **08 (new)** | **18** | Attendance, corrections, rosters, overtime, TOIL |
| **09 (new)** | **14** | Phase 3 security matrix |

**Critical leave assertions proven live:**

- 2.5 days credited once per completed month; six seeded months + opening 5 = 20.00 available.
- Re-running the June accrual processes 0 rows; ledger count unchanged (idempotent).
- Twelve months accrue exactly **30.00** days under the default rule.
- Mid-August hire accrues only Sep–Dec (10.00 days) under `partial_month = none`.
- Mon–Fri week charges 5 days; a 9-day span excludes 4 weekend days with reasons; afternoon-only start charges 4.5.
- Submission reserves 5.00 pending; approval releases the reservation and posts exactly one 5.00 deduction (available 20 → 15); approved cancellation posts one reversal (back to 20.00).
- Overlapping second request rejected (23505); approved request cannot be decided twice; employee cannot decide their own request (42501).
- Ledger rows cannot be updated (`This table is append-only`); projections reconcile to the ledger with zero divergence after the full lifecycle.

**Attendance, roster and overtime assertions:**

- 09:05 against an 08:30 shift → `late`, 25 late minutes (net of 10-minute grace, timezone-correct).
- Missing clock-out → `missing_clock_out` exception; no invented time.
- Raw clock events cannot be deleted; exact duplicates collapse.
- Correction approval updates the derived record to `present` while the raw events stay untouched; employees cannot approve their own correction.
- Second live shift on a day rejected; publication refuses assignments falling on approved leave.
- Overtime approval creates a payroll-ready record; TOIL conversion credits 2.00 hours for 120 minutes at rate 1.0; a payroll-locked record cannot be modified.

## 3. HTTP live harnesses — 105 checks, all passing

| Harness | Checks | Scope |
|---|---|---|
| `verify-live.mjs` | 24 | Phase 1 regression: auth, per-role nav, direct-URL denial |
| `verify-live2.mjs` | 22 | Phase 1 regression: deactivation, recovery, invite, role writes |
| `verify-live3.mjs` | 21 | Phase 2 regression: directory, profiles, ESS/MSS, isolation |
| `verify-live4.mjs` | 11 | Phase 2 regression: employee creation → finalisation → archive |
| **`verify-live5.mjs` (new)** | **27** | Phase 3 pages per role |

Phase 3 harness highlights: employee sees own balances, request wizard, timesheet with derived statuses and TOIL, and is denied accrual/reconciliation controls and approval queues; manager gets the approvals inbox and team calendar; HR sees the 2.5-day policy, accrual runner, reconciliation, daily register (late day visible), rosters with shift templates, and all six report tabs with no sibling-company rows; IT administrator gets an empty self-service page and no employee data in reports; the dashboard renders the live "Time & leave today" section.

## 4. Attendance import — verified end to end

Imported two employee-days as company HR through the same `record_clock_event`
path the UI uses: local times converted correctly (08:28 Africa/Harare →
06:28Z), attendance records derived as `present`, and a repeat import of an
identical event collapsed silently (raw event count unchanged). Invalid files
are rejected wholesale before any row is written.

## 5. Scheduled jobs

`POST /api/jobs/<job>` requires `x-cron-secret`. Each run checks `job_runs`
for a completed run with the same logical key (period) and short-circuits,
then records status, timings, and result detail. The underlying SQL functions
are independently idempotent, so a retry after a partial failure cannot
double-post. Jobs available: `leave-accrual`, `carry-forward-expiry`,
`detect-absences`, `finalise-attendance`.

## 6. Defects found by live verification (all fixed)

| ID | Defect | Evidence | Fix |
|---|---|---|---|
| D-P3-1 | Attendance schedules built in UTC — late/early/overtime wrong by the UTC offset | Seeded 09:05 arrival scored 0 late minutes | Migration 25 |
| D-P3-2 | Line managers held company-wide `leave.read`/`attendance.read` | pgTAP 09 "Manager cannot see ledgers outside their chain" failed | Migration 26 |
| D-P3-3 | Seed used an invalid clock-event source | Check-constraint violation on first apply | Seed corrected |
| D-P3-4 | `submit_leave_request` parse error on unary minus | `db push` failed | Expression parenthesised |
| D-P3-5 | Report helpers assumed non-null employee numbers | `tsc` errors | Null-safe fallback |

## 7. Residual items

| Item | Status | Note |
|---|---|---|
| Docker `supabase test db` | Substituted | Same suites run against the hosted project via `scripts/run-pgtap.mjs` |
| BLK-002 SMTP | Open | Leave/absence notifications are written to `notifications` and visible in-app; email delivery still needs production SMTP |
| Browser click-through of Phase 3 dialogs | Recommended at UAT | Pages and actions verified at HTTP + SQL level; the Browser pane cannot composite hidden tabs in this environment |
| Biometric/access-control/mobile device feeds | Interface only | `raw_clock_events.source` accepts `device`/`api`/`mobile` and the import path is proven; physical device adapters are integration work (Phase 8/9) |
| Statutory leave entitlements | Development defaults | Values in `seed_phase3.sql` are placeholders pending the Zimbabwe configuration review (docs/21) |

## 8. Readiness recommendation

**Phase 3 is verified. Proceed to Phase 4 (Payroll).**

The payroll interface is deliberately narrow and already proven: approved
`overtime_records` (with `locked_by_payroll` immutability), absence rows
carrying a reviewed `payroll_impact` flag, and the leave ledger's
`approved_deduction` transactions — each reachable only through
permission-checked reads, with no automatic financial effect anywhere in
Phase 3.
