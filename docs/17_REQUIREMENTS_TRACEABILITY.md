# Requirements Traceability Matrix

Claude Code must expand this table so every requirement ID in `docs/02_FUNCTIONAL_REQUIREMENTS.md` has implementation and test evidence.

Allowed statuses: `Not started`, `In progress`, `Implemented`, `Tested`, `Completed`, `Blocked`.

| Requirement | Design reference | Implementation files | Migration / function | Test evidence | Status | Notes |
|---|---|---|---|---|---|---|
| ORG-001 | Functional requirements | `src/domains/organisation/*` actions; `src/app/(app)/organisation/{companies,branches,departments,grades,positions,calendars}` | `20260724000002_organisation.sql` | pgTAP 70/70 on hosted dev DB; UI CRUD walkthrough (report §5) | Tested | Vacancies belong to REC-001 (Phase 5); reporting-line UI beyond positions arrives with the org chart (Phase 2) |
| ORG-002 | Functional requirements | `src/domains/settings/actions.ts`, `src/app/(app)/settings`, numbering via `app.next_number` | `20260724000006_settings.sql` | Manual dev verification pending live DB | In progress | Company-specific settings/calendars/numbering foundations done; branding, payslip templates, per-company workflows arrive with their phases |
| ORG-003 | Functional requirements | assignment types primary/acting/temporary/secondment; company transfer via change requests | 0013, 0016 | suite 06 apply tests | Implemented | Cross-company transfer UI arrives with broader workflow phases |
| IAM-001 | Security specification | `src/lib/auth/actions.ts`, `src/proxy.ts`, `src/app/(auth)/*`, `src/app/auth/confirm/route.ts`, invite in `src/domains/access/user-actions.ts` | `20260724000003_identity_access.sql` (`login_history`, profile trigger) | Live: login, session invalidation on deactivation, recovery, invite, login history (report §5b/§5c) | Tested | MFA-ready via Supabase Auth config; enable per deployment |
| IAM-002 | Security specification | `src/lib/permissions/*`, `src/domains/access/user-actions.ts`, `src/app/(app)/admin/users` | `20260724000003` scopes tables; `20260724000008_permission_catalogue.sql` (57 permissions, 20 roles) | pgTAP suites 02+04; HTTP harness role/scope checks (46/46) | Tested | Branch/department/payroll-group scopes stored; enforcement wired in as their domains arrive |
| IAM-003 | Security specification | RLS policies + `requirePermission*` in every server action; permission-filtered nav | `20260724000007_rls_policies.sql` | pgTAP suite 01 (40/40) + suite 04 anon boundary, executed on hosted DB | Tested | Storage/report/AI enforcement extends in later phases |
| IAM-004 | Security specification | Delegation table + RLS (self-service UI arrives with workflow approvals, Phase 3) | `20260724000003` `delegated_approvals` | RLS policy written | In progress | Consumed by the workflow engine when first approvals ship |
| EMP-001 | Employee requirements | `src/domains/employees/*`, `/employees/**`, `/my/**` | 0013–0020 | pgTAP 05/06; verify-live3/4 | Tested | Bank/compensation fields deferred to Phase 4 by design |
| EMP-002 | Employee requirements | effective-dated contracts/assignments + employee_history ledger | 0013, 0016 | suite 06 history preservation | Tested |  |
| EMP-003 | Employee requirements | app.next_number via finalize_employee; duplicate detection advisory | 0016 | verify-live4 | Tested | Never auto-merges |
| EMP-004 | Employee requirements | directory server-side search/filter/sort/pagination | 0013 (indexes incl. pg_trgm) | verify-live3 search checks | Tested |  |
| EMP-005 | Employee requirements | archive-not-delete + HR-only visibility of archived | 0013, RLS 0017 | suite 05; verify-live4 cleanup | Tested |  |
| DOC-001 | Supporting operations | private bucket + storage service + versions/expiry/logs | 0015, 0017 | suite 06; documents E2E 27/27 | Tested | Letter generation (DOC-002) in Phase 7 |
| ESS-001 | Supporting operations | /my/profile, /my/documents, change requests | 0016/0017 | verify-live3 employee section | Tested |  |
| MSS-001 | Supporting operations | /my/team + hierarchy RLS | 0017 is_manager_of | suite 05 manager checks; verify-live3 | Tested |  |
| LEV-001 | Leave rules | `supabase/migrations/20260727000021,22`; `src/domains/leave/*`; `/leave`, `/leave/admin` | `run_leave_accrual`, `post_leave_txn`, `calc_leave_days` | pgTAP 07 (25 assertions: 2.5/month, 30/year, idempotent retry, proration); harness 5 | Tested | Default rule configurable per company/grade/employee via effective-dated rules |
| ATT-003 | Leave/attendance rules | absence records/explanations/reviews | migrations 23/24 | pgTAP 09 + harness 5 | Tested | payroll/disciplinary flags are HR decisions |
| LEV-002 | Leave/attendance rules | leave_policy_rules (40+ fields), assignments, admin UI | migration 21 | policy resolution exercised by every accrual/request assertion | Tested | 8-level scope resolution, effective-dated |
| LEV-003 | Leave/attendance rules | calc_leave_days + charge lines | migration 21/22 | pgTAP 07 weekend/half-day/exclusion assertions | Tested | breakdown stored per request day |
| LEV-004 | Leave/attendance rules | submit/decide/cancel functions | migration 22 | pgTAP 07 reservation→deduction→reversal | Tested | exactly one posting each, retry-safe |
| LEV-005 | Leave/attendance rules | approvals inbox, calendars, reports | migrations 22/24 | harness 5 per-role checks | Tested | delegation via Phase 1 tables |
| ATT-001 | Leave/attendance rules | raw_clock_events, record_clock_event, CSV import | migration 23 | pgTAP 08 + live import test | Tested | device/api/mobile sources accepted |
| ATT-002 | Leave/attendance rules | derive_attendance | migrations 23/25 | pgTAP 08 late/missing assertions | Tested | timezone-correct |
| ATT-004 | Leave/attendance rules | shift templates/patterns/rosters/swaps | migrations 23/24 | pgTAP 08 guards | Tested | publish validation |
| ATT-005 | Leave/attendance rules | attendance_corrections + decide function | migration 23 | pgTAP 08 correction lifecycle | Tested | raw events preserved |
| ATT-006 | Leave/attendance rules | /reports/time | migration 24 perms | harness 5 report checks | Tested | audited CSV exports |
| PAY-001 | Payroll specification | `src/app/(app)/payroll/configuration`, `src/domains/payroll/config-actions.ts` | migration 28 (`statutory_rule_sets`, `tax_bands`, `app.resolve_statutory_rules`, `app.calc_statutory`) | pgTAP 10 band walk vs independent manual calculation; `tests/unit/payroll-math.test.ts` | Tested | **No rate is hardcoded**; every version carries `source_reference` + approver. Seeded rates are placeholders — see R-020 |
| PAY-002 | Payroll specification | `src/domains/payroll/actions.ts`, `src/app/(app)/payroll/[id]` | migration 31 `calculate_payroll_run` | pgTAP 10 (23 assertions: gross, SSEC, taxable, PAYE, levy, net, cost to company, proration, determinism) | Tested | Statutory order social security → pension → income tax → levy; `reduces_taxable` honoured |
| PAY-003 | Payroll specification | `/payroll`, `/payroll/[id]` run workspace | migrations 30/31 `transition_payroll_run` | pgTAP 11 (27 assertions: lifecycle, separation of duties, immutability, reopen) | Tested | Submitter cannot approve; locked results immutable by trigger |
| PAY-004 | Payroll specification | `src/app/(app)/my/payslips`, `output-actions.tsx` | migration 31 `generate_payslips`/`publish_payslips`/`generate_bank_batch`/`generate_payroll_journal` | pgTAP 11 payslip count, bank total = run net, journal balances; harness 6 | Tested | Employee visibility gated on publication; bank export gated on `payroll.export` and audited |
| PAY-005 | Payroll specification | `src/app/(app)/employees/[id]/payroll` | migrations 27/32 | pgTAP 12 (21 assertions) + harness 6 role checks | Tested | Managers have **no** payroll visibility; full account numbers never rendered |
| BEN-001 | Payroll specification | `/payroll/loans`, `src/domains/payroll/actions.ts` | migration 29 `decide_employee_loan` | pgTAP 11 loan instalment deducted, posted once, balance reduced | Tested | Self-approval refused; schedule built atomically |
| BEN-002 | Payroll specification | benefit types/plans/enrolments | migration 29 | pgTAP 12 RLS scoping | Implemented | Payroll impact flows through linked earning/deduction types |
| REC-001 | Functional requirements | `src/domains/recruitment/*`, `/recruitment/**` | migrations 35/36 (`decide_workforce_request`, `decide_job_offer`) | pgTAP 13 (25 assertions), harness 7 | Tested | Headcount approval and offer approval both refuse self-approval; stage history append-only |
| REC-002 | Functional requirements | `convertCandidateAction` | migration 36/45 `convert_candidate_to_employee` | pgTAP 13 conversion chain | Tested | Creates the employee, links the candidate, fills the vacancy — no re-keying |
| ONB-001 | Functional requirements | `src/domains/onboarding/*`, `/onboarding/**` | migrations 37/48 `create_onboarding_plan` | pgTAP 16 (18 assertions) | Tested | Dependencies validated against loops; settling a task releases its dependents |
| ONB-002 | Functional requirements | `/onboarding/probation/[id]` | migration 37 `decide_probation` | pgTAP 16 probation block | Tested | Requires assessed objectives and reasoning; failing probation does not end employment |
| PRF-001 | Functional requirements | `src/domains/performance/*`, `/performance/**` | migrations 38/39 | pgTAP 14 (30 assertions) | Tested | Cycles, goals, competencies, weights, evidence, calibration, final ratings |
| PRF-002 | Functional requirements | review workspace + `/my/performance` explanation panel | migration 38 `explain_performance_review`, `calculate_review_score` | pgTAP 14 contributions sum to the score; `tests/unit/performance-math.test.ts` | Tested | **Every score decomposes into weight, rating, evidence and contribution** |
| PRF-003 | Functional requirements | `/performance/improvement-plans/**` | migration 39 `close_improvement_plan` | pgTAP 14 PIP block | Tested | Closure requires assessed objectives, a check-in, and a written outcome |
| TRN-001 | Functional requirements | `src/domains/training/*`, `/training/**` | migrations 40/43 `analyse_skill_gaps` | pgTAP 17 (17 assertions) | Tested | Gaps computed from recorded facts; a pass raises the skill level by trigger |
| SUC-001 | Functional requirements | `src/domains/succession/*`, `/succession/**` | migration 40 | pgTAP 15/17 | Tested | Retention risk is a recorded judgement with mandatory reasoning, never inferred |
| POL-001 | Supporting operations | `src/domains/policies/*`, `/policies`, `/my/policies` | migration 53 (`publish_policy_version`, `outstanding_policy_acknowledgements`) | pgTAP 21 version immutability, publication, acknowledgement lifecycle | Tested | Published versions immutable; acknowledgements append-only and point at the version |
| REL-001 | Relations specification | `src/domains/discipline/*`, `/relations/discipline/**` | migrations 54/58 (`live_sanctions`, `decide_disciplinary_appeal`, `expire_disciplinary_sanctions`) | pgTAP 19 (27 assertions on natural justice) + pgTAP 20 confidentiality | Tested | Notice before hearing, hearing before sanction, investigator ≠ decider, appeal ≠ original decider, warnings expire |
| REL-002 | Relations specification | `src/domains/grievances/*`, `src/domains/whistleblowing/*`, `/relations/**`, `/my/concerns` | migration 55 (`submit_anonymous_report`, `open_anonymous_report`) | pgTAP 20 anonymity and access; live anonymity check | Tested | **Anonymous reports store no reporter link at all**; bcrypt access code; de-anonymisation refused; the subject of a grievance has no access |
| HSE-001 | Relations specification | `src/domains/safety/*`, `/safety/**`, `/my/safety` | migrations 56/59 (`hse_statistics`, `run_hse_reminders`) | pgTAP 21 closure discipline, PPE defaults, statistics | Tested | Injuries behind `employees.read_medical`; incident cannot close with open actions; statistics carry their caveats |
| AI-003 | AI specification |  |  |  | Not started | Phase 8 |
| NFR-002 | Security specification | `src/lib/logging.ts` (redaction), `src/lib/errors.ts` (stable codes), append-only audit via `app.write_audit` | `20260724000004_audit.sql` | Unit tests + live audit-trail evidence (report §5c) | Tested | Rate limiting/CSP headers tracked for Phase 9 hardening |

## Updating rules

- Add one row per requirement.
- Link exact code files, migrations, database functions, RLS tests, and E2E tests.
- `Implemented` means code exists and works in a development environment.
- `Tested` means required automated/manual tests pass.
- `Completed` means documentation, deployment implications, and acceptance evidence are also finished.
- `Blocked` must include the exact missing dependency and owner.
