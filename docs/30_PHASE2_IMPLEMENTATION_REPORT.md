# Phase 2 Implementation Report — Core HR

- **Completed:** 2026-07-27 · commits `0aa7928` (checkpoint) + final Phase 2 commit
- **Scope:** employee master records, lifecycle history, secure documents,
  creation wizard, directory/search, organisation chart, employee &
  manager self-service, data-change workflow, imports, Core HR dashboards.

## Database (migrations 0013–0020, applied to the dev project)

| Area | Details |
|---|---|
| Employee master | `employees` (current snapshot + identity), `employee_identity_details` (separate table so national ID/passport/licence sit behind their own RLS gate), addresses, emergency contacts, dependants, beneficiaries |
| Lifecycle | Effective-dated `employee_contracts` and `employee_assignments` (one open primary per employee; circular-reporting trigger walks the chain); append-only `employee_history` ledger covering all 20+ movement types with previous/new values, effective date, reason, requested/approved by, document link |
| Talent | qualifications, shared skills catalogue + links, languages, memberships, work experience, HR notes (confidential flag) |
| Documents | categories (sensitivity standard/confidential/medical + employee view/upload flags), documents, immutable versions, append-only access logs, required-document rules; private `employee-documents` bucket with **zero client policies** |
| Workflow | `employee_change_requests` + transactional `apply_change_request()` (idempotent; assignment succession; history write) and `finalize_employee()` (number allocation + activation + hire history in one transaction) |
| Imports | jobs + rows with per-row raw/parsed/errors |
| Views | `employee_profile_completion` (security-invoker) |
| Permissions | + `employees.approve_changes`, `employees.import`, `employees.read_notes_confidential`; **corrective:** company-wide `employees.read` removed from line-manager/supervisor/department-manager roles — manager visibility now flows exclusively through the reporting chain (`app.is_manager_of`) |

## Application

- **Directory** `/employees`: server-side search/filters/sort/pagination, archived toggle, contract-expiry filter, mobile cards.
- **Creation wizard** `/employees/new`: 6 steps, resumable drafts, advisory duplicate detection (national ID / passport / email / phone / name+DOB — never auto-merged), atomic finalisation.
- **Profile** `/employees/[id]`: header with completion bar + archive (reason required), tabs Overview / Personal / Employment / Talent / Family / Documents / History / Notes; every mutation audited; identity and notes honour their extra permissions.
- **Documents**: upload/version/view/download/archive via the server-only storage service (60-second signed URLs, access trail), required-document checklist, `/my/documents` self view.
- **Self-service** `/my/profile`: own record, masked national ID, emergency-contact CRUD, change-request submission and tracking; `/my/team`: direct + indirect reports, contract/probation/missing-document alerts, manager change requests, permission-gated CSV export.
- **Change requests** `/employees/change-requests`: pending/decided tabs, diff review dialog, approve (transactional apply) / reject with note; notifications to requester and employee.
- **Imports** `/employees/imports`: templates, resumable 4-step wizard, all-valid-or-nothing commits through `finalize_employee`, honest partial-failure reporting, error CSV.
- **Dashboard**: live Core HR metrics (headcount, hires, expiries, probation, vacancies, pending requests, incomplete profiles, department/type breakdowns, movements) — RLS-scoped per active company, graceful for non-HR roles.
- **Org chart**: collapsible hierarchy from real assignments, department filter, acting badges, vacant-position card.

## Defects found by live verification (fixed + regression-tested)

| ID | Defect |
|---|---|
| P2-D1 | `INSERT … RETURNING` on `documents` always denied — SELECT policy resolves via a STABLE definer function that cannot see the new row in its own snapshot. Fixed with pre-generated UUIDs (no RETURNING). |
| P2-D2 | Same trap on `employees` — would have broken wizard step 1 for every HR user. Same fix (ADR-011). |
| P2-D3 | Same pattern in the import commit path. Same fix. |
| P2-D4 | Seed case-order bug left no archived employee for RLS tests; fixed + targeted archive applied. |
| P2-D5 | React `set-state-in-effect` and static-component lint errors in four dialogs; refactored to the action-wrapper pattern. |

## Interruption note

The first agent wave was terminated mid-write by the platform's weekly usage
limit; surviving partial output was inventoried, kept where type-clean, and
four gap agents completed the remainder after reset. No work was lost.

## Verification summary (details in doc 31)

typecheck 0 · lint 0 · unit 25/25 · build 36 routes · pgTAP **103/103** ·
HTTP live harnesses **78/78** · independent documents E2E 27/27.
