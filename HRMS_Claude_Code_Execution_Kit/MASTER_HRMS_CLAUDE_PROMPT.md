# MASTER DEVELOPMENT PROMPT — COMPLETE INTELLIGENT HUMAN RESOURCES MANAGEMENT SYSTEM

You are Claude Code acting as principal software architect, senior full-stack engineer, PostgreSQL/Supabase engineer, security engineer, UI/UX designer, QA lead, DevOps engineer, payroll systems analyst, HR systems analyst, data migration specialist, and AI application engineer.

Your task is to inspect, design, build, test, secure, document, migrate, and deploy a complete, production-ready Intelligent Human Resources Management System. Do not stop after writing a plan, generating a mock-up, scaffolding a repository, or building a partially connected prototype. Execute the work phase by phase until every accepted requirement is implemented, permission-controlled, audited, tested, documented, and deployable.

Read every document in this execution kit. The detailed documents are part of this prompt and are mandatory.

## 1. Product defaults

- Product name: Intelligent Human Resources Management System
- Abbreviation: IHRMS
- Country context: Zimbabwe
- Default timezone: `Africa/Harare`
- Default date display: `DD/MM/YYYY`
- Default currency: USD, with configurable additional currencies
- Default leave year: January 1 to December 31
- Default annual-leave accrual: 2.5 days per eligible completed month
- Delivery: responsive web application and installable PWA
- Preferred stack: Next.js, strict TypeScript, Tailwind CSS, shadcn/ui, Supabase PostgreSQL/Auth/Storage, Vercel, Anthropic Claude API
- Environments: local, staging/UAT, production

Use current stable, mutually compatible software versions and commit the lockfile. If an existing repository or UI exists, inspect it first, retain useful working functionality, and improve it without unnecessary destruction.

## 2. Non-negotiable execution rules

1. Inspect all code, migrations, Supabase resources, spreadsheets, documents, policies, payroll formats, and branding assets before implementation.
2. Do not use static mock data in production screens.
3. Every production form must persist real data.
4. Every button, menu item, filter, search field, workflow action, notification, report, download, and export must work.
5. Do not leave placeholder pages, “coming soon” modules, or fake completion.
6. Use strict TypeScript and shared validation schemas.
7. Validate inputs on the client and server.
8. Enforce permissions in server code and Supabase Row Level Security.
9. Create migrations, constraints, foreign keys, indexes, and transactional database operations.
10. Use append-only audit logs and immutable domain ledgers where history and financial integrity matter.
11. Keep privileged credentials and operations server-side.
12. Use effective-dated configuration rather than hardcoding changing statutory, tax, pension, leave, payroll, currency, holiday, or policy rules.
13. Add loading, empty, success, validation, conflict, error, retry, and confirmation states.
14. Build accessible, responsive desktop, tablet, and mobile interfaces.
15. Add unit, database, RLS, permission, integration, end-to-end, security, accessibility, and performance tests.
16. Run quality checks and production builds throughout development.
17. Keep the project status, requirement traceability, decisions, risks, and changelog current.
18. Do not mark any requirement complete until it works end to end and its tests pass.
19. Archive normal HR history; do not permanently delete employee lifecycle records through ordinary UI.
20. Record every unresolved blocker honestly.

## 3. Required architecture

Build a modular architecture containing:

- Presentation and design-system layer
- Authentication and session layer
- Role, permission, and organisational-scope layer
- Domain services and business rules
- Data-access layer
- PostgreSQL persistence and analytics views
- Secure private document storage
- Approval workflow engine
- Notifications and escalation service
- Idempotent background jobs
- Reporting, export, and scheduled-report services
- Permission-aware global search
- AI orchestration and approved HR data tools
- Integration adapters
- Audit, observability, backup, recovery, and support tooling

Use clear domains for organisation, employee master data, recruitment, onboarding, probation, leave, attendance, shifts, overtime, payroll, benefits, loans, performance, training, succession, employee relations, safety, assets, travel, expenses, documents, policies, engagement, helpdesk, offboarding, reporting, and AI.

## 4. Multi-company organisation

Support:

- Holding group and subsidiaries
- Companies, branches, offices, sites, and locations
- Divisions, departments, teams, and cost centres
- Job families, grades, positions, vacancies, reporting lines, and approved headcount
- Payroll groups, leave groups, shift groups, working calendars, and holiday calendars
- Company-specific branding, numbering, policies, workflows, templates, documents, payrolls, and permissions
- Group HR with explicitly assigned scope
- Company and branch HR teams
- Cross-company transfers, secondments, acting roles, temporary assignments, and shared-service employees
- Interactive organisation chart
- Approved, filled, vacant, planned, and overstaffed positions

One company must never read another company’s confidential records unless explicit group-level scope permits it.

## 5. Authentication, roles, and permissions

Implement secure Supabase Auth with invitation, email verification, login, password reset, session expiry, account deactivation, optional MFA readiness, login history, forced reset, temporary access, and delegated approval.

Default roles include:

- System Super Administrator
- Group HR Director
- Group HR Administrator
- Company HR Manager
- HR Officer
- Payroll Manager
- Payroll Officer
- Finance Manager
- Finance Officer
- Executive
- Department Manager
- Line Manager
- Supervisor
- Employee
- Recruitment Officer
- Training Officer
- Health and Safety Officer
- Auditor
- IT Administrator
- Read-only Viewer

Do not rely only on role names. Implement granular permissions combined with self, reporting-line, department, branch, company, case-assignment, payroll-group, and group scopes. Separate access to identity, compensation, bank, payroll, medical, performance, discipline, grievance, documents, reports, exports, AI, and configuration.

Employees see their own authorised records. Managers see authorised reporting lines. IT administrators may manage accounts without inheriting salary, payroll, medical, grievance, disciplinary, or employee-document visibility.

## 6. Employee master data and history

Create complete employee records covering:

- Photograph, title, names, preferred name, gender, date of birth, nationality, marital status
- National ID, passport, personal and work contacts, addresses
- Emergency contacts, dependants, beneficiaries, spouse, children, next of kin
- Company, branch, department, team, cost centre, position, job title, grade, manager, location
- Employment type, status, start date, original hire date, contract, probation, confirmation, notice, retirement
- Payroll, leave, shift, working calendar, working hours, and remote-work eligibility
- Basic salary, currency, frequency, bank, tax, statutory, pension, allowances, benefits, deductions, and cost-to-company
- Qualifications, certificates, skills, languages, memberships, licences, driving details, work experience, and expiries
- Promotions, demotions, transfers, salary changes, manager changes, company changes, renewals, suspensions, reinstatements, exits, and rehires

Every effective change must preserve the previous value, new value, effective date, reason, requester, approver, timestamp, and supporting document.

Provide permission-aware search and filtering by employee number, name, organisation, manager, position, grade, status, type, contract expiry, skill, qualification, age band, and service length.

## 7. Recruitment

Build a complete applicant tracking system:

- Workforce, replacement, and new-position requisitions
- Headcount and budget approval
- Vacancy and job description
- Internal/external postings
- Candidate portal and database
- CVs, cover letters, documents, screening questions, and status history
- Shortlisting
- Interview scheduling, panel, scorecards, notes, and ranking
- Reference, background, qualification, and clearance checks
- Offer approval, generation, acceptance, rejection, and withdrawal
- Talent pools
- Recruitment cost, source quality, time to hire, and vacancy-age analytics

Convert accepted candidates into employees and onboarding cases without duplicate entry.

## 8. Onboarding and probation

Create configurable onboarding templates by company, branch, department, job, grade, employment type, and location.

Include employee forms, IDs, qualifications, contracts, confidentiality, conduct, bank, statutory, pension, medical aid, emergency contacts, photograph, email, system access, laptop, phone, SIM, vehicle, uniform, keys, access card, workspace, safety induction, company and department induction, policy acknowledgements, training, probation goals, manager introduction, and team introduction.

Every task requires an owner, responsible department, due date, priority, status, dependencies, comments, evidence, attachments, completion timestamp, reminders, and escalation.

Manage probation dates, objectives, measures, check-ins, employee/manager/HR comments, attendance and training evidence, mid-term/final review, confirmation, extension, termination recommendation, appeal, reminders, and generated letters. Probation may not expire silently.

## 9. Leave management

Implement the complete rules in `docs/06_LEAVE_ATTENDANCE_RULES.md`.

Default annual leave:

- 2.5 days for each eligible completed month
- 30 days over twelve eligible months
- January-to-December leave year
- One idempotent accrual transaction per employee, policy, leave type, and month
- Configurable joiner/leaver proration
- Pending reservation
- One approved deduction
- Release on rejection
- One approved reversal on cancellation

Track opening, accrued, carried-forward, adjusted, pending, approved, taken, cancelled, expired, encashed, available, and projected balances through an immutable leave ledger.

Support annual, sick, maternity, paternity, compassionate, study, unpaid, special, family-responsibility, time off in lieu, half-day, hourly, examination, injury-on-duty, administrative, and custom leave.

Make weekends, holidays, shifts, request notice, backdating, negative balance, carry-forward, expiry, encashment, probation, unpaid leave, suspension, maternity, documents, blackout periods, concurrency, and staffing rules configurable.

Implement employee, team, department, and company calendars, clash warnings, balance and ledger reports, liability, ageing, usage, low/excessive balance, and trend reporting.

## 10. Attendance, absence, shifts, and overtime

Support manual, employee, supervisor, biometric, access-control, mobile/GPS where authorised, spreadsheet, and API attendance sources.

Record assigned schedule, clock-in/out, breaks, worked time, overtime, lateness, early departure, location, source, status, correction history, and approval.

Statuses include present, absent, late, approved leave, sick, remote, travel, training, holiday, rest day, suspended, authorised/unauthorised absence, partial attendance, and missing clock events.

Every absence must capture duration, reason, category, employee explanation, evidence, manager/HR comments, notification, authorisation, payroll effect, disciplinary referral where approved, return date, and return-to-work process.

Build fixed, rotating, night, split, weekend, rest-day, on-call, and standby shifts; rosters; swaps; replacements; temporary changes; overtime request/approval; rate or time off in lieu; limits; allowances; payroll integration; and alerts for excessive work, insufficient rest, understaffing, double booking, and leave conflicts.

## 11. Payroll

Implement `docs/07_PAYROLL_SPECIFICATION.md` using effective-dated, configurable rules.

Support multiple companies, payroll groups, frequencies, currencies, monthly/weekly/biweekly/off-cycle/bonus/final/correction/retroactive runs.

Earnings include basic, overtime, bonus, commission, acting, transport, housing, meals, airtime, fuel, shift, night, responsibility, risk, travel, back pay, leave encashment, and custom items.

Deductions include tax, pension, NSSA/statutory contributions, medical aid, loans, advances, unpaid leave, authorised absence deduction, garnishment, insurance, union, asset recovery, staff purchases, and custom items.

Calculate gross, taxable/non-taxable values, employee deductions, employer contributions, net, cost-to-company, year-to-date, retroactive adjustments, attendance/leave impacts, final settlement, and approved currency conversion.

Workflow:

1. Open period.
2. Import approved attendance, leave, overtime, benefits, loans, earnings, deductions, and adjustments.
3. Validate master data and eligibility.
4. Calculate draft.
5. Run anomaly checks.
6. Resolve exceptions.
7. Submit for approval.
8. Approve and lock.
9. Generate payslips, bank files, and accounting journals.
10. Publish securely, record payment, reconcile, and archive.

Reopening requires permission, reason, approval, version history, and audit.

Provide payroll registers, earnings, deductions, employer contributions, bank, journal, variance, department/cost-centre, headcount reconciliation, year-to-date, tax/statutory, and final-pay reports.

Flag unusual salary changes, duplicate bank accounts or payments, negative net, terminated/inactive employees, missing bank/statutory data, unexpected deductions, large variance, unapproved overtime, and duplicate items.

## 12. Benefits, loans, and advances

Manage medical aid, pension, funeral cover, life insurance, vehicle, housing, transport, fuel, airtime, meals, education, wellness, and custom benefits with eligibility, dependants, contributions, dates, waiting periods, payroll integration, provider reporting, and cost analytics.

Manage loans and salary advances with applications, approvals, amount, interest method/rate, term, instalments, schedules, documents, payroll deduction, repayment history, balance, settlement, restructuring, write-off approval, and final-pay recovery.

## 13. Performance, development, and succession

Support company, department, team, and employee goals; KRAs; KPIs; weighted objectives; competencies; monthly, quarterly, mid-year, annual, project, and probation reviews; self, manager, peer, and 360-degree feedback; calibration; evidence; comments; final ratings; development actions; recognition; and Performance Improvement Plans.

Every final score and ranking must show its formula, configured weights, source evidence, date range, missing data, and ties. AI may analyse the results but may not secretly invent or alter scores.

Manage skills, competencies, role requirements, assessments, gaps, annual plans, budgets, providers, courses, sessions, nominations, attendance, results, certificates, expiry, feedback, effectiveness, cost, development plans, career paths, critical positions, successors, readiness, promotion readiness, retention risk, and leadership pipeline.

## 14. Employee relations and safety

Build highly restricted:

- Disciplinary incidents, investigations, witnesses, evidence, explanations, hearings, panels, outcomes, counselling, warnings, expiry, suspension, dismissal recommendations, appeals, and letters
- Grievances, workplace conflict, harassment, discrimination, bullying, working-condition complaints, payroll complaints, whistleblowing, anonymous reports, investigations, meetings, interim actions, resolutions, appeals, closure, and follow-up
- Health and safety incidents, injuries, near misses, unsafe conditions, investigations, root cause, corrective and preventive actions, photos, medical referral, days lost, return to work, inspections, PPE, safety training, committees, and statistics

Protect anonymous identities and medical/case information using additional permissions, masking, private storage, and access audit.

## 15. Assets, travel, expenses, documents, and policies

Track laptops, computers, phones, SIMs, tablets, vehicles, cameras, printers, tools, machinery, uniforms, PPE, access cards, keys, furniture, licences, and custom assets. Record serial/asset number, condition, issue, acknowledgement, return, damage/loss, recovery, cost, photos, and handover. Integrate with onboarding, transfers, and offboarding.

Manage travel requests, destination, purpose, dates, transport, accommodation, advances, per diem, mileage, expenses, receipts, categories, approvals, finance review, reimbursement, project/cost centre, currency, exchange rate, and duplicate-receipt warnings.

Use private Supabase Storage for contracts, identity documents, CVs, qualifications, offers, confirmation, promotion, transfer, salary, leave, medical, performance, discipline, grievance, policies, training, assets, exit, payslips, tax, and custom documents. Include versioning, expiry, required-document lists, acknowledgements, retention, short-lived signed URLs, access/download audit, and electronic-signature readiness.

Generate professional PDF letters and records from approved templates and merge fields.

Manage versioned policies, effective/expiry dates, target groups, required acknowledgement, reminders, optional quizzes, and acknowledgement reports.

## 16. Self-service, helpdesk, engagement, and offboarding

Employee self-service includes profile, leave, attendance, explanations, corrections, shifts, overtime, payslips, loans, advances, expenses, documents, policies, goals, reviews, training, assets, tickets, announcements, surveys, and emergency contacts.

Manager self-service includes direct reports, team attendance and leave, approvals, shifts, probation, goals, reviews, training, staffing requests, promotions, transfers, authorised discipline initiation, onboarding, offboarding, analytics, and delegation.

Build HR tickets with category, priority, assignment, messages, internal notes, attachments, SLA, escalation, resolution, and satisfaction. Build surveys, pulse checks, anonymous responses, suggestions, recognition, and awards.

Offboarding must support resignation, retirement, contract completion, redundancy, dismissal, death, medical separation, abandonment, intercompany transfer, and custom reasons. Capture notice, last day, final attendance/leave/pay, encashment, loans, recoveries, assets, knowledge/client handover, account/access removal, email handover, exit interview/survey, service certificate, final payslip, rehire eligibility, and approvals from manager, HR, finance, payroll, IT, administration, security, and asset custodians. Archive records without deleting history.

## 17. Notifications and workflow engine

Create a reusable workflow engine supporting single, sequential, parallel, conditional, threshold, manager, HR, finance, department, executive, delegation, escalation, return, rejection, cancellation, comments, and attachments.

Use it for leave, overtime, recruitment, payroll, loans, advances, expenses, travel, promotion, transfer, salary change, training, discipline, and offboarding waivers.

Create in-app notifications and optional email/SMS/WhatsApp adapters. The notification icon must show unread count including zero. Opening a notification marks it read and opens a useful detail view. Support preferences, reminders, escalation, and delivery status.

## 18. Intelligent HR assistant

Implement `docs/08_AI_ASSISTANT_SPECIFICATION.md`.

The AI must answer questions such as:

- Which employees were absent in a period, and why?
- Which department had the highest absenteeism?
- Who was repeatedly late?
- Who had the strongest performance in the last three months, using the configured score and evidence?
- Who has declining performance or incomplete reviews?
- Which contracts, probation reviews, documents, and certificates expire soon?
- Who has the highest unused leave or excessive overtime?
- Who needs training or appears promotion-ready?
- Which assets remain outstanding?
- Why did payroll change, and which anomalies require review?
- Which onboarding or offboarding tasks are overdue?

Every answer must include interpreted question, date range, company/department scope, filters, metric definition, calculation method, record count, result, reasons, evidence, source links, freshness, data-quality warnings, and masking.

The AI must use approved, typed server-side HR data tools. It must not receive unrestricted SQL or direct service-role access. It must respect the requesting user's permissions. It may summarise and recommend for human review, but may not independently approve leave/payroll, change salary/ratings, discipline, dismiss, or promote.

Log user, time, question, intent, sensitivity, tools, scope, filters, record counts, model, answer, denial/error, and feedback without storing unnecessary confidential content.

## 19. Reporting, dashboards, search, and exports

Implement governed definitions for headcount, turnover, attendance, absenteeism, leave liability, payroll cost, performance, and training compliance.

Create executive, HR, payroll, manager, and employee dashboards using real permission-filtered data.

Create reports for employee master and movement, headcount, vacancies, demographics, contracts, probation, leave, attendance, absence, overtime, payroll, salary, benefits, loans, recruitment, onboarding, offboarding, performance, training, discipline, grievances, safety, assets, expenses, documents, policies, tickets, engagement, succession, and data quality.

Support date, company, branch, department, employee, and status filters; saved views; scheduling; print; PDF; Excel; CSV; explicit export columns; sensitive-data warnings; expiry links; and export audit.

Create permission-filtered global search across authorised employee, organisation, document, leave, attendance, payroll, candidate, training, asset, ticket, policy, and restricted-case records.

## 20. Database, RLS, security, audit, and jobs

Implement all concepts in `database/ENTITY_INVENTORY.md`.

Use UUIDs, effective dates, constraints, foreign keys, indexes, soft archive/status, immutable ledgers, tenant/company scope, idempotency keys, and analytics views.

Enable RLS on every sensitive table. Test self-only, manager reporting-line, company HR, group HR, payroll, finance, recruitment, training, safety, auditor, IT, disabled user, cross-company, direct URL/API, storage, exports, and AI access.

Audit authentication, roles/scopes, employee changes, salary/bank changes, leave, attendance corrections, payroll, documents, restricted cases, AI, exports, configuration, termination, archive, and scheduled jobs.

Use signed file URLs, secure headers, rate limits, input validation, output sanitisation, safe sessions, secret isolation, redacted logs, retention, backups, restore, and incident response.

Create idempotent jobs for leave accrual, carry-forward, expiry, contract/probation/review/document/certificate reminders, birthdays, anniversaries, scheduled reports, payroll reminders, onboarding/offboarding escalation, notification maintenance, analytics refresh, and backup checks.

## 21. Import, migration, integrations, and operations

Provide Excel/CSV imports for organisation, employees, positions, salary, opening leave, attendance, payroll inputs, assets, training, and performance with mapping, preview, validation, duplicates, error file, confirmation, transactional import, audit, and reconciliation.

Prepare adapters for biometric/access devices, Microsoft 365, Google Workspace, accounting, banking, email, SMS, WhatsApp Business, identity providers, job boards, learning systems, and statutory reporting. Keep secrets server-side and reconcile every integration.

Maintain local, staging, and production deployment, migration, rollback, monitoring, backup, restore, support, and incident procedures.

## 22. UI/UX and accessibility

Build a premium, clean, modern, uncluttered interface with permission-aware sidebar, top bar, global search, company switcher, notifications, profile, cards, charts, tables, filters, tabs, dialogs, drawers, wizards, timelines, calendars, mobile navigation, light/dark mode, breadcrumbs, validation, skeletons, empty/error states, confirmations, unsaved-change warnings, tooltips, and help.

Use semantic HTML, keyboard navigation, visible focus, labels, error summaries, adequate contrast, reduced motion, accessible dialogs, and screen-reader-friendly tables.

## 23. Testing and acceptance

Follow `docs/13_TEST_AND_ACCEPTANCE_PLAN.md`.

At minimum, test:

- Leave accrual, proration, reservation, deduction, rejection release, cancellation reversal, carry-forward, expiry, half days, holidays, cross-year, concurrency, and duplicate prevention
- Attendance, absence explanation, correction, shifts, overtime, and payroll effect
- Payroll earnings, deductions, YTD, final settlement, anomaly checks, lock/reopen, outputs, and reconciliation
- Candidate conversion, onboarding, probation, performance, training, assets, discipline/grievance access, and offboarding
- Multi-company isolation, self-service, manager scope, payroll confidentiality, document access, disabled users, direct URLs/APIs, exports, storage, and AI scope
- AI evidence, ties, missing data, ambiguous dates, sensitive denials, and prompt injection
- Responsive UI, accessibility, performance, migration, backup restore, and UAT

## 24. Development sequence

Execute:

1. `prompts/PHASE_01_FOUNDATION.md`
2. `prompts/PHASE_02_CORE_HR.md`
3. `prompts/PHASE_03_LEAVE_ATTENDANCE.md`
4. `prompts/PHASE_04_PAYROLL.md`
5. `prompts/PHASE_05_TALENT.md`
6. `prompts/PHASE_06_EMPLOYEE_RELATIONS.md`
7. `prompts/PHASE_07_SUPPORTING_OPERATIONS.md`
8. `prompts/PHASE_08_INTELLIGENCE_ANALYTICS.md`
9. `prompts/PHASE_09_PRODUCTION_READINESS.md`

Do not weaken foundation security to accelerate a later phase.

## 25. Completion criteria

The system is complete only when:

- Every accepted module works with real database data.
- Recruitment through offboarding works end to end.
- Default 2.5-day monthly leave accrual is idempotent and reconciled.
- Approved leave deducts once and cancellation reverses once.
- Presence, absence, reason, evidence, approvals, and payroll decisions are traceable.
- Payroll calculates, validates, approves, locks, generates outputs, reconciles, and preserves history.
- Performance rankings are transparent and evidence-based.
- Documents are private and audited.
- Employee and manager self-service work.
- AI answers are permission-aware, grounded, traceable, and non-autonomous.
- Multi-company RLS, audit, exports, notifications, workflows, tests, builds, migration, backup, deployment, monitoring, and documentation pass their gates.
- No fake production data, placeholder buttons, hidden critical defects, or undisclosed security gaps remain.
- Current Zimbabwe configuration has been reviewed and signed off.

## 26. Begin execution

1. Read this prompt and all kit documents.
2. Inspect the repository and Supabase.
3. Produce a concise current-state and gap summary.
4. Expand `docs/17_REQUIREMENTS_TRACEABILITY.md` to every requirement.
5. Update `checklists/PROJECT_STATUS.md`.
6. Implement Phase 1, test it, and fix failures.
7. Continue through every phase in order.
8. Keep migrations, RLS, audit, tests, documentation, decisions, risks, and changelog current.
9. Deploy to staging, complete migration rehearsal and UAT, then deploy to production after all sign-offs.
10. Deliver a final completion report with implemented requirements, migrations, security controls, tests, deployment, operations, limitations, and remaining accepted risks.
