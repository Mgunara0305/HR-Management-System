# User Roles and Permissions Guide

Roles are default bundles only. Final access is the combination of granular permission and organisational scope.

## Default role intent

- **System Super Administrator:** Platform configuration and emergency administration; sensitive HR access is not automatic unless separately granted.
- **Group HR Director/Administrator:** Approved HR access across assigned companies.
- **Company HR Manager/HR Officer:** HR access within assigned company, branch, or department scope.
- **Payroll Manager/Officer:** Payroll and required source data within assigned payroll groups.
- **Finance Manager/Officer:** Approved payment, expense, accounting, and payroll-summary scope.
- **Executive:** Aggregated dashboards and selected records.
- **Department/Line Manager/Supervisor:** Direct-report and delegated workflow scope.
- **Employee:** Own self-service scope.
- **Recruitment Officer:** Vacancies and candidate records; employee access only where conversion/onboarding requires it.
- **Training Officer:** Skills, courses, nominations, results, and approved employee details.
- **Health and Safety Officer:** Safety records and approved medical-impact data.
- **Auditor:** Read-only, purpose-limited, time-bound scope.
- **IT Administrator:** Authentication, accounts, device/system tasks; no automatic salary, payroll, medical, grievance, discipline, or document content.
- **Read-only Viewer:** Explicitly assigned non-editing access.

## Permission dimensions

Every sensitive operation defines:

- Domain
- Action: create, read, update, archive, approve, export, administer
- Data classification
- Organisational scope
- Reporting-line or self scope
- Workflow state
- Delegation dates
- Field-level visibility
- Export permission
- AI permission

## Access-review process

- Review privileged access regularly.
- Remove access immediately on role change or exit.
- Expire temporary access automatically.
- Audit role and scope changes.
- Require higher approval for payroll, bank, medical, grievance, discipline, whistleblowing, and bulk export permissions.
