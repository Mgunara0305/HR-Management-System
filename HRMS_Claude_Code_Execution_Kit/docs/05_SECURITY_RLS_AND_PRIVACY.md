# Security, RLS, and Privacy Specification

## Principles

- Deny by default
- Least privilege
- Separate permission from organisational scope
- Enforce access in the database and server
- Mask sensitive fields
- Preserve audit evidence
- Keep secrets out of the browser and repository
- Prevent unrestricted AI data access

## Access decision

Access is the intersection of:

1. Authenticated and active user
2. Permission for the action
3. Data classification
4. Company, branch, department, payroll, case, reporting-line, or self scope
5. Effective delegation
6. Workflow state
7. Record ownership/assignment where applicable

Role name alone is insufficient.

## Sensitive permissions

Separate access to identity documents, national ID/passport, bank accounts, compensation, payroll/tax, medical records, discipline, grievances/whistleblowing, performance, employee documents, audit, exports, and AI tools.

## RLS patterns

- Employee: approved self-service records only.
- Manager: authorised reporting hierarchy; sensitive domains require extra permission.
- Company HR: permitted records in assigned company scope.
- Group HR: multiple companies only through explicit scope.
- Payroll: payroll and required source data, not unrestricted cases or medical records.
- Finance: approved payroll/payment/expense scope only.
- IT: user access administration without automatic HR-confidential access.
- Auditor: approved, read-only, time-bound scope.
- AI: requesting user's scope reapplied inside each tool.

## Storage controls

- All employee buckets private.
- Storage path is not authorisation.
- Generate short-lived signed URLs only after record permission checks.
- Restrict file type and size.
- Store checksums and versions.
- Audit view and download.
- Separate highly restricted case files.
- Add malware scanning or quarantine strategy before production.

## Field handling

Mask national IDs, bank accounts, salary, medical, and case details in list views. Reveal full values only on an authorised detail action. Never put restricted values in URLs, browser logs, client analytics, generic error messages, or unrestricted exports.

## Mandatory audit events

Authentication, user/role/scope changes, employee creation/update, bank/compensation changes, leave adjustments/approvals, attendance corrections, payroll calculation/approval/reopen, payslips, document access, restricted case access, AI tool calls, exports, configuration changes, termination, archive, and scheduled jobs.

Normal application roles must not edit or delete audit entries.

## Required tests

- Employee cannot change an ID to view another employee.
- Manager cannot view outside reporting scope.
- Company A cannot view Company B.
- Payroll cannot view grievance/medical records.
- IT cannot view salary/payroll/cases by default.
- Deactivated users cannot reuse sessions.
- Signed URLs expire and require permission.
- Direct REST/API/URL access obeys RLS and server permission.
- AI cannot bypass scope.
- Export endpoints enforce columns, permission, and audit.
- Service-role operations exist only in server-only code.

## Privacy and retention

Create configurable retention by record class. Archive and restrict records that must be preserved. Production retention, employee notices, consent, data subject processes, and cross-border hosting implications require professional review.

## Incident response

Document detection, containment, investigation, notification responsibility, remediation, and lessons learned for credential exposure, cross-company disclosure, lost sessions, malicious uploads, payroll leaks, AI disclosure, and backup compromise.
