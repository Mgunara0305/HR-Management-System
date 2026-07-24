# Project Status

Allowed states: `Not started`, `In progress`, `Implemented`, `Tested`, `Completed`, `Blocked`.

Last updated: 2026-07-24 (Phase 1 implementation batch).

## Blockers

- **BLK-001 — No Supabase project credentials.** `.env.local` has no
  `NEXT_PUBLIC_SUPABASE_URL` / keys, and Docker is not installed on this
  machine, so the local Supabase stack cannot start either. Migrations,
  seed, pgTAP RLS suites, and end-to-end auth flows are written but cannot
  execute against a live database. **Missing input:** Supabase project URL,
  anon key, service-role key (or Docker Desktop for the local stack).
  **Safe temporary behaviour:** the app detects missing configuration and
  serves an operational `/setup-required` page instead of failing.
- **BLK-002 — Email delivery unconfigured.** Password reset and invitation
  emails require Supabase Auth SMTP (or provider keys in `.env`). Flows are
  implemented and degrade with clear error messages.

## Phase 0 — Discovery

- [x] Repository inspected — kit docs only; no prior code (Completed)
- [x] Supabase inspected — no project linked; recorded as BLK-001 (Completed)
- [x] Existing functionality inventoried — none pre-existing (Completed)
- [x] Data sources and policies inventoried — none supplied yet; import templates in `templates/imports` (Completed)
- [x] Branding and product name confirmed — temporary values from master prompt (IHRMS) (Completed)
- [ ] Local, staging, and production environments confirmed — **Blocked (BLK-001)**
- [x] Risks, decisions, and traceability initialised (Completed)

## Phase 1 — Foundation

- [x] Architecture and repository standards — strict TS, domain folders, stable error codes, redacted logging, quality-gate scripts (Implemented)
- [x] Authentication and profiles — sign-in/out, reset, invite acceptance, session proxy, active-user checks, login history (Implemented; live-flow verification Blocked on BLK-001)
- [x] Roles, permissions, and scopes — 57-permission catalogue, 20 system roles, company/branch/department scopes, delegated-approvals table (Implemented)
- [x] Multi-company organisation — group, companies, locations, branches, divisions, departments, teams, cost centres, job families, grades, positions, headcount, reporting lines, calendars, holidays (Implemented)
- [x] RLS framework and tests — policies on all 39 tables; pgTAP suites written (Implemented; execution Blocked on BLK-001)
- [x] Audit framework — append-only `audit_logs` + definer writer; wired into every mutating action (Implemented)
- [x] Workflow foundation — definitions/steps/instances/actions tables + RLS (Implemented; first consumer is leave in Phase 3)
- [x] Notifications foundation — table, preferences, deliveries, unread badge, centre, mark-read (Implemented)
- [x] Settings — effective-dated `system_settings` + resolution function + UI; numbering sequences (Implemented)
- [x] Responsive shell and navigation — permission-aware sidebar, mobile nav, company switcher, notification bell, profile menu, dark mode (Implemented)
- [x] CI/quality checks — lint, typecheck, vitest (19 tests), production build scripts (Implemented; see Phase 1 gate results in docs/20_CHANGELOG.md)

Phase 1 exit criterion (foundation permission and cross-company tests pass)
is **Blocked on BLK-001** for live execution; the test suites themselves are
complete in `supabase/tests/`.

## Phase 2 — Core HR

- [ ] Employee master
- [ ] Contacts, dependants, beneficiaries
- [ ] Contracts and assignments
- [ ] Compensation and bank/statutory details
- [ ] Qualifications, skills, and experience
- [ ] Employee history
- [ ] Private documents
- [ ] Organisation chart
- [ ] Employee/manager self-service foundations
- [ ] Imports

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
