# Implementation Roadmap

## Phase 0 — Discovery

Inspect repository and Supabase, confirm product/branding, inventory data and policies, confirm environments, initialise status, traceability, decisions, and risks.

## Phase 1 — Foundation

Architecture, authentication, profiles, roles, permissions, scopes, organisation, RLS, audit, settings, workflow, notifications, layout/navigation, and quality checks.

**Exit:** foundation permission tests pass for employee, manager, HR, payroll, IT, auditor, inactive user, and cross-company access.

## Phase 2 — Core HR

Employee master/history, contracts, assignments, compensation, documents, organisation chart, self-service foundations, and imports.

**Exit:** data persists, audits, masks, exports safely, and respects scope.

## Phase 3 — Leave and attendance

Calendars, holidays, leave policies/ledger/accrual/requests, attendance, absence, shifts, rosters, overtime, reports, and reconciliation.

**Exit:** critical leave tests and ledger reconciliation pass.

## Phase 4 — Payroll

Configuration, effective-dated rules, sources, calculation, snapshots, exceptions, approval, lock/reopen, outputs, loans, advances, benefits, and reports.

**Exit:** parallel payroll and control reconciliation signed off in staging.

## Phase 5 — Talent

Recruitment, onboarding, probation, performance, improvement plans, training, skills, succession, and career.

## Phase 6 — Employee relations

Discipline, grievances, whistleblowing, safety, policies, acknowledgements, and highly restricted storage/access.

## Phase 7 — Supporting operations

Assets, travel, expenses, helpdesk, engagement, offboarding, and document generation.

## Phase 8 — Intelligence and analytics

Metric catalogue, dashboards, reports, exports, search, AI tools, AI assistant, evaluations, scheduled reports, and approved anomaly analytics.

## Phase 9 — Production readiness

Regression, security, performance, accessibility, migration rehearsal, parallel reconciliation, restore test, UAT, configuration review, deployment, monitoring, and documentation.

Do not bypass unfinished security or integrity controls to start a later phase.
