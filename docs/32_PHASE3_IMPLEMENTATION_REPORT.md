# Phase 3 Implementation Report — Leave, Attendance, Shifts, Rosters, Absence, Overtime

- **Date:** 2026-07-27
- **Scope:** Leave configuration and ledger, attendance, absences, shifts and
  rosters, overtime and time off in lieu, self-service, HR administration,
  scheduled jobs, reports and dashboards.
- **Database:** IHRMS Development (hosted Supabase), migrations 21–26.

## 1. Architecture decisions

**The ledger is the system of record.** No feature updates a balance number.
Every movement is an immutable `leave_ledger` row carrying employee, type,
policy rule, leave year, transaction type, signed amount, effective date,
source entity/id, idempotency key, reason, actor, approver, and (for
corrections) a reversal reference. `leave_balance_projections` is a
rebuildable cache; `public.reconcile_leave_balances()` reports any
divergence, and `app.rebuild_leave_projection()` repairs it from the ledger.

**Business logic lives in SQL, not in server actions.** Submission,
approval, cancellation, adjustment, accrual, carry-forward, expiry,
attendance derivation, correction, roster publication, swap execution, and
overtime approval are `SECURITY DEFINER` functions. Consequences: multi-step
state changes are atomic; a retried HTTP call cannot double-post; and the
same rules apply whether the caller is the UI, a cron job, or a future AI
tool. Server actions are thin wrappers that authenticate, validate, call the
function, map SQL errors to stable codes, and revalidate.

**Idempotency is structural.** Accrual keys are
`accrual:<employee>:<type>:<rule>:<YYYY-MM>`; reservations, releases,
deductions and reversals key off the request id; TOIL credits key off the
overtime record. `leave_ledger.idempotency_key` is UNIQUE, so a duplicate
post is a no-op that returns the original row rather than an error.

## 2. Migrations

| # | File | Contents |
|---|---|---|
| 21 | `20260727000021_leave_core.sql` | Leave types, policies, effective-dated `leave_policy_rules` (40+ configurable fields), scope-ranked assignments, leave years, the immutable ledger, projections, `app.post_leave_txn`, projection apply/rebuild, `reconcile_leave_balances`, shutdown periods, special days, employee calendar assignments, `calc_leave_days` |
| 22 | `20260727000022_leave_requests.sql` | Requests, per-day charge lines, cancellations, adjustments, carry-forwards, encashments; `submit_leave_request`, `decide_leave_request`, `request_leave_cancellation`, `decide_leave_cancellation`, `decide_leave_adjustment`, `run_leave_accrual`, `run_leave_carry_forward`, `run_carry_forward_expiry` |
| 23 | `20260727000023_time_attendance.sql` | Shift templates/patterns, rosters and assignments, swaps, raw clock events, attendance records/breaks/corrections, absences/explanations/return-to-work, overtime types/requests/records, TOIL ledger, attendance imports; `app.derive_attendance`, `record_clock_event`, `decide_attendance_correction`, `publish_roster`, `decide_overtime_request` |
| 24 | `20260727000024_phase3_rls_permissions.sql` | 12 new permissions, role grants, RLS on all 30 Phase 3 tables, `decide_shift_swap`, `detect_absences`, `finalise_attendance`, `toil_balance`, payroll-lock trigger |
| 25 | `20260727000025_attendance_timezone_fix.sql` | Defect D-P3-1: schedules built in company timezone |
| 26 | `20260727000026_manager_scope_correction.sql` | Defect D-P3-2: removed company-wide `leave.read`/`attendance.read` from line manager, supervisor, department manager |

All 40 entities required by the phase brief exist (some consolidated by
design: `leave_request_periods` is served by `leave_request_days` charge
lines; `roster_versions` by the version counter plus append-only assignment
history; `leave_approvals` by the decision fields plus audit trail).

## 3. Leave configuration

Policies resolve by specificity: employee → job grade → leave group →
employment type → employment category → branch → company → group, each
effective-dated, so a historical calculation always uses the rule that
applied on the relevant date. 14 leave types ship in the development seed
(annual, sick, maternity, paternity, compassionate, study, examination,
unpaid, special, family responsibility, injury on duty, administrative,
TOIL, plus a company-specific custom type).

**The default annual rule** is 2.5 days per completed eligible month
(`accrual_amount = 2.5`, monthly, partial-month treatment `none`), January
to December, configurable per company via
`system_settings.leave.leave_year_start_month`.

## 4. Security

12 new permissions (`leave.admin`, `leave.export`, `attendance.self`,
`attendance.admin`, `attendance.export`, `attendance.import`,
`shifts.manage`, `rosters.manage`, `overtime.request`, `overtime.approve`,
`overtime.admin`, `absences.review_sensitive`). RLS on every Phase 3 table
follows the established pattern: self → reporting chain (`app.is_manager_of`)
→ company permission. Ledger, raw clock events, and TOIL are append-only via
`app.forbid_change`; none has an UPDATE or DELETE policy. Self-approval is
refused in SQL for leave, cancellations, corrections, overtime, and swaps,
independently of permissions.

**Payroll interface.** `overtime_records` with `status = 'approved'` is the
contract Phase 4 will consume; `locked_by_payroll` makes a consumed row
immutable through a trigger. Absence `payroll_impact` is a reviewed HR
decision — no attendance status ever penalises an employee automatically.

## 5. Application layer

- **Employee self-service:** `/leave` (balance cards with every ledger
  bucket, request wizard with a live chargeable-days breakdown, ledger
  drawer, cancellation), `/leave/calendar`, `/attendance` (clock in/out and
  breaks, timesheet, corrections, shifts and swaps, absence explanations,
  overtime submission, TOIL balance).
- **Manager and approver:** `/approvals` — five queues (leave,
  cancellations, corrections, overtime, swaps) with approve / reject /
  return and notes.
- **HR administration:** `/leave/admin` (types, policy rule versions,
  assignments, adjustments, accrual dry-run and execute, carry-forward,
  reconciliation, job runs), `/attendance/admin` (daily register, manual
  clock entry, CSV import, absence review, detection, finalisation),
  `/attendance/rosters` (+ editor with publish validation).
- **Reports:** `/reports/time` with six report tabs and permission-gated,
  audited CSV export.
- **Dashboard:** a live "Time & leave today" section.
- **Jobs:** `POST /api/jobs/<job>` (`leave-accrual`, `carry-forward-expiry`,
  `detect-absences`, `finalise-attendance`) authenticated by `CRON_SECRET`,
  recorded in `job_runs` with per-period logical keys.

## 6. Defects found and fixed

| ID | Defect | Fix |
|---|---|---|
| D-P3-1 | `derive_attendance` built shift schedules as UTC, shifting late/early/overtime by the UTC offset | Migration 25 builds schedules with `at time zone <company tz>` |
| D-P3-2 | Line managers held company-wide `leave.read`/`attendance.read`, which would have exposed non-reports | Migration 26 removes them; hierarchy access only |
| D-P3-3 | Seed used an invalid `raw_clock_events.source` value | Corrected to `import` before first apply |
| D-P3-4 | `submit_leave_request` failed to parse a unary minus before `case` | Parenthesised the negative-balance expression |
| D-P3-5 | Two report helpers typed `employee_number` as non-null | Fall back to `—` |

## 7. Test coverage

- **pgTAP (hosted): 160 assertions, 9 suites** — suites 07 (leave accrual
  and lifecycle, 25), 08 (attendance, rosters, overtime, TOIL, 18), 09
  (Phase 3 security, 14) are new; Phases 1–2 suites all still pass.
- **Unit (vitest): 25** — unchanged and passing.
- **HTTP harnesses: 105 checks** across `verify-live.mjs` (24),
  `verify-live2.mjs` (22), `verify-live3.mjs` (21), `verify-live4.mjs` (11),
  `verify-live5.mjs` (27, new).
- **Quality gate:** lint 0 problems, `tsc --noEmit` 0 errors, production
  build 39 routes.
