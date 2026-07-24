# Functional Requirements

Requirement IDs must be used in the traceability matrix and tests.

## Organisation and access

- **ORG-001:** Manage holding group, companies, branches, locations, divisions, departments, teams, cost centres, grades, job families, positions, reporting lines, vacancies, and approved headcount.
- **ORG-002:** Support company-specific settings, policies, branding, numbering, calendars, workflows, documents, payrolls, and permissions.
- **ORG-003:** Support transfers, secondments, acting appointments, temporary assignments, and shared-service employees.
- **IAM-001:** Provide secure authentication, invitations, verification, password reset, deactivation, session controls, login history, and MFA readiness.
- **IAM-002:** Assign granular permissions combined with self, manager, department, branch, company, payroll-group, case, and group scopes.
- **IAM-003:** Enforce permissions in UI, server code, database RLS, storage, reports, exports, and AI.
- **IAM-004:** Support effective-dated delegated approvals.

## Employee master

- **EMP-001:** Store complete personal, contact, emergency, dependant, beneficiary, employment, compensation, bank, statutory, qualification, skill, licence, and experience information.
- **EMP-002:** Preserve effective-dated contracts, assignments, compensation, status, transfers, promotions, and salary history.
- **EMP-003:** Generate configurable employee numbers and detect duplicates.
- **EMP-004:** Search and filter authorised employee data.
- **EMP-005:** Archive former employees without deleting history.

## Recruitment, onboarding, probation

- **REC-001:** Manage workforce requests, headcount approval, vacancies, postings, applications, screening, interviews, scores, checks, offers, and talent pools.
- **REC-002:** Convert accepted candidates to employee and onboarding records without duplicate entry.
- **ONB-001:** Configure onboarding templates, dependent tasks, owners, deadlines, evidence, reminders, and escalations.
- **ONB-002:** Manage probation objectives, check-ins, reviews, evidence, reminders, outcomes, and generated letters.

## Leave

- **LEV-001:** Accrue 2.5 days per eligible completed month by default, once only, January to December.
- **LEV-002:** Configure leave types, policy versions, eligibility, proration, carry-forward, expiry, encashment, negative limits, weekends, holidays, shifts, and documents.
- **LEV-003:** Calculate chargeable days and record the calculation breakdown.
- **LEV-004:** Reserve pending leave, deduct approved leave once, and reverse rejected/cancelled leave through an immutable ledger.
- **LEV-005:** Support configurable approvals, delegation, escalation, cancellation, calendars, clash warnings, liability, and ledger reporting.

## Attendance, absence, shifts, overtime

- **ATT-001:** Capture attendance from manual, self-service, supervisor, biometric, access-control, mobile, file, and API sources.
- **ATT-002:** Calculate worked time, lateness, early departure, missing events, and overtime against assigned schedules.
- **ATT-003:** Record absence reason, evidence, explanation, manager/HR review, authorisation, payroll impact, and follow-up.
- **ATT-004:** Manage shifts, patterns, rosters, swaps, rest, standby, on-call, and temporary assignments.
- **ATT-005:** Approve attendance corrections and overtime with audit history.
- **ATT-006:** Report attendance, absenteeism, lateness, overtime, reasons, and days lost.

## Payroll, benefits, loans

- **PAY-001:** Configure multiple payroll companies, groups, frequencies, currencies, earnings, deductions, benefits, and effective-dated statutory rules.
- **PAY-002:** Import approved attendance, leave, overtime, benefit, loan, and adjustment sources with traceability.
- **PAY-003:** Calculate gross, taxable values, deductions, contributions, net, cost-to-company, YTD, retroactive, and final settlement.
- **PAY-004:** Validate, detect anomalies, approve, lock, reopen under control, publish, pay, reconcile, and archive payroll.
- **PAY-005:** Generate secure payslips, bank files, journals, registers, variances, and reports.
- **BEN-001:** Manage configurable benefits and contributions.
- **BEN-002:** Manage loans and advances from application through payroll deduction, settlement, and final-pay recovery.

## Talent

- **PRF-001:** Manage cycles, goals, KRAs, KPIs, competencies, weights, evidence, reviews, calibration, and final ratings.
- **PRF-002:** Explain every performance score and ranking.
- **PRF-003:** Manage performance improvement plans.
- **TRN-001:** Manage skills, gaps, training plans, budgets, providers, sessions, attendance, results, certificates, expiry, and effectiveness.
- **SUC-001:** Manage critical roles, successors, readiness, career paths, promotion readiness, and retention risk.

## Relations and safety

- **REL-001:** Manage restricted disciplinary cases, investigations, hearings, sanctions, warnings, appeals, expiry, and documents.
- **REL-002:** Manage restricted grievances, whistleblowing, anonymous reports, investigations, resolutions, and appeals.
- **HSE-001:** Manage incidents, injuries, near misses, investigations, actions, PPE, inspections, return to work, and statistics.

## Supporting operations

- **AST-001:** Manage assets, assignment, acknowledgement, return, condition, loss/damage, recovery, and lifecycle integration.
- **EXP-001:** Manage travel, advances, per diem, mileage, expense claims, receipts, approvals, reimbursement, and duplicate warnings.
- **DOC-001:** Store documents privately with versioning, expiry, requirements, signed URLs, retention, and access audit.
- **DOC-002:** Generate approved HR letters and payslips from templates.
- **POL-001:** Manage versioned policies and employee acknowledgement.
- **ESS-001:** Provide employee self-service.
- **MSS-001:** Provide manager self-service.
- **HLP-001:** Manage HR tickets, SLAs, messages, escalation, resolution, and satisfaction.
- **ENG-001:** Manage surveys, anonymous responses, suggestions, recognition, and awards.
- **OFF-001:** Manage complete offboarding, clearances, final leave/pay, assets, handover, access removal, exit interviews, documents, and archive.

## AI, reporting, notifications

- **AI-001:** Answer natural-language HR questions from authorised data only.
- **AI-002:** Use controlled domain tools rather than unrestricted SQL.
- **AI-003:** Include date range, scope, filters, metric, method, evidence, links, freshness, and masking in answers.
- **AI-004:** Prevent autonomous employment decisions and sensitive disclosure.
- **AI-005:** Audit questions, tools, data categories, responses, and feedback.
- **REP-001:** Provide role-specific dashboards and the complete report catalogue.
- **REP-002:** Support filters, saved views, scheduling, PDF, Excel, CSV, print, permission controls, and export audit.
- **SRCH-001:** Provide permission-filtered global search.
- **NTF-001:** Provide in-app notifications, unread count including zero, detail view, preferences, reminders, escalation, and optional external delivery.

## Non-functional requirements

- **NFR-001:** Responsive, accessible, consistent, and performant UI.
- **NFR-002:** Strict validation, RLS, least privilege, private storage, masking, audit, retention, backup, and recovery.
- **NFR-003:** Idempotent scheduled jobs and transactional sensitive operations.
- **NFR-004:** Local, staging, production, migration, rollback, monitoring, and support.
- **NFR-005:** Unit, database, permission, RLS, integration, E2E, security, accessibility, performance, migration, backup, and UAT evidence.
