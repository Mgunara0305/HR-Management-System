# Product Requirements Document — Intelligent HRMS

## Purpose

Create one secure system of record for the full employee lifecycle across multiple companies. Replace disconnected spreadsheets, paper files, manual calculations, and informal messaging with controlled workflows, reliable calculations, secure documents, self-service, analytics, and a permission-aware intelligent assistant.

## Product goals

1. Maintain accurate employee master data and effective-dated history.
2. Automate recruitment, onboarding, leave, attendance, payroll, performance, training, employee relations, assets, and offboarding.
3. Provide employee and manager self-service.
4. Protect confidential information through least privilege and Row Level Security.
5. Provide reproducible calculations and audit trails.
6. Allow natural-language questions over authorised system records.
7. Support group oversight while isolating subsidiary data.
8. Support safe migration, deployment, backup, recovery, and ongoing administration.

## Primary users

- Executives
- Group and company HR
- Payroll and finance teams
- Department and line managers
- Supervisors
- Employees
- Recruitment, training, safety, IT, audit, and system administrators

## Core outcomes

### Employee

Request leave, view balances, attendance and payslips, explain absences, submit corrections, view goals and training, manage permitted personal information, upload documents, acknowledge policies, view assets, submit expenses and HR tickets.

### Manager

View authorised direct reports, availability, attendance, leave, performance, probation, training, onboarding, offboarding, staffing needs, and approvals.

### HR

Manage the complete employee lifecycle, employee records, policies, documents, employee relations, compliance, workflows, analytics, and helpdesk.

### Payroll and finance

Prepare, validate, approve, lock, publish, reconcile, and report payroll with source traceability.

### Executive

Review workforce size, movement, cost, attendance, absenteeism, leave liability, performance, training, vacancies, and risks without unnecessary personal-detail exposure.

## Scope

All modules in `docs/02_FUNCTIONAL_REQUIREMENTS.md` are in scope. The application must be multi-company, responsive, installable as a PWA, and configurable rather than hardcoded.

## Explicitly excluded without separate approval

- Autonomous disciplinary, dismissal, promotion, or salary decisions
- Medical diagnosis or legal advice
- Unrestricted employee surveillance
- Public HR-document access
- Direct banking execution without a separately approved integration and controls
- AI access to unrestricted SQL or service-role credentials

## Success measures

- Leave balances reconcile to the ledger with no unexplained variance.
- Payroll reconciles to approved independent control totals.
- No unauthorised cross-company access in security tests.
- Critical workflows have measurable completion and approval times.
- Employee records meet approved completeness thresholds.
- AI answers cite authorised evidence and disclose data gaps.
- Backups meet approved recovery targets and have been restored successfully in a test environment.

## Product principles

- Human employment decisions remain human-controlled.
- Calculations must be reproducible.
- History must be preserved.
- Access must be explicit and auditable.
- Changeable rules must be effective-dated.
- Sensitive data must be minimised and masked.
- Dashboards must explain their metrics.
- Mobile usability and accessibility are required.

## Assumptions requiring validation

Current Zimbabwean labour, tax, pension, NSSA, leave, termination, privacy, retention, and public-holiday requirements must be reviewed by authorised professionals before production. Existing data may contain duplicates or incomplete records and requires controlled cleansing and reconciliation.
