# Project Status

Allowed states: `Not started`, `In progress`, `Implemented`, `Tested`, `Completed`, `Blocked`.

Last updated: 2026-07-27 (Phase 2 completed and live-verified — docs/30, docs/31).

## Blockers

- **BLK-001 — RESOLVED 2026-07-25.** Development Supabase project linked;
  all 12 migrations applied via CLI; seed loaded; 70/70 pgTAP assertions and
  46/46 HTTP live-verification checks pass against the hosted database.
  Docker remains unavailable, so `supabase test db` runs are substituted by
  `scripts/run-pgtap.mjs` against the hosted dev project.
- **BLK-002 — Email delivery unconfigured (open, non-blocking for dev).**
  Supabase built-in SMTP only delivers to project-team addresses. Reset and
  invite flows verified end-to-end with admin-generated links. Configure
  production SMTP before UAT.

## Phase 0 — Discovery

- [x] Repository inspected — kit docs only; no prior code (Completed)
- [x] Supabase inspected — no project linked; recorded as BLK-001 (Completed)
- [x] Existing functionality inventoried — none pre-existing (Completed)
- [x] Data sources and policies inventoried — none supplied yet; import templates in `templates/imports` (Completed)
- [x] Branding and product name confirmed — temporary values from master prompt (IHRMS) (Completed)
- [ ] Local, staging, and production environments confirmed — **Blocked (BLK-001)**
- [x] Risks, decisions, and traceability initialised (Completed)

## Phase 1 — Foundation

- [x] Architecture and repository standards — strict TS, domain folders, stable error codes, redacted logging, quality-gate scripts (**Completed**)
- [x] Authentication and profiles — sign-in/out, reset, invite acceptance, session proxy, active-user checks, login history (**Tested** live: browser + HTTP harnesses; report §5)
- [x] Roles, permissions, and scopes — 57-permission catalogue, 20 system roles, company/branch/department scopes, delegated-approvals table (**Tested**: pgTAP suites 02/04, harness role-write checks)
- [x] Multi-company organisation — full structure incl. calendars/holidays (**Tested**: UI CRUD + isolation checks; company scoping proven at SQL and HTTP levels)
- [x] RLS framework and tests — policies on all 39 tables (**Tested**: 70/70 pgTAP on hosted dev DB; Docker run substituted, see BLK-001 note)
- [x] Audit framework — append-only `audit_logs` (**Tested**: UI actions produced matching audit rows; append-only verified by pgTAP)
- [x] Workflow foundation — tables + RLS (**Implemented**; first consumer is leave in Phase 3)
- [x] Notifications foundation — badge, centre, mark-read (**Tested** live)
- [x] Settings — effective-dated values + UI (**Tested** live: company-scoped value created via UI)
- [x] Responsive shell and navigation (**Tested** live: desktop + mobile layouts, permission-filtered nav per role)
- [x] CI/quality checks — lint, typecheck, vitest (21 tests), production build (**Tested**; generated DB types in use)

Phase 1 exit criterion — foundation permission and cross-company tests pass —
**met on the live development database** (2026-07-25). Residual UAT items in
report §7. Phase 2 (Core HR) may begin.

## Phase 2 — Core HR

Completed 2026-07-27 — see docs/30 (implementation) and docs/31 (live
verification: pgTAP 103/103, HTTP harnesses 78/78).

- [x] Employee master — snapshot + gated identity table, wizard with drafts/duplicates/atomic finalisation (**Tested**)
- [x] Contacts, dependants, beneficiaries — incl. beneficiary percentage checks (**Tested**)
- [x] Contracts and assignments — effective-dated, one open primary, cycle-guarded reporting (**Tested**)
- [x] Compensation and bank/statutory details — **deferred by design to Phase 4** (permissions reserved: employees.read_bank/read_compensation etc.; no salary fields exposed in Phase 2)
- [x] Qualifications, skills, and experience — plus languages and memberships (**Tested**)
- [x] Employee history — single append-only ledger for all movement types; idempotent change application (**Tested**)
- [x] Private documents — no-client-policy bucket, 60-s signed URLs, versions, access logs, required-doc rules, sensitivity tiers (**Tested**)
- [x] Organisation chart — real assignments, vacant positions, acting badges (**Tested**)
- [x] Employee/manager self-service foundations — /my/profile, /my/team, /my/documents, change requests (**Tested**)
- [x] Imports — resumable wizard, all-valid-or-nothing commit via finalize_employee (**Implemented**; UI click-through listed for UAT)

## Phase 3 — Leave and attendance

- [ ] Working calendars and holidays
- [ ] Leave types, policies, versions, and assignments
- [ ] Leave ledger and balance reconciliation
- [ ] 2.5-day monthly accrual job
- [ ] Leave request and approval/cancellation
- [ ] Leave calendars and reports
- [ ] Attendance and raw events
- [ ] Absence explanations and reviews
- [ ] Shifts and rosters
- [ ] Overtime
- [ ] Critical leave and attendance tests

## Phase 4 — Payroll

- [ ] Payroll configuration and periods
- [ ] Effective-dated rules
- [ ] Earnings, deductions, and contributions
- [ ] Source imports
- [ ] Calculation and snapshots
- [ ] Exceptions/anomalies
- [ ] Approval and lock
- [ ] Controlled reopen
- [ ] Payslips
- [ ] Bank file
- [ ] Accounting journals
- [ ] Reports and reconciliation
- [ ] Benefits, loans, and advances
- [ ] Parallel payroll sign-off

## Phase 5 — Talent

- [ ] Recruitment
- [ ] Onboarding
- [ ] Probation
- [ ] Performance reviews
- [ ] Improvement plans
- [ ] Training and skills
- [ ] Succession and career

## Phase 6 — Employee relations

- [ ] Discipline
- [ ] Grievances and whistleblowing
- [ ] Health and safety
- [ ] Policies and acknowledgements
- [ ] Restricted storage/access tests

## Phase 7 — Supporting operations

- [ ] Assets
- [ ] Travel and expenses
- [ ] HR helpdesk
- [ ] Engagement
- [ ] Offboarding
- [ ] Document/letter generation

## Phase 8 — Intelligence and analytics

- [ ] Governed metric catalogue
- [ ] Role dashboards
- [ ] Report catalogue and exports
- [ ] Global search
- [ ] AI tool layer
- [ ] AI assistant
- [ ] AI evaluation and security tests
- [ ] Scheduled reports and analytics jobs

## Phase 9 — Production readiness

- [ ] Full regression
- [ ] RLS and permission suite
- [ ] Security testing
- [ ] Performance testing
- [ ] Accessibility testing
- [ ] Migration rehearsal and reconciliation
- [ ] Backup restore test
- [ ] User acceptance testing
- [ ] Zimbabwe configuration validation
- [ ] Staging deployment
- [ ] Production deployment
- [ ] Monitoring and support
- [ ] Documentation
- [ ] Final completion report
