# Requirements Traceability Matrix

Claude Code must expand this table so every requirement ID in `docs/02_FUNCTIONAL_REQUIREMENTS.md` has implementation and test evidence.

Allowed statuses: `Not started`, `In progress`, `Implemented`, `Tested`, `Completed`, `Blocked`.

| Requirement | Design reference | Implementation files | Migration / function | Test evidence | Status | Notes |
|---|---|---|---|---|---|---|
| ORG-001 | Functional requirements | `src/domains/organisation/*` actions; `src/app/(app)/organisation/{companies,branches,departments,grades,positions,calendars}` | `20260724000002_organisation.sql` | pgTAP 70/70 on hosted dev DB; UI CRUD walkthrough (report §5) | Tested | Vacancies belong to REC-001 (Phase 5); reporting-line UI beyond positions arrives with the org chart (Phase 2) |
| ORG-002 | Functional requirements | `src/domains/settings/actions.ts`, `src/app/(app)/settings`, numbering via `app.next_number` | `20260724000006_settings.sql` | Manual dev verification pending live DB | In progress | Company-specific settings/calendars/numbering foundations done; branding, payslip templates, per-company workflows arrive with their phases |
| ORG-003 | Functional requirements |  |  |  | Not started | Requires employee assignments (Phase 2) |
| IAM-001 | Security specification | `src/lib/auth/actions.ts`, `src/proxy.ts`, `src/app/(auth)/*`, `src/app/auth/confirm/route.ts`, invite in `src/domains/access/user-actions.ts` | `20260724000003_identity_access.sql` (`login_history`, profile trigger) | Live: login, session invalidation on deactivation, recovery, invite, login history (report §5b/§5c) | Tested | MFA-ready via Supabase Auth config; enable per deployment |
| IAM-002 | Security specification | `src/lib/permissions/*`, `src/domains/access/user-actions.ts`, `src/app/(app)/admin/users` | `20260724000003` scopes tables; `20260724000008_permission_catalogue.sql` (57 permissions, 20 roles) | pgTAP suites 02+04; HTTP harness role/scope checks (46/46) | Tested | Branch/department/payroll-group scopes stored; enforcement wired in as their domains arrive |
| IAM-003 | Security specification | RLS policies + `requirePermission*` in every server action; permission-filtered nav | `20260724000007_rls_policies.sql` | pgTAP suite 01 (40/40) + suite 04 anon boundary, executed on hosted DB | Tested | Storage/report/AI enforcement extends in later phases |
| IAM-004 | Security specification | Delegation table + RLS (self-service UI arrives with workflow approvals, Phase 3) | `20260724000003` `delegated_approvals` | RLS policy written | In progress | Consumed by the workflow engine when first approvals ship |
| EMP-001 | Employee requirements |  |  |  | Not started | Phase 2 |
| LEV-001 | Leave rules |  |  |  | Not started | Phase 3; `system_settings` already seeds `leave/annual_accrual_days_per_month = 2.5` as configurable default |
| ATT-003 | Leave/attendance rules |  |  |  | Not started | Phase 3 |
| PAY-003 | Payroll specification |  |  |  | Not started | Phase 4 |
| AI-003 | AI specification |  |  |  | Not started | Phase 8 |
| NFR-002 | Security specification | `src/lib/logging.ts` (redaction), `src/lib/errors.ts` (stable codes), append-only audit via `app.write_audit` | `20260724000004_audit.sql` | Unit tests + live audit-trail evidence (report §5c) | Tested | Rate limiting/CSP headers tracked for Phase 9 hardening |

## Updating rules

- Add one row per requirement.
- Link exact code files, migrations, database functions, RLS tests, and E2E tests.
- `Implemented` means code exists and works in a development environment.
- `Tested` means required automated/manual tests pass.
- `Completed` means documentation, deployment implications, and acceptance evidence are also finished.
- `Blocked` must include the exact missing dependency and owner.
