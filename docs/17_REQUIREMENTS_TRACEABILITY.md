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
| AST-001 | Supporting operations | `src/domains/assets/*`, `/assets/**`, `/my/assets` | migration 63 (`acknowledge_asset_assignment`, `outstanding_assets`) | pgTAP 22 (one holder per asset, acknowledgement, frozen recovery decision) | Tested | Recovery from pay requires a stated amount and reasoning, and freezes once taken |
| EXP-001 | Supporting operations | `src/domains/expenses/*`, `/expenses/**`, `/my/expenses` | migration 64 (`decide_expense_claim`, `app.price_expense_line`) | pgTAP 22 pricing vs an independent hand calculation; `tests/unit/operations-math.test.ts` | Tested | **Rates are effective-dated configuration**; the claimant enters days or kilometres and the database prices the line. Seeded rates are placeholders — see R-027 |
| HLP-001 | Supporting operations | `src/domains/helpdesk/*`, `/helpdesk/**`, `/my/requests` | migration 65 (`rate_helpdesk_ticket`, `helpdesk_sla_performance`, `run_helpdesk_escalation`) | pgTAP 23 SLA stamping and satisfaction | Tested | The target is stamped when the ticket opens, so a later config change cannot make a breach look compliant |
| ENG-001 | Supporting operations | `src/domains/engagement/*`, `/engagement/**`, `/my/engagement` | migration 66 (`survey_results`) | pgTAP 23 anonymity, attribute stripping and suppression | Tested | **Anonymous responses carry no respondent link; results below the configured minimum return no average and no count** |
| OFF-001 | Supporting operations | `src/domains/offboarding/*`, `/offboarding/**` | migrations 67/68/71 (`generate_clearance_list`, `approve_final_settlement`, `complete_offboarding`) | pgTAP 24 (28 assertions) | Tested | Clearance generated from real asset, loan, advance and leave records; final pay gated on it; completion archives rather than deletes |
| DOC-002 | Supporting operations | `src/domains/letters/*`, `/letters/**` | migration 69 (`generate_letter`, `issue_letter`) | pgTAP 24 template immutability, declared fields, compensation gate | Tested | The issued text is stored, not re-rendered; a letter disclosing pay needs `employees.read_compensation` |
| AI-003 | AI specification |  |  |  | Not started | Phase 8 |
| NFR-002 | Security specification | `src/lib/logging.ts` (redaction), `src/lib/errors.ts` (stable codes), append-only audit via `app.write_audit` | `20260724000004_audit.sql` | Unit tests + live audit-trail evidence (report §5c) | Tested | Rate limiting/CSP headers tracked for Phase 9 hardening |

## Updating rules

- Add one row per requirement.
- Link exact code files, migrations, database functions, RLS tests, and E2E tests.
- `Implemented` means code exists and works in a development environment.
- `Tested` means required automated/manual tests pass.
- `Completed` means documentation, deployment implications, and acceptance evidence are also finished.
- `Blocked` must include the exact missing dependency and owner.

## Phase 8 — Intelligence and analytics

| Requirement | Where it is implemented | How it is verified |
|---|---|---|
| REP-001 governed metrics | `metric_definitions` with definition/method/caveat; `describe_metric`; rendered on `/reports` | pgTAP 25 (definitions non-empty, caveats present); harness 10 |
| REP-002 export audit | append-only `report_exports`; `record_report_export` refuses an export the caller could not run | pgTAP 25 (category and row count recorded, employee refused, record immutable) |
| REP-003 report catalogue | 8 `SECURITY INVOKER` functions named by `report_definitions.source_function` | pgTAP 25; harness 10 (same report, different rows per caller) |
| REP-004 scheduled reports | `run_report_schedules`; recipients are employees; permission checked at send time | pgTAP 27 (12 assertions) |
| SRCH-001 global search | `global_search`, permission-filtered, cases absent from the surface | pgTAP 25; harness 10 |
| AI-001 tool layer | five `SECURITY INVOKER` functions; `ai_available_tools` filtered per caller | pgTAP 26 (no tool is SECURITY DEFINER; none takes an employee id) |
| AI-002 restricted categories | `data_categories.ai_accessible = false` for pay, medical, discipline, grievance, whistleblowing | pgTAP 26; harness 10 (payroll officer offered no payroll tool) |
| AI-003 provenance | `ai_messages.provenance`; every tool returns its own definition | pgTAP 26 (every figure carries a definition) |
| AI-004 refusals | `ai_refusal_patterns` as data; `ai_check_request` | pgTAP 26 (14 refusal and allow assertions); migration 80 self-checks |
| AI-005 conversation privacy | RLS: a conversation is the asker's own | pgTAP 26 (a super administrator cannot read another's conversation) |
| NTF-001 preferences | `notification_categories`; `app.notification_channels`; `notify_user` rewritten | pgTAP 25 (mandatory states a reason; channels respected) |

## UI refresh (2026-08-09)

Interface requirements from the refresh brief. No functional requirement ID
changed status as a result of this work — it altered presentation only.

| Requirement | Implementation | Test evidence | Status |
|---|---|---|---|
| §1 Design direction v2 | `src/app/globals.css` tokens; `components/shell/sidebar-nav`, `mobile-nav` | Deployed build serves `--sidebar:#202a70` and all ten `--status-*` tokens | Completed |
| §2 Reserved status tokens | five `--status-*` pairs, both themes | Contrast measured both themes, worst text pair 4.60:1 — accessibility report §2 | Completed |
| §3 One status treatment | `components/ui/status-badge`; 21 domain `format.ts` modules | `tests/unit/status-badge.test.ts` (13), `domain-status-tones.test.ts` (35) | Completed |
| §4 One callout treatment | `components/ui/callout`; 47 banners replaced | `tests/unit/callout.test.ts` (7); no hand-rolled banner remains in the tree | Completed |
| §5 One table treatment | `components/data/data-table`; 26 list pages | `tests/unit/table-params.test.ts`; every page rendered against a production build with row *and* card counts asserted | Completed |
| §6 Responsive to 375px | card layout below `sm` from the same column list | `/assets` 3 rows + 3 cards; `/my/team` 10 + 10 | Completed |
| §7 Chart colour system | `src/lib/charts/palette.ts`; seven hues | `tests/unit/chart-palette.test.ts`; CVD ΔE under three simulations | Completed |
| §11 Dashboard | `src/app/(app)/dashboard/page.tsx`; profile rail, quick actions, month calendar | `tests/unit/month-calendar.test.ts`; hydration suite | Completed |
| §15 Performance | `auth.getClaims()` in `src/proxy.ts` and `src/lib/permissions` | `docs/FRONTEND_PERFORMANCE_REPORT.md`; dashboard 1899ms → 671ms | Completed |
| §18 Accessibility | icons on every badge and callout; live regions; table semantics; `prefers-reduced-motion` in `globals.css` | `scripts/verify-accessibility.mjs` — 30 assertions: axe-core clean on 6 pages × 2 themes, drawer keyboard walk-through, reduced motion, 200% zoom, forced colours. Plus 148 hydration checks across 8 roles | Completed |
| §20 Documentation | ten documents | This table | Completed |

**§18 is complete except for one thing that cannot be automated.** Testing with
a real screen reader, and with a person who uses one, is tracked as R-039. The
audit reads the same accessibility tree a screen reader consumes and finds no
missing names or wrong roles, but it cannot judge whether the result is
comprehensible aloud.

**Not delivered by this work:** §8 backup restore drill and §9 monitoring,
both blocked on infrastructure access and unchanged by the refresh.

---

## §8 backup restore drill and §9 monitoring (2026-08-17)

The two items the entry above lists as not delivered. Both turned out to be
blocked on something missing from the codebase, not only on infrastructure
access — a drill needs a harness, and a threshold needs a query.

| Requirement | Evidence | State |
|---|---|---|
| §8 A restore can be rehearsed | `scripts/backup-restore-drill.mjs`; `docs/BACKUP_RESTORE_DRILL.md` §6 — 224.9s, 3617 rows, 181 tables reconciled, 285/285 tables, 916/916 policies, RLS on everywhere | **Partial.** Logical export, not a platform backup |
| §8 A restored database is verifiably complete | Reconcile phase compares row counts per table and object counts by class, now including event triggers | **Met.** One genuine miss on the first run, `public.rls_auto_enable`, fixed in migration 111; drill now reconciles 243/243 functions and 1/1 event triggers (R-040 closed) |
| §8 A rebuilt database enforces RLS on new tables | Migration 111; pgTAP suite 31 assertion 11; probe against `ihrms_rehearsal` returning `relrowsecurity = true` | **Met.** The identical probe returned false before the migration |
| §8 The platform's backups are restorable | — | **Not evidenced.** Needs a person, a scratch project, the dashboard |
| §8 An RPO/RTO target is met | — | **Not evidenced.** No target has been agreed, so no drill can fail |
| §8 The recovery point is known and watched | `scripts/check-backups.mjs`, 6 assertions; MONITORING.md signal 16; 8 unit tests | **Met.** Measured worst case is 48h, not the 24h the schedule implies; the gap was previously undetected (R-041) |
| §8 The recovery point is acceptable | — | **Not met.** PITR disabled; a paid-tier decision with a budget owner, recommendation on file |
| §9 Availability is observable | `GET /api/health`, `?deep=1`; 503 on an unreachable database | **Met** (signals 1–2) |
| §9 Thresholds are computable | `scripts/check-signals.mjs` — 9 of 15 signals against their stated thresholds | **Met** for 3–9, 12, 13, 15 |
| §9 Signals 10, 11, 14 | — | **Not met.** Auth and PostgREST logs; `pg_stat_statements` |
| §9 Alerts reach a named person | — | **Not evidenced.** No service, no routing, no acknowledged test alert |
| Load test measures what the application runs | `scripts/load-test.mjs` operations checked against the screens that issue them | **Met 2026-08-20.** Four of sixteen did not and were rewritten; one had no consumer at all |
| Load test measures against populated tables | Generator builds leave, notifications and payslips | **Met.** Five operations previously answered from empty tables in 0.1ms |
| p50/p95/p99 per operation against declared thresholds | LOAD_TEST_RESULTS.md §2, 30 iterations, 3 volumes | **Met.** 16 of 16 within budget; p95 distinct from p99 in all 48 measurements |
| Performance evidenced at target volume | — | **Not evidenced.** Single-threaded, read-only, generated data, one company. See §6 |

Both go-live gates stay `not_evidenced`. What changed is that they are now
blocked only on the parts that genuinely need a person, rather than on missing
engineering that was being described as an infrastructure problem.
