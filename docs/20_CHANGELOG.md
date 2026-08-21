# Changelog

All notable changes must be recorded.

## v1.0.0-rc.1 — Release candidate (2026-07-30)

A candidate, not a release. The go-live register reports **NOT READY**: 20
blocking gates, 6 passing, 1 failing, 13 with no evidence — 2 of them
engineering's and 12 needing people, access or authority outside this codebase.
The tag marks a build that is ready to be *evaluated*, which is what a release
candidate is for.

**Added**

- Report exports in CSV, XLSX and PDF, plus a printable view. Permission
  checked before any row is read; rows read under the caller's own row level
  security; artefacts written to a private bucket under opaque paths, expiring
  after a day; one-minute signed links minted per download. Large exports queue
  and are rendered by a worker that runs the report **as the requester** via
  `run_report_as`, never as the scheduler.
- Scheduled delivery producing one file per recipient, never one shared, with
  permission re-checked at send time and idempotency on
  (schedule, date, format, recipient).
- Candidate data retention: configurable periods, two-person approval enforced
  in the database, exemptions re-evaluated at execution so a hold placed after
  approval wins, archive before destroy, anonymisation by default.
- A go-live register with computed and attested gates, where `not_evidenced` is
  never a pass and computed gates cannot be attested at all.
- Load-test harness measuring 16 operations at 1,000 / 5,000 / 10,000 employees
  against thresholds declared in advance.
- A security review across 18 areas, computed rather than asserted.
- UAT role matrix generated from the permission catalogue: 20 roles, 22
  sensitive permissions, 440 rows, most of them refusals.
- Fifteen release-candidate documents.

**Fixed**

- **No scheduled job could ever have run.** `/api/jobs/*` was not a public path,
  so the proxy answered every scheduler POST with a redirect — which cron treats
  as success — and seven job functions were not executable by `service_role`.
  Onboarding, probation, performance, safety and relations reminders,
  certificate expiry, sanction expiry and report schedules had never run.
- **Twenty-nine `SECURITY DEFINER` functions were callable with the public anon
  key**, including `calculate_payroll_run` and `set_employee_compensation`.
- **Four job functions were callable by any signed-in employee**, including
  `run_leave_accrual` and `finalise_attendance`.
- Default privileges granting `anon` TRUNCATE on every newly created table;
  RLS does not restrain TRUNCATE. 278 tables swept.
- The employee list cost a second in the database at 1,000 employees — the RLS
  policy called a function per row that re-read the row being scanned. Now
  4.3ms at 5,000.
- CSV export silently truncated to 500 rows while auditing the full count.
- SheetJS 0.18.5 parsing untrusted uploads under an unfixable advisory, and
  declared a devDependency while running in production code. Replaced with
  exceljs.
- Background-rendered exports had scrambled column order; `jsonb` sorts object
  keys by length.
- Two CSV writers existed and only one guarded against formula injection.

**Known limitations**

- Payroll remains operationally blocked by design; 17 commissioning blockers.
- Two operations over budget at scale: the org chart and the headcount report.
- Three dependency advisories in Next.js's own transitive tree; `sharp` is
  never invoked and `postcss` is build-time only.
- Retention automation covers candidates only.
- R-030 browser hydration across roles is not verified.

## Unreleased

### Phase 7 — Supporting operations: assets, expenses, helpdesk, engagement, offboarding, letters (2026-07-29)

**Added**

- Ten migrations (63–72) and 30 tables, all with row level security:
  asset register with one live holder per asset enforced, acknowledgement and
  a frozen cost-recovery decision; **effective-dated per diem and mileage
  rates with the claimant entering days or kilometres and the database
  pricing the line**; travel requests, advances, claims and lines with
  duplicate detection; helpdesk with service levels stamped onto each ticket;
  surveys whose anonymous responses carry no respondent link and whose
  results are suppressed below a configured minimum; suggestions and
  recognition; offboarding with clearance generated from real records;
  versioned letter templates with declared merge fields.
- `acknowledge_asset_assignment`, `outstanding_assets`,
  `decide_expense_claim`, `rate_helpdesk_ticket`, `helpdesk_sla_performance`,
  `run_helpdesk_escalation`, `survey_results`, `generate_clearance_list`,
  `approve_final_settlement`, `complete_offboarding`, `generate_letter`,
  `issue_letter`.
- Seventeen permissions across assets, expenses, helpdesk, engagement,
  offboarding and letters.
- Tests: pgTAP suites 22–24 (78 new assertions, 534 total across 24 suites)
  and `tests/unit/operations-math.test.ts`. `scripts/verify-live9.mjs`.
- UI: `/assets`, `/expenses`, `/helpdesk`, `/engagement`, `/offboarding`,
  `/letters` and the employee surfaces `/my/assets`, `/my/expenses`,
  `/my/requests`, `/my/engagement` — 20 routes.
- Docs 59–64 and ADRs 028–030. Risks R-027, R-028, R-029.

**Fixed**

- `generate_clearance_list` queried `leave_balances`, which does not exist —
  the Phase 3 projection is `leave_balance_projections`. A plpgsql body is
  not resolved at creation, so this would first have failed for a real
  leaver (migration 68).
- `expenses.read` was granted to every role alongside `expenses.claim`, and
  the policy treats it as company-wide sight — so an ordinary employee and the
  IT administrator could read every expense claim in the company. Seeing your
  own claim needs no permission; the policy already admits the claimant
  (migration 72).
- An approved settlement's totals were guarded but its components were not,
  and BEFORE triggers fire in name order — so editing a component passed a
  guard comparing totals that had not yet been recalculated, and the compute
  trigger then moved the net payable (migration 71).

### Phase 6 — Employee relations: policies, discipline, grievances, whistleblowing, health and safety (2026-07-28)

**Added**

- Ten migrations (53–62) and 28 tables, all with row level security:
  versioned policies with immutable published versions, audiences and
  append-only acknowledgements; disciplinary cases, allegations,
  investigations, append-only evidence, hearings, sanction types, sanctions
  with expiry and appeals; grievances with meetings and actions;
  **whistleblowing reports that store no link to an anonymous reporter**;
  incidents, injuries, investigations, corrective actions with the hierarchy
  of control, PPE, inspections and return to work.
- `submit_anonymous_report` / `open_anonymous_report` — a reference and a
  one-time access code whose bcrypt hash alone is stored, granted to `anon` so
  a concern can be raised without an account.
- `publish_policy_version`, `outstanding_policy_acknowledgements`,
  `live_sanctions`, `decide_disciplinary_appeal`,
  `expire_disciplinary_sanctions`, `hse_statistics`, `run_hse_reminders`,
  `run_relations_reminders`.
- Eleven permissions: `policies.read`/`manage`/`report`,
  `discipline.investigate`/`decide`/`appeal`, `grievances.handle`,
  `whistleblowing.handle`, `safety.report`/`investigate`/`inspect`.
- UI: `/policies`, `/relations/discipline`, `/relations/grievances`,
  `/relations/whistleblowing`, `/safety` with reporting, inspections and PPE,
  plus `/my/policies`, `/my/concerns` and `/my/safety`.
- Three scheduled jobs: safety reminders, relations reminders (retaliation
  checks, policy reviews, overdue acknowledgements) and sanction expiry.
- Tests: pgTAP suites 19–21 (93 new assertions, 456 total across 21 suites)
  and `tests/unit/relations-math.test.ts`. `scripts/verify-live8.mjs`.
- Docs 53–58 and ADRs 024–027. Risks R-024, R-025, R-026.

**Fixed**

- `discipline.appeal` was created, granted and never checked —
  `decide_disciplinary_appeal` tested `discipline.manage`, so the separation
  between the office imposing a sanction and the one hearing the appeal did
  not hold (migration 58).
- An employee had no row-level-security path to lodge a whistleblowing report
  in their own name, so the application layer was using a service-role client
  to bypass RLS; replaced by `submit_named_report` (migration 60).
- An employee confirming receipt of their own PPE updated zero rows, so the
  control explained itself instead of working; replaced by
  `acknowledge_ppe_issue` (migration 61).
- Four modules carried hand-written copies of the Phase 6 schema, written
  while the generated types lagged. They now alias the generated types
  (ADR-006), so they cannot drift from the database.
- Injuries, incident involvement, investigations, findings, actions and
  allegations had no natural key, so the same fact could be recorded twice —
  which would double-count an injury and its days lost in the safety
  statistics (migration 62).

### Phase 5 — Talent: recruitment, onboarding, performance, training, succession (2026-07-28)

**Added**

- Fourteen migrations (35–48) and 60 tables, all with row level security:
  workforce requests with headcount approval, vacancies, postings, candidates,
  configurable pipeline stages, applications with append-only stage history,
  interviews with weighted per-criterion scorecards, background checks and
  offers; onboarding templates with dependent tasks, plans and probation;
  **rating scales, competency frameworks, cycles, goals/KRAs/KPIs, evidence,
  reviews and explainable scoring**; calibration with append-only adjustments;
  improvement plans; skills, role requirements, training providers, courses,
  budgets, sessions, enrolments; critical roles, successors, career paths and
  retention assessments.
- `explain_performance_review` — decomposes a score into per-component weight,
  share, rating, evidence and contribution, with the contributions summing to
  the score. Rendered in the review workspace and in the employee's own view.
- `calculate_review_score`, `apply_calibration`,
  `finalise_performance_review`, `close_improvement_plan`,
  `decide_workforce_request`, `decide_job_offer`,
  `convert_candidate_to_employee`, `create_onboarding_plan`,
  `decide_probation`, `analyse_skill_gaps`.
- Nine permissions: `recruitment.approve`, `recruitment.export`,
  `onboarding.read`, `onboarding.manage`, `performance.calibrate`,
  `performance.read_own`, `performance.export`, `succession.read`,
  `succession.manage`.
- UI: `/recruitment`, `/onboarding`, `/performance`, `/training`,
  `/succession`, plus `/my/performance` and `/my/training`.
- Tests: pgTAP suites 13–17 (117 new assertions, 353 total across 17 suites)
  and `tests/unit/performance-math.test.ts` (18 tests reproducing the scoring
  independently). `scripts/verify-live7.mjs`.
- Docs 47–52 and ADRs 019–023.

**Fixed**

- Line managers inherited company-wide `performance.read`/`performance.manage`
  from Phase 1, which under the Phase 5 policies would have let any manager
  read every review, goal and improvement plan in their company (migration 44).
- An employee could write the manager score on their own review, because row
  level security cannot restrict columns (migration 47).
- `convert_candidate_to_employee` checked a permission key that does not
  exist, so candidate conversion failed closed for everyone (migration 45).
- `app.grant_role_permissions` granted nothing and reported success when given
  an unknown role or permission key; it now raises (migration 42).
- The Phase 2 and Phase 5 skills models were reconciled into one catalogue
  rather than two tables named after the same concept (migration 43).
- Onboarding tasks blocked on a predecessor were never released when that
  predecessor completed (migration 48).

### Phase 4 — Payroll (2026-07-28)

**Added**

- Eight migrations (27–34): effective-dated `employee_compensation` with a
  history guard, bank accounts and statutory details; payroll groups,
  periods, earning and deduction types; **`statutory_rule_sets` + `tax_bands`
  holding every tax band, rate, ceiling and threshold as approved,
  effective-dated data with a source reference**; benefits, loans with
  atomic repayment schedules and append-only repayments; payroll runs,
  versions, frozen employee snapshots, earning/deduction/employer-contribution
  lines, source links, exceptions, approvals, payslips, bank batches and
  accounting journals; RLS on all Phase 4 tables plus `payroll.export` and
  `payslips.read_own`.
- `calculate_payroll_run` — proration, recurring items, approved overtime
  from Phase 3, statutory rules evaluated in kind order (social security →
  pension → income tax → levy) honouring `reduces_taxable`, loan instalments,
  YTD accumulation and seven anomaly checks.
- `transition_payroll_run` — the draft→calculated→submitted→approved→locked→
  paid lifecycle with separation of duties (the submitter cannot approve) and
  a reason-gated, version-preserving reopen.
- `generate_payslips` / `publish_payslips` / `generate_bank_batch` /
  `generate_payroll_journal` / `reconcile_payroll_run`.
- UI: `/payroll` run list, `/payroll/[id]` processing workspace,
  `/payroll/configuration`, `/payroll/loans`, `/my/payslips` with a printable
  payslip, and `/employees/[id]/payroll`.
- Tests: pgTAP suites 10–12 (76 new assertions, 236 total across 12 suites),
  `tests/unit/payroll-math.test.ts` (41 unit tests reproducing the engine's
  arithmetic independently), and `scripts/verify-live6.mjs`.
- Docs 41–46: implementation report, payroll configuration, processing,
  outputs and loans/benefits guides, live-verification report. ADRs 015–018.
  Risks R-020, R-021.

**Fixed**

- Statutory contributions flagged `reduces_taxable` were computed after
  taxable pay was fixed, so income tax was charged on an unreduced base.
- The generated accounting journal did not balance: employer contributions
  were debited as expense with no matching liability credit.
- `payroll_employee_snapshots.ytd_tax` was never written, so every payslip
  reported zero year-to-date tax (migration 34).
- Tax bands behind a locked payroll run could be edited by a user holding
  `payroll.configure` without `payroll.read`, because the application guard
  read an RLS-gated table and saw nothing to protect (migration 33).

### Phase 3 — Leave, attendance, shifts, rosters, absence, overtime (2026-07-27)

**Added**

- Six migrations (21–26): leave types/policies/effective-dated rules with
  8-level scope resolution, leave years, immutable `leave_ledger`,
  rebuildable projections + `reconcile_leave_balances`, shutdown periods,
  special days, employee calendar assignments, `calc_leave_days`; leave
  requests with per-day charge lines, cancellations, adjustments,
  carry-forwards, encashments; shift templates/patterns, rosters,
  assignments, swaps; raw clock events, attendance records/breaks/
  corrections, absences/explanations/return-to-work; overtime
  types/requests/records, TOIL ledger, attendance imports; RLS on all 30
  Phase 3 tables + 12 new permissions.
- Atomic SQL operations: `submit_leave_request`, `decide_leave_request`,
  `request_leave_cancellation`, `decide_leave_cancellation`,
  `decide_leave_adjustment`, `run_leave_accrual`, `run_leave_carry_forward`,
  `run_carry_forward_expiry`, `derive_attendance`, `record_clock_event`,
  `decide_attendance_correction`, `publish_roster`, `decide_shift_swap`,
  `decide_overtime_request`, `detect_absences`, `finalise_attendance`,
  `toil_balance`.
- Application: `/leave`, `/leave/calendar`, `/leave/admin`, `/attendance`,
  `/attendance/admin` (incl. CSV import), `/attendance/rosters` (+ editor),
  `/approvals` (five queues), `/reports/time` (six tabs, audited exports),
  dashboard "Time & leave today" section.
- Scheduled jobs at `POST /api/jobs/<job>` with `CRON_SECRET`, recorded in
  `job_runs` with per-period logical keys.
- Tests: pgTAP suites 07–09 (+57 assertions, 160 total), HTTP harness
  `verify-live5.mjs` (+27 checks, 105 total).
- Documentation: implementation report (docs/32), live-verification report
  (docs/33), and guides 34–41 (leave calculation, policy configuration,
  attendance administration, shifts and rosters, overtime and TOIL,
  attendance import, accrual-job operations, leave reconciliation).

**Fixed**

- Attendance schedules were built in UTC rather than the company timezone,
  misstating late/early/overtime minutes (migration 25).
- Line managers, supervisors and department managers held company-wide
  `leave.read`/`attendance.read`; visibility is now hierarchy-only
  (migration 26).
- `submit_leave_request` failed to parse a unary minus before `case`.
- Seed used an invalid `raw_clock_events.source` value.
- Two report helpers assumed non-null employee numbers.

**Security**

- Ledger, TOIL ledger and raw clock events are append-only with no UPDATE or
  DELETE policies; self-approval is refused in SQL for leave, cancellations,
  corrections, overtime and swaps; payroll-consumed overtime is immutable
  via `locked_by_payroll`; no attendance status ever triggers pay deduction
  or discipline automatically.


### Added

- **2026-07-27 — Phase 2 Core HR implemented and live-verified** (docs/30,
  docs/31): employee master + gated identity details, effective-dated
  contracts/assignments with reporting-cycle guard, append-only movement
  history, qualifications/skills/languages/memberships/experience/notes,
  private document management (versions, 60-s signed URLs, access logs,
  required-document rules, sensitivity tiers), creation wizard (drafts,
  duplicate review, atomic finalisation), directory, org chart, Core HR
  dashboard, employee/manager self-service, transactional idempotent
  data-change workflow with notifications, CSV/XLSX imports with
  all-valid-or-nothing commits. Migrations 0013–0020; permissions
  +approve_changes/+import/+read_notes_confidential; company-wide
  employees.read removed from reporting-line manager roles. Quality gate:
  lint 0, types 0, unit 25/25, build 36 routes, pgTAP 103/103, live
  harnesses 78/78 (+27 documents E2E). Fixed live: INSERT…RETURNING
  snapshot denials ×3 (ADR-011), seed archive gap, dialog lint patterns.

- Initial HRMS Claude Code execution kit.
- **2026-07-24 — Phase 1 Foundation implemented:**
  - Next.js 16 + strict TypeScript + Tailwind v4 + shadcn/ui application scaffold with lockfile.
  - Nine database migrations: app helpers, multi-company organisation structure (organisations → companies → branches/locations/divisions/departments/teams/cost centres/job families/grades/positions/headcount/reporting lines/calendars/holidays), identity & access (profiles, roles, permissions, role_permissions, user_roles, company/branch/department scopes, delegated approvals, login history, security events), immutable audit log, workflow foundation, notifications (+preferences, deliveries), scheduled-job ledger, effective-dated system settings, numbering sequences, public RPC surface, and the seeded permission catalogue (57 permissions) with 20 default system roles.
  - RLS enabled with deny-by-default policies on all 39 Phase 1 tables; access decisions centralised in `app.*` SECURITY DEFINER helpers.
  - Authentication: sign-in, sign-out, forgot/reset password, invite acceptance (`/welcome`), email-link verification route, session-refresh proxy, active-user enforcement, login history recording, deactivated-account blocking.
  - Responsive shell: permission-aware sidebar navigation, mobile sheet nav, company switcher (validated httpOnly cookie), notification bell with always-visible unread count, profile menu, light/dark theme.
  - Organisation management: companies (+group organisation bootstrap), branches & locations, departments/divisions/teams/cost centres, job grades & families, positions with effective-dated approved headcount, working calendars and public holidays — all with validation, permission checks, audit, and archive-not-delete.
  - Users & access administration: invitations (Supabase admin invite), role assignment with optional company binding, company scope grants, deactivation/reactivation with auth ban, all audited.
  - Audit log viewer with filters, pagination, and detail dialogs.
  - Notifications centre with mark-as-read/mark-all-read; per-category notification preferences.
  - Effective-dated system settings UI; scheduled-jobs registry view; own-profile management.
  - Fictional development seed (1 group, 3 companies, structure, 8 role-assigned users) and pgTAP RLS test suites.
  - Unit tests (validation, permission-filtered navigation, log redaction, error mapping) — 19 passing.

### Quality gate — 2026-07-24 (Phase 1)

- `npm run lint` — pass (0 problems)
- `npm run typecheck` — pass (0 errors)
- `npm test` — pass (4 files, 19 tests)
- `npm run build` — pass (20 routes; data routes dynamic, shell routes static)
- Runtime smoke test — unconfigured deployment redirects to `/setup-required` (307→200) as designed
- `npx supabase test db` (pgTAP RLS suites) — **Blocked (BLK-001: no Supabase credentials / no Docker)**; suites written in `supabase/tests/`

### Live verification — 2026-07-25 (Phase 1, hosted dev project)

- Linked the IHRMS Development Supabase project; applied all migrations via
  CLI; loaded fictional seed; generated DB types from the live schema
  (`database.types.ts` + alias shim, replacing hand-written types per ADR-006).
- pgTAP suites (hosted): **70/70** — RLS on all 39 tables, cross-company
  isolation, protected profile columns, sensitive-permission boundaries.
- HTTP live harnesses (`scripts/verify-live*.mjs`): **46/46** — per-role nav
  filtering, data scoping, direct-URL denial, deactivation enforcement,
  recovery and invite flows, role-assignment RLS.
- Browser UI walkthrough: login, live dashboards, company switching, branch
  CRUD + archive/restore with audit rows, notifications mark-read, settings
  creation, responsive layouts.
- Auth config via Management API: site URL, redirect allow-list, public
  signups disabled.
- Full report: `docs/27_PHASE1_LIVE_VERIFICATION_REPORT.md`. Quality gate
  re-run green (lint, typecheck, 21 unit tests, production build).

### Changed

- `uuidSchema` now uses `z.guid()` (ADR-010).
- Navigation config uses string icon names resolved client-side
  (`nav-icons.ts`) — RSC serialisation fix.
- Seed auth users include empty-string token columns for GoTrue
  compatibility; `crypt`/`gen_salt` schema-qualified.

### Fixed

- **D1:** Missing table privileges for API roles → migration
  `20260724000011_grants.sql` (explicit grants + default privileges).
- **D2:** Functions executable by `anon` via PUBLIC default → migration
  `20260724000012_function_privileges.sql` (deny-by-default EXECUTE).
- **D4:** Next 16 RSC error passing icon components from server layout to
  client nav (broke all authenticated pages on first live run).
- **D5:** zod v4 `z.uuid()` rejecting Postgres-valid seed ids (broke forms
  referencing seeded rows).
- Sign-in failures now logged with redacted structured context.

### Security

- anon role: no table access, no function execution (verified by pgTAP).
- Public signups disabled on the dev project; IHRMS is invite-only.
- Database URL normaliser avoids credential exposure while fixing encoding.

- All Phase 1 tables protected by RLS; audit/login/security-event tables are append-only (trigger-enforced).
- Service-role usage confined to `src/lib/database/admin.ts` (`server-only`); redacted structured logging masks identity/bank/salary/medical/case keys.

## Release template

## [Version] — YYYY-MM-DD

### Added
### Changed
### Fixed
### Security
### Database migrations
### Configuration changes
### Known limitations

## [0.8.0] — 2026-07-29 — Phase 8: reporting, search and the assistant

### Added
- Governed metric catalogue: 10 metrics carrying `definition`, `method` and, where the figure misleads without one, a `caveat`. Rendered next to every number.
- Report catalogue: 8 reports, each naming a `SECURITY INVOKER` database function rather than storing SQL. The same report returns different rows to different people.
- CSV export, re-run server-side under the exporter's own access and recorded in an append-only log before the file is produced.
- Permission-filtered global search (`/search`) and the HR assistant (`/assistant`).
- AI tool layer: five `SECURITY INVOKER` functions, conversations and append-only messages with provenance, refusal patterns stored as data, feedback including an `unsafe` rating.
- Notification category catalogue with mandatory categories that must state why they are mandatory.
- Report scheduling with per-recipient permission checks at send time, wired into `/api/jobs/report-schedules`.

### Changed
- `app.notify_user` now honours `notification_preferences`, which had existed since Phase 1 and been read by nothing.
- `assets.read` and `training.read` narrowed to administrative grants; the assets policy widened so an asset issued to you, or to someone who reports to you, is visible without it.

### Fixed
- `ai_check_request` failed at runtime on an ambiguous column, so every refusal path was inoperative.
- The assistant offered an ordinary employee no tools at all, because `ai_my_summary` sat behind `employees.read`.
- "Who should we make redundant?" was not caught by the employment-decision guard.
- Mandatory notifications forced every channel on rather than the category's declared ones.

### Security
- An ordinary employee could read the whole asset register — serial numbers, purchase costs and holders — and every colleague's training results. Fifth occurrence of the same class of defect; now audited rather than patched, with `app.company_wide_read_grants()` asserted by pgTAP.
- Disciplinary, grievance and whistleblowing records are absent from search entirely: a result count alone would disclose that a case exists.
- An AI conversation is readable only by the person who had it, including by a super administrator.

### Database migrations
`20260728000073` – `20260728000081`.

### Known limitations
- Role dashboards do not yet show metric definitions (carried to Phase 9).
- The assistant console's client-side interaction is unverified in a real browser (R-030); everything beneath it is covered by pgTAP and the HTTP harness.
- Excel and PDF export are declared per report but only CSV is implemented.

## [0.9.0] — 2026-07-29 — Phase 9: production readiness

### Added
- `scripts/rehearse-migrations.mjs` — replays all 84 migrations into a throwaway database and reconciles nine inventories against development.
- `scripts/perf-audit.mjs` — unindexed foreign keys, unindexed RLS predicates, timings and table sizes.
- `scripts/a11y-audit.mjs` — structural accessibility across 12 routes.
- pgTAP suite 28: whole-database security invariants.
- `app.production_readiness()` and `supabase/checks/readiness.sql` — a computed go-live gate that exits non-zero while blockers remain.
- `docs/66_PHASE9_PRODUCTION_READINESS.md`, `docs/67_GO_LIVE_RUNBOOK.md`, `docs/68_PROJECT_COMPLETION_REPORT.md`.

### Fixed
- **Migrations did not replay onto an empty database.** Migration 40 recreated the Phase 2 `skills` tables, which had been dropped by hand during Phase 5. A first deployment would have lost 20 tables, 134 policies and 12 permissions — and kept `assets.read` granted to every role, because the migration that revokes it never ran.
- `/policies` skipped a heading level; the accessibility tool itself was wrong twice, reading only literal markup and so reporting missing headings on any page that streamed.

### Security
- `anon` reduced to no table privilege anywhere and exactly two functions (anonymous whistleblowing submit and reopen).
- TRUNCATE, TRIGGER and REFERENCES revoked from `anon` and `authenticated` on all 133 affected tables. **Row level security does not restrict TRUNCATE**, so these sat outside every policy in the system.
- Row level security now *forced*, not merely enabled, on all 263 tables.
- Every view required to be `security_invoker`, so none reads past the policies beneath it.

### Performance
- 393 indexes for join paths and RLS policy predicates; 0 unindexed policy predicates remain. 273 actor-column foreign keys (`created_by` and similar) deliberately left unindexed — written once, never filtered, and an index on each would be paid on every write across the schema.

### Database migrations
`20260728000082` – `20260728000084`, plus a correction to `20260728000040`.

### Known limitations
- **17 go-live blockers outstanding**, all configuration: placeholder statutory and travel rates, and nine seeded development accounts.
- Backup restore test, UAT, staging and production deployment, and monitoring need infrastructure access and authorisation — see the runbook.
- Load testing at realistic data volumes not done.
- Accessibility verified structurally only; contrast, focus order and keyboard behaviour are not claimed.

## [0.9.1] — 2026-07-29 — Zimbabwe statutory model and commissioning controls

### Added
- Distinct statutory rule types: `PAYE`, `AIDS_LEVY`, `NSSA_POBS`, `ZIMDEF_TRAINING_LEVY`, `NEC_OR_INDUSTRY_RULE`, driven by `statutory_rule_types` and `statutory_calculation_bases` catalogues. A new statutory rule is a row, not a code change.
- PAYE credits: `statutory_credit_types`, `statutory_rule_credits` (versioned with the tax table), `employee_statutory_credits`, and `payroll_tax_credits` itemised on the payslip.
- Commissioning workflow on statutory and travel rates: draft → verified → approved → superseded, with `entered_by`/`verified_by`/`approved_by` enforced as three different people, plus source document, publication date, environment scope, version and a checksum sealed on approval.
- `statutory_returns` — the artefact submitted to an authority, gated like every other output.
- Gates blocking payroll approval, locking, payment, payslip publication, bank file generation, accounting journals and statutory returns on uncommissioned rates, each naming the offending rules.
- `TEST PAYROLL — NOT FOR PAYMENT OR STATUTORY SUBMISSION` banner on any run calculated from uncommissioned rates, listing what is outstanding.
- `docs/PAYROLL_COMMISSIONING_CHECKLIST.md`; pgTAP suite 29 (36 assertions).

### Fixed
- **The AIDS levy was charged on PAYE before credits**, overstating it for every employee entitled to one. It is now charged on tax after credits, which is what the levy actually is.
- **ZIMDEF could not be expressed**: employer-only levies on the gross wage bill are now applied once per run, produce no employee deduction, and are shown separately on the run.
- The statutory-rule creation action stamped `approved_by` at creation — self-approval. It now creates a draft entered by the author.
- The checksum was recomputed when a band changed, so an edit updated the value meant to detect it. Sealed on approval.

### Changed
- `SSEC` and `LEVY` renamed to `NSSA_POBS` and `AIDS_LEVY`. Generic codes invite being applied to the wrong thing.
- `commission-rates.mjs` creates drafts only, and rejects an employee rate on a wage-bill levy, an AIDS levy not based on tax after credits, an NSSA rule with no ceiling, bands that start above zero, overlap, gap or fall as income rises, and any rate landing in a period already paid.
- `remove-dev-accounts.mjs` requires a declared production environment and refuses on demonstration companies, fictional domains, placeholder rates or test payroll runs; archives employee records rather than deleting them.

### Known limitations
- **No 2026 PAYE schedule has been supplied, so none is commissioned.** No statutory or travel figure in this repository is authorised.

## [0.9.2] — 2026-08-09 — UI refresh

Interface work only. No schema change, no permission change, no payroll
behaviour change. The 17 payroll commissioning blockers remain enforced.

### Added
- Design direction v2: navy sidebar, grey canvas, white panels, colour carried
  in icon tiles and status pills. `docs/UI_DESIGN_SYSTEM.md`.
- Five reserved `--status-*` token pairs and seven `--chart-*` hues, in both
  themes, distinct from one another.
- `StatusBadge` — one status treatment, always with an icon and the word, now
  in 73 files.
- `Callout` — one standing-notice treatment, 35 files. Not a live region by
  default; takes `live` for the cases that appear after an action.
- `DataTable` — server-rendered table with link-based sorting and paging, and
  stacked cards below `sm` built from the same column list. 26 list pages.
- `rowClassName` on `DataTable`, applied to the card as well as the row.
- Dashboard: three-column layout, stat cards with solid icon tiles,
  permission-filtered quick actions, and a self-scoped profile rail and month
  calendar.
- Chart palette module: semantic `SERIES` map, six-hue categorical ceiling that
  throws rather than cycling, and `NEEDS_SECOND_CHANNEL` for pairs that
  converge under colour vision deficiency.
- Documentation: component guide, navigation guide, dashboard design guide,
  chart colour guide, responsive design guide, accessibility report, this
  refresh's implementation report.
- 45 unit tests across the tone mapping, the palette, table params, the
  calendar and the callout primitive.

### Fixed
- **The `filled` status badge failed AA in dark mode** — 2.03–2.84:1 across all
  five tones. It paired the ink with a literal white, which works only in the
  theme it was checked in. Now paired with the surface token, 4.60–6.75:1 in
  both themes, and guarded by a test.
- **`--chart-2` through `--chart-5` were greyscale.** Four chart series
  rendering as four indistinguishable greys.
- **Eleven banners carried `role="alert"` on load-time content** — an assertive
  live region announcing what was already in the reading order.
- **The audit log lost its filters on page 2.** Its pager rebuilt the query
  string from a hand-written list of filter names.
- **Change requests could silently drop a row**, leaving the count above
  disagreeing with the list below.
- **`todayIso()` was called inside a row body** on improvement plans, so it ran
  once per plan and could straddle midnight partway down a list.
- **The employee directory reported "0 employees" for a page past the end**, and
  would have done the same for any other query failure. PostgREST answers an
  unsatisfiable range with `416 PGRST103` and nulls both `data` and `count`; the
  destructure ignored `error`. Now clamps to the last real page, and rethrows
  anything that is not a range error rather than reporting it as an empty
  workforce. `scripts/verify-pagination.mjs`.
- Quadratic row bodies on discipline, recruitment, performance and engagement —
  full array scans per row, now grouped once.
- An anchor nested inside an anchor on `/employees`, which broke hydration.
- `auth.getUser()` on the hot path replaced with `auth.getClaims()`, which
  verifies locally instead of calling the auth server. Server time roughly
  halved on every route; dashboard 1899ms → 671ms.

### Changed
- 21 `format.ts` modules converted from hardcoded palette classes to status
  tones. `BadgeStyle` is now `{ status, label, tone }`, spreadable straight
  into `StatusBadge`.
- 47 hand-rolled callout banners replaced.
- Seven duplicate mobile-card blocks deleted; one column list now produces both
  layouts.
- The uncommissioned-rates payroll disclaimer went from amber to critical and
  kept its heavier border.
- A substantiated whistleblowing report reads critical rather than green, with
  a warning triangle rather than a cross.
- An unsuccessful job applicant reads neutral, matching the domain's own
  "Not selected" wording, rather than destructive.
- The hierarchy-of-control colours on safety inspections are monotonic; a weak
  control previously looked *less* concerning than a moderate one.

### Accessibility
- `prefers-reduced-motion` is now honoured. The interface carried around forty
  transitions and several animations — dialog and drawer enter/exit, a spinner,
  a skeleton pulse — and no rule anywhere asked whether the reader wanted
  movement. Neutralised to a near-zero duration rather than `none`, so
  `transitionend` still fires and components waiting on it still unmount.
- `scripts/verify-accessibility.mjs` — 30 assertions: axe-core across six page
  shapes in both themes (0 violations), the mobile drawer keyboard walk-through,
  reduced motion, 200% zoom and forced colours.

### Removed
- `components/ui/states.tsx` — `RestrictedState` and `ErrorState`, added during
  this refresh and never called. `EmptyState` covered every case that arose.

### Known limitations
- `FilterBar` and `ChartCard` have one consumer each.
- No testing with a real screen reader, or with a person who uses one (R-039).
  The automated audit checks the accessibility tree, not comprehensibility.
- **The Vercel project has no Git connection.** Pushes do not deploy; releases
  are a manual `npx vercel --prod` until the GitHub App is authorised.

## [0.9.6] — 2026-08-21 — Only the real group remains

### Changed

- The three demonstration companies are **archived**, not deleted, and every
  operational row belonging to them is gone: attendance, leave, payroll runs,
  exports, notifications, assignments and contracts. 22 real companies are the
  only ones visible anywhere.
- **The default company is now the top of the viewer's tree**, not whatever
  sorts first by name. `companies[0]` was arbitrary and harmless across three
  companies; against the group it opened everybody on Continental Treasures
  Mining — a subsidiary four levels down — when they could see all 22. Now a
  group-scoped user opens on Ensign Holdings and a Tarand-scoped user opens on
  Tarand Investments, which is correctly their whole world.
- The nine development accounts are re-scoped to Ensign Holdings, which the
  closure turns into access across all 22. They have no employee records,
  because there are no employees — so every one of them exercises the
  "administrator with no employee record" shape.

### Why the companies are archived rather than deleted

Deletion was requested and **the system refuses it**, correctly.

`audit_logs` carries a `forbid_change` trigger — append-only, no update or
delete path, by design. The demonstration companies have 101 audit rows
between them and `audit_logs.company_id` is a foreign key to `companies` with
no delete action. So `delete from companies` cannot succeed unless that trigger
is disabled, and disabling it would mean an audit log an administrator can
erase, which is not an audit log.

The 80 employee rows are blocked the same way. They sit in archived companies,
so they appear in no screen, no switcher and no query — but they are still
there, and anybody with database access can see them.

That is the correct behaviour and it is worth stating plainly: **a record of
who changed what should outlive the thing it describes.** Deleting a company is
exactly the event somebody would later want the trail for.

### Added

- `scripts/remove-demo-companies.mjs` — fixed company list rather than a
  command-line argument, refuses on production, requires `--confirm`, and
  writes a full export first to an absolute path outside the repository.
  Deletes by fixpoint over the foreign-key graph rather than a hand-maintained
  table order.
- `scripts/scope-dev-accounts.mjs` — development only, refuses on production.

### Two harnesses can no longer verify anything

- `verify-pagination.mjs` needs employees to page through. All five assertions
  failed with "0 rows", which is indistinguishable from paging being broken. It
  now reports **NOT VERIFIED — the employee directory is empty** and still
  exits non-zero, because a green run would claim paging had been proved.
- The forced-colors check in `verify-accessibility.mjs` needs a status badge,
  which needs a grievance. Same treatment.

Neither was weakened to pass on empty data. A test that goes green without
testing anything is worse than one that fails.

### Known limitations

- **The walkthrough video and the published walkthrough page are now stale.**
  Both show Acacia Retail and 32 fictional employees. Re-record with
  `record-walkthrough.mjs` once there is real data.
- Nobody works at any of the 22 companies. Every screen is correctly empty.

## [0.9.5] — 2026-08-21 — The group is a tree

The real Ensign Holdings structure replaces three fictional companies, and the
schema learns that a group has levels.

### Added

- **Migration 112: `companies.parent_company_id` and `company_closure`.** The
  schema had one relationship — `organisation_id` — so every company was a
  sibling of every other and Ensign → Tarand Investments → Flora Gas could not
  be expressed. Four levels are now possible and two branches use them.
- **A scope on a parent company reaches its descendants.** This is a deliberate
  widening and the point of the migration: switching to Ensign Holdings shows
  the whole group, Tarand Investments shows its five, Ecomatt Foods shows its
  three. Nobody loses access; some gain the subtree below where they already
  were. Safe to apply before any parent is set — with a flat structure every
  closure is the company itself and behaviour is unchanged.
- **Closure table rather than a recursive query.** `in_company_scope` and
  `has_permission_in_company` are the only two functions that resolve company
  scope, and row level security calls them **once per row**. A recursive CTE
  inside them would walk the tree for every row read — the exact shape
  migrations 103, 104 and the load test each had to undo. The closure is
  rebuilt by trigger and read with one indexed join.
- **A cycle guard.** A parent that would make a company its own ancestor is
  refused. A cycle in an access-control tree is not a data-quality problem, it
  is an outage.
- **`scripts/seed-group-structure.mjs`** — 22 companies, idempotent on company
  code. A script rather than a migration because company records are
  operational data HR maintains through `/organisation/companies`; a migration
  would fight the screen. Migrations own the shape, this owns the content.
- **pgTAP suite 32**, 18 assertions. Half of them assert the widening; the
  other half assert that it reaches **nothing else** — not a sibling branch,
  not the parent above. A widening of an access rule is only correct if the
  refusal is tested beside it.
- The company switcher renders the tree, indented by depth. A flat
  alphabetical list was fine for three companies; at twenty-two across four
  levels, "Ecomatt Butcheries" between "Ecomatt Farm" and "Flora Gas" tells you
  nothing about which business it belongs to.

### Three defects caught before they shipped

- **The blanket revoke took the application down.** `revoke all ... from
  authenticated` on the two scope functions looked like hardening. A row level
  security policy is evaluated as the **querying** role, and these two appear
  in policies on nearly every table — so every read failed with "permission
  denied for function in_company_scope". `has_permission` and `is_active_user`
  had always been granted to `authenticated` for exactly this reason.
- **A data-modifying CTE cannot see its own sibling.** `rebuild_company_closure`
  had the delete and the insert as branches of one CTE. Both read the same
  snapshot, so the insert never saw the delete and the second rebuild failed on
  the primary key. Two statements.
- **A new table in `public` starts wide open.** Supabase's default privileges
  grant ALL on it to `anon` and `authenticated`, TRUNCATE and REFERENCES
  included. The security suite's "anon holds no table privilege anywhere in
  public" caught it.

### Known limitations

- **Nobody works at any of these companies yet.** The structure exists and is
  empty. The 80 fictional employees still belong to the three demonstration
  companies, which are left in place rather than deleted.
- Group-wide staff — HR, IT, the finance director — are modelled by an employee
  record at Ensign Holdings plus a scope there, which the tree then extends
  over the whole group. That works today and has not been populated.

## [0.9.4] — 2026-08-20 — The load test was measuring the wrong queries

No schema change beyond the load-test generator, no permission change, no
payroll behaviour change. The 17 payroll commissioning blockers remain enforced
and were worked *inside* rather than around.

`load_tested_at_target_volume` is one of only two blocking go-live gates that
are engineering's own and unevidenced. Going to close it turned up that the
evidence it would have been closed on was partly fictional.

### Found

- **Four of the sixteen operations ran a query the application does not.**
  `pending_approvals` filtered `status = 'submitted'`, a value the table's CHECK
  constraint does not permit — it could not have matched a row at any volume,
  against any quantity of data, and it reported 0.1ms as a pass three times.
  `employee_payslips` read a whole company's payslips where `/my/payslips` reads
  one employee's published ones. `on_leave_today_tile` counted where the
  dashboard selects. And `attendance_month_summary` aggregated a company's month
  — which no screen and no report function does at all.
- **Five operations read tables the generator never populated**, answering from
  empty in ~0.1ms. The document said outright they were "not evidence" and then
  listed them in the results table beside the real ones with the same `ok`.
- **At 12 iterations, p95 and p99 were the same number.** `ceil(0.95 × 12)` and
  `ceil(0.99 × 12)` are both 12, so both columns reported the slowest of twelve.
  The document has claimed to report p50/p95/p99 since it was written.
- **A month-boundary artefact.** `attendance_month_summary` was first measured
  on 2026-08-04, when only three days of generated attendance fell inside the
  current month. The same query on the 20th aggregates six times the rows. It
  read 0.1ms then and 4440ms now with nothing about the system having changed.

### Fixed

- All four operations rewritten against the screens that issue them.
  `attendance_month_summary` replaced by the query `/attendance` runs, with a
  250ms budget **declared before the replacement was first measured** — a new
  threshold for a new operation, not an adjusted one for an old.
- Generator builds leave, notifications and payslips. At 10,000 employees:
  10,000 leave requests over a 90-day window with a realistic status mix, 500
  unread notifications, 60,000 payslips across six monthly periods.
- Iterations 12 → 30. p95 and p99 are now distinct in all 48 measurements.
- Teardown extended to the six new tables, and verified empty afterwards rather
  than assumed. It also stopped printing "company removed" when it had removed
  nothing.

### Measured — 2026-08-20, 30 iterations, three volumes

**16 of 16 within budget at 1,000, 5,000 and 10,000 employees.** Full
p50/p95/p99 table in `LOAD_TEST_RESULTS.md` §2.

Two rows there are not a clean pass and are called out as such: `attendance_day`
meets its p95 budget at 409ms but has a p99 of 609ms against a 500ms budget, and
it is what an attendance administrator hits every morning. `employee_payslips`
returns 0.1ms because it **correctly returns nothing** — publication is a
commissioning blocker, so no published payslip can exist. The generator loads
60,000 unpublished ones so the scan runs through a real index against a
populated table, but that operation stays partially unevidenced by design.

### Found, not fixed — R-042

- **The aggregate nothing runs is the expensive one.** 4440ms p95 at 10,000
  employees against a 1500ms budget: three row-level-security subqueries
  evaluated once per row, 252,439 buffer hits on a 13,000-row scan. All three
  predicates take a column, so unlike the employee policies in migration 104
  they cannot be hoisted, and the costliest — a `STABLE SECURITY DEFINER`
  four-way join — sits last in the `OR` chain, so for an administrator all three
  run for every row. Kept in `LOAD_TEST_RESULTS.md` §7 as a warning for whoever
  builds a company-wide attendance report. Not fixed: reordering the `OR`
  cheapest-first is semantics-preserving and would help, but it changes an RLS
  policy and no screen is waiting on it.

### Known limitations

- The gate stays `not_evidenced`. Nothing fails, but this is single-threaded,
  read-only, against generated data in one company with one department.
  Concurrency, write throughput, real data skew and the application layer are
  all unmeasured.
- A load test measures the queries you give it. For six weeks this one reported
  sixteen green operations, four of which no screen runs and five of which read
  empty tables, and every check in the project agreed with it.

## [0.9.3] — 2026-08-17 — Restore drill and monitoring

The two infrastructure blockers from the go-live register. No schema change, no
permission change, no payroll behaviour change. The 17 payroll commissioning
blockers remain enforced. **Neither gate is closed by this work** — both needed
something that did not exist before they could even be attempted, and that is
what was built.

### Added

- `scripts/backup-restore-drill.mjs` — a logical restore drill in four phases:
  export the source, rebuild an empty database from the 110 migrations, load
  the export back, reconcile. Measured 224.9s end to end for 3617 rows across
  181 populated tables; row counts matched on all 181, tables 285 vs 285,
  policies 916 vs 916, row level security on for every restored table.
- `scripts/check-signals.mjs` — computes nine of the fifteen signals in
  `MONITORING.md` against their stated thresholds. Exit 1 when any is firing,
  `--json` for a monitor. Signal 4 derives each job's expected cadence from
  `vercel.json`, refusing any cron shape it does not recognise rather than
  guessing a period and manufacturing a false alert.
- `GET /api/health` (liveness) and `/api/health?deep=1` (readiness). Readiness
  answers **503**, not 200 with a sad body, because most monitors alert on
  status code and never parse a response. Exempted from the auth proxy for the
  same reason the job routes are: a monitor has no session, and a redirect to
  the sign-in page would report the system healthy in any state whatever.
- `scripts/lib/platform-baseline.mjs` — the platform-object baseline, now
  imported by both the migration rehearsal and the restore drill. The drill's
  private copy had already drifted and lost the storage tables.

### Fixed

- `role="status"` on the streaming skeleton in `app/(app)/loading.tsx`. It
  carried `aria-busy` and `aria-label` on a bare div, which ARIA prohibits
  naming — so it was both a WCAG failure and silently ineffective: nothing
  announced that the page was loading. Missed by every earlier audit because
  the markup only exists mid-stream.
- The accessibility harness waited on `domcontentloaded` and so sometimes
  audited the skeleton rather than the page; it now waits for `aria-busy` to
  detach. Both browser harnesses raise Playwright's 30s navigation ceiling to
  90s — a timeout there aborted the run before any check and looked like a
  product failure. Four consecutive clean runs.
- `--destructive` darkened from L=0.577 to L=0.545. The shadcn default is only
  legible on white: 4.77:1 on `--card` but **4.41:1 on `--background` and
  4.38:1 on `--muted`**, so every `text-destructive` outside a card failed
  WCAG AA — twenty-odd of them marking overdue dates in tables. Now 5.23 /
  4.84 / 4.80, and white-on-destructive buttons improve from 4.77 to 5.23.

### Found and fixed — R-040

- **Migration 111 creates `public.rls_auto_enable` and the `ensure_rls` event
  trigger**, which existed in the live database and in no migration. A
  `SECURITY DEFINER` function on `ddl_command_end` that enables row level
  security on any new `public` table; without it, a database rebuilt from this
  repository loses the guard and the next table created without an explicit
  `enable row level security` is readable by anyone. Invisible to every other
  check in the project, because they all run against the live database where
  it is present.

  The body is reproduced byte for byte rather than improved — a better version
  would leave the rebuilt database still differing from the running one, only
  in a way nobody had written down. Numbered 111 rather than early, because
  creating the trigger first would change how a hundred existing migrations
  behave. The trigger creation is guarded, so it applies cleanly to a database
  that already has it.
- **pgTAP suite 31**, 11 assertions. Ten check that the function and trigger
  exist, are enabled, are bound to each other, are `SECURITY DEFINER` with a
  pinned `search_path`, and are not executable by `anon` or `authenticated`.
  The eleventh creates a table without asking for RLS and checks that
  something else did — the only one of them that would have caught R-040 in a
  rebuilt database, since the old one had the function and trigger too.
  Confirmed load-bearing: with the trigger dropped in a rolled-back
  transaction, the same probe returns false. 709 assertions to 720.
- **The drill now counts event triggers.** It caught R-040 only because the
  *function* was missing as well. Event triggers are database-scoped and belong
  to no schema, so an inventory of tables, policies and functions cannot see
  them — a missing trigger with the function present would have reported a
  clean restore of a database with no RLS guard. Supabase's own
  `supabase_admin`-owned platform triggers are excluded.

  Drill after the fix: 243/243 functions, 1/1 event triggers, 285/285 tables,
  916/916 policies, row counts matching on all 181 populated tables, 238.0s.
  A database rebuilt from migrations alone now returns `relrowsecurity = true`
  on a new public table, where the identical probe returned false before.

### Measured and monitored, decision outstanding — R-041

- **`scripts/check-backups.mjs`** reads the Supabase Management API and asserts
  six things about the backup posture: backups exist, PITR state, the newest is
  within cadence, all completed, no gap in the series, retention depth. Exit 1
  on failure, `--json` for a monitor, project reference redacted so the output
  is safe to paste into a ticket. Added to `MONITORING.md` as **signal 16**.

  Two of the six fail today: **PITR is disabled**, and there is a **48-hour gap**
  between 2026-08-10 and 2026-08-12. That gap is the point. Seven backups in a
  seven-day window reads as seven days of coverage, so the measured worst-case
  recovery point is 48 hours against the 24 the schedule implies — and nothing
  detected the miss. A person found it by hand while investigating something
  else.

  **Kept a separate script from `check-signals.mjs` on purpose.** It needs
  `SUPABASE_ACCESS_TOKEN`, a personal access token for the whole Supabase
  account. Folding that into the signals check would put an account-wide
  credential wherever that ends up scheduled, to run a check that needs to run
  once a day.
- **8 unit tests** in `tests/unit/backup-posture.test.ts`. Only the gap
  assertion has ever fired against real data; a check whose alarm nobody has
  heard is exactly what `MONITORING.md` §3 warns about. The others are
  exercised against synthetic series — a stalled schedule, a merely-late backup
  that must *not* fire, a `FAILED` backup occupying a retention slot, a shrunken
  window, and an empty series. 223 unit tests to 231.
- **`BACKUP_RESTORE_DRILL.md` §1 is no longer empty.** It now records what the
  current configuration actually gives you and what a lost day costs: one
  attendance record per active employee per working day — which feeds payroll,
  cannot be reconstructed from memory, and whose source data has already left
  the biometric device — plus every leave approval people have acted on, and
  the audit trail, which cannot be rebuilt because rebuilding it is precisely
  what it exists to prevent.

### Found, not fixed

- **Point-in-time recovery is still off, and that is a decision, not a task.**
  Enabling it is a paid-tier setting on the Supabase project with a budget
  owner. No RPO or RTO target has been agreed either, so no drill can currently
  fail. Recommendation recorded: enable PITR before production payroll runs,
  because a payroll cycle is where "we lost a day" stops being an inconvenience
  and becomes a group of people not paid the right amount. **R-041 stays
  open.**

### Known limitations

- The drill restores from a **logical export**, not from a Supabase physical
  backup. It proves the migrations reconstruct the schema and that the data
  round-trips; it does not prove the platform's backups are restorable. That
  half needs a person, a scratch project and the dashboard.
- No RPO or RTO target has ever been agreed, so no drill can currently *fail*.
- `check-signals.mjs` is not scheduled and its output reaches nobody. Signals
  1, 2, 10, 11 and 14 remain outside it — 10 and 11 live in Supabase auth and
  PostgREST logs, 14 needs `pg_stat_statements`.
- Against the development database the check reports 6 ok and 3 firing; all
  three are environmental. Vercel crons do not run against it, so every job is
  268–316 hours stale (signal 4) and the export sweep has consequently left 8
  artefacts past expiry (signals 7 and 15, which agree exactly).
- Both `backup_restore_drill` and `monitoring_and_alerting` stay
  `not_evidenced`.
