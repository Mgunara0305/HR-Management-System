# Project Status

Allowed states: `Not started`, `In progress`, `Implemented`, `Tested`, `Completed`, `Blocked`.

Last updated: 2026-07-30 (payroll engine complete; commissioning pending).

## Payroll: three separate states

These are routinely conflated, and conflating them is how a system that is
technically finished gets treated as ready to pay people.

| State | Status | Meaning |
|---|---|---|
| **Payroll engineering** | **Complete** | The statutory engine, commissioning controls and production gates are built and tested. 682 pgTAP assertions, 110 unit tests, 93/93 migration replay. Tagged `payroll-engine-complete`. |
| **Payroll commissioning** | **Pending** | No authorised figure exists in the system. Every rule set is `draft`, every one is marked `is_test`. 17 blockers outstanding across 6 intake categories — see `docs/PAYROLL_COMMISSIONING_INTAKE.md`. Waiting on external input, not on engineering. |
| **Payroll production activation** | **Blocked** | Approval, locking, payment marking, payslip publication, bank files, journals, statutory returns and expense payment are refused by trigger. Calculation stays open and every preview is marked `TEST PAYROLL — NOT FOR PAYMENT OR STATUTORY SUBMISSION`. |

Development may proceed to the next HRMS phase. **The payroll production gates
stay active regardless of what is built next**, and closing them is not an
engineering task — it needs authorised figures, the instruments that set them,
three real people per rule, and a parallel run prepared independently.

```bash
node scripts/run-sql.mjs supabase/checks/readiness.sql   # exits non-zero while blocked
node scripts/generate-intake.mjs                          # regenerate the intake list
```

## Blockers

- **BLK-001 — RESOLVED 2026-07-25.** Development Supabase project linked;
  all 12 migrations applied via CLI; seed loaded; 70/70 pgTAP assertions and
  46/46 HTTP live-verification checks pass against the hosted database.
  Docker remains unavailable, so `supabase test db` runs are substituted by
  `scripts/run-pgtap.mjs` against the hosted dev project.
- **BLK-002 — Email delivery unconfigured (open, non-blocking for dev).**
  Supabase built-in SMTP only delivers to project-team addresses. Reset and
  invite flows verified end-to-end with admin-generated links. Configure
  production SMTP before UAT.

## Phase 0 — Discovery

- [x] Repository inspected — kit docs only; no prior code (Completed)
- [x] Supabase inspected — no project linked; recorded as BLK-001 (Completed)
- [x] Existing functionality inventoried — none pre-existing (Completed)
- [x] Data sources and policies inventoried — none supplied yet; import templates in `templates/imports` (Completed)
- [x] Branding and product name confirmed — temporary values from master prompt (IHRMS) (Completed)
- [ ] Local, staging, and production environments confirmed — **Blocked (BLK-001)**
- [x] Risks, decisions, and traceability initialised (Completed)

## Phase 1 — Foundation

- [x] Architecture and repository standards — strict TS, domain folders, stable error codes, redacted logging, quality-gate scripts (**Completed**)
- [x] Authentication and profiles — sign-in/out, reset, invite acceptance, session proxy, active-user checks, login history (**Tested** live: browser + HTTP harnesses; report §5)
- [x] Roles, permissions, and scopes — 57-permission catalogue, 20 system roles, company/branch/department scopes, delegated-approvals table (**Tested**: pgTAP suites 02/04, harness role-write checks)
- [x] Multi-company organisation — full structure incl. calendars/holidays (**Tested**: UI CRUD + isolation checks; company scoping proven at SQL and HTTP levels)
- [x] RLS framework and tests — policies on all 39 tables (**Tested**: 70/70 pgTAP on hosted dev DB; Docker run substituted, see BLK-001 note)
- [x] Audit framework — append-only `audit_logs` (**Tested**: UI actions produced matching audit rows; append-only verified by pgTAP)
- [x] Workflow foundation — tables + RLS (**Implemented**; first consumer is leave in Phase 3)
- [x] Notifications foundation — badge, centre, mark-read (**Tested** live)
- [x] Settings — effective-dated values + UI (**Tested** live: company-scoped value created via UI)
- [x] Responsive shell and navigation (**Tested** live: desktop + mobile layouts, permission-filtered nav per role)
- [x] CI/quality checks — lint, typecheck, vitest (21 tests), production build (**Tested**; generated DB types in use)

Phase 1 exit criterion — foundation permission and cross-company tests pass —
**met on the live development database** (2026-07-25). Residual UAT items in
report §7. Phase 2 (Core HR) may begin.

## Phase 2 — Core HR

Completed 2026-07-27 — see docs/30 (implementation) and docs/31 (live
verification: pgTAP 103/103, HTTP harnesses 78/78).

- [x] Employee master — snapshot + gated identity table, wizard with drafts/duplicates/atomic finalisation (**Tested**)
- [x] Contacts, dependants, beneficiaries — incl. beneficiary percentage checks (**Tested**)
- [x] Contracts and assignments — effective-dated, one open primary, cycle-guarded reporting (**Tested**)
- [x] Compensation and bank/statutory details — **deferred by design to Phase 4** (permissions reserved: employees.read_bank/read_compensation etc.; no salary fields exposed in Phase 2)
- [x] Qualifications, skills, and experience — plus languages and memberships (**Tested**)
- [x] Employee history — single append-only ledger for all movement types; idempotent change application (**Tested**)
- [x] Private documents — no-client-policy bucket, 60-s signed URLs, versions, access logs, required-doc rules, sensitivity tiers (**Tested**)
- [x] Organisation chart — real assignments, vacant positions, acting badges (**Tested**)
- [x] Employee/manager self-service foundations — /my/profile, /my/team, /my/documents, change requests (**Tested**)
- [x] Imports — resumable wizard, all-valid-or-nothing commit via finalize_employee (**Implemented**; UI click-through listed for UAT)

## Phase 3 — Leave and attendance

- [x] Working calendars and holidays — shutdown periods, special days, employee calendar assignments (**Tested**: pgTAP 07 day-calculation assertions)
- [x] Leave types, policies, versions, and assignments — 14 types, effective-dated rules, 8-level scope resolution (**Tested**: live policy resolution in accrual + request suites)
- [x] Leave ledger and balance reconciliation — append-only ledger, rebuildable projections, `reconcile_leave_balances` (**Tested**: pgTAP 07/09, zero divergence)
- [x] 2.5-day monthly accrual job — idempotent, proration, eligibility toggles (**Tested**: 2.5/month, 30/year, retry-safe, mid-year hire)
- [x] Leave request and approval/cancellation — reservation → deduction → reversal, self-approval refused, duplicates blocked (**Tested**: full lifecycle in pgTAP 07)
- [x] Leave calendars and reports — personal/team calendar, six report tabs with audited exports (**Tested**: live harness 5)
- [x] Attendance and raw events — append-only events, timezone-correct derivation, one record per employee-day (**Tested**: pgTAP 08)
- [x] Absence explanations and reviews — detection job, explanation workflow, HR-only payroll/disciplinary flags (**Tested**: live + RLS suites)
- [x] Shifts and rosters — templates, patterns, rosters with publish validation, swaps (**Tested**: pgTAP 08 double-booking + leave-clash guards)
- [x] Overtime — requests, approvals, payroll-ready records with lock, TOIL ledger (**Tested**: pgTAP 08)
- [x] Critical leave and attendance tests — 57 new pgTAP assertions, 27 new HTTP checks (**Tested**)

Phase 3 exit criteria met on the live development database (2026-07-27).
Residual items in docs/33 §7. Phase 4 (Payroll) may begin.


## Phase 4 — Payroll

- [x] Payroll configuration and periods — **Tested** (groups, periods, earning/deduction types)
- [x] Effective-dated rules — **Tested** (`statutory_rule_sets` + `tax_bands`; no rate in code; provenance and approver required; versions frozen once they price a locked run)
- [x] Earnings, deductions, and contributions — **Tested**
- [x] Source imports — **Tested** (approved overtime and loan schedules consumed via `payroll_source_links`; attendance/leave interfaces from Phase 3)
- [x] Calculation and snapshots — **Tested** (frozen snapshots incl. `rule_versions`; 23 assertions vs an independent hand calculation)
- [x] Exceptions/anomalies — **Tested** (4 blockers, 4 warnings; blockers stop submission)
- [x] Approval and lock — **Tested** (separation of duties in SQL; locked results immutable by trigger)
- [x] Controlled reopen — **Tested** (permission + ≥10-char reason; previous version archived)
- [x] Payslips — **Tested** (generate → publish; publication gates employee visibility)
- [x] Bank file — **Tested** (batch total = run net; export gated on `payroll.export` and audited)
- [x] Accounting journals — **Tested** (balanced double entry incl. employer-contribution liability)
- [x] Reports and reconciliation — **Tested** (five control checks, all tying on the live run)
- [x] Benefits, loans, and advances — **Tested** (atomic schedules, self-approval refused, repayment posted once)
- [ ] Parallel payroll sign-off — **Not started.** Requires authorised statutory rates, a parallel run against the existing process, and written sign-off (R-013, R-020)

Phase 4 exit criteria met on the live development database (2026-07-28):
236/236 pgTAP assertions, 41/41 unit tests, 141/141 HTTP checks across
Phases 1–4. The June run was calculated live — 32 employees, net 28,442.52,
zero exceptions, all five reconciliation checks tying.

**Phase 4 is complete for engineering purposes but must not process real pay
until the parallel run and professional sign-off are done.** Phase 5 (Talent)
may begin.

## Phase 5 — Talent

- [x] Recruitment — **Tested** (workforce requests with headcount approval, vacancies, postings, candidates, configurable pipeline, weighted interview scorecards, checks, offers, talent pools; conversion to employee without re-keying)
- [x] Onboarding — **Tested** (templates with validated task dependencies, plans generated from a template, evidence requirements, dependency release)
- [x] Probation — **Tested** (objectives, check-ins, confirm/extend/fail requiring assessed objectives and recorded reasoning; failing probation does not end employment)
- [x] Performance reviews — **Tested** (configurable scales and weights, goals/KRAs/KPIs, evidence, self and manager assessment, calibration, finalisation)
- [x] Explainable scoring (PRF-002) — **Tested** (`explain_performance_review` contributions sum to the score; shown to the employee; reproduced independently in unit tests)
- [x] Improvement plans — **Tested** (closure requires assessed objectives, a check-in and a written outcome)
- [x] Training and skills — **Tested** (one skills catalogue, computed gaps, budgets, sessions with capacity, results feeding the skills matrix by trigger)
- [x] Succession and career — **Tested** (critical roles, successors with reasoning, career paths, retention assessments as recorded judgements)

Phase 5 exit criteria met on the live development database (2026-07-28):
363/363 pgTAP assertions across 18 suites, 59/59 unit tests and 188/188 live
HTTP checks across Phases 1-5. Ten defects were found and fixed during the
phase, including two genuine over-grants - see docs/47 §5.

Phase 6 (Employee relations) may begin.

## Phase 6 — Employee relations

- [x] Discipline — **Tested** (notice before hearing, hearing before sanction, investigator separated from decision-maker, appeal separated from the original decider, immutable minutes and determined allegations, warnings that expire and stop counting)
- [x] Grievances and whistleblowing — **Tested** (grievances handled by someone who is neither the raiser nor the subject; **anonymous reports store no reporter link at all**, reachable only by reference and a bcrypt-hashed one-time code, with de-anonymisation refused)
- [x] Health and safety — **Tested** (incidents, anonymous near-miss reporting, root-cause investigation, corrective actions on the hierarchy of control, PPE, inspections, return to work, statistics that carry their caveats)
- [x] Policies and acknowledgements — **Tested** (immutable published versions, audiences, append-only acknowledgements, computed outstanding list)
- [x] Restricted storage/access tests — **Tested** (suite 20: 41 assertions on exactly who can read a case, a grievance, a report and an injury)

Phase 6 exit criteria met on the live development database (2026-07-28):
456/456 pgTAP assertions across 21 suites, 76/76 unit tests and 238/238
live HTTP checks across Phases 1-6.

Phase 7 (Supporting operations) may begin.

## Phase 7 — Supporting operations

- [x] Assets — **Tested** (one live holder per asset enforced, acknowledgement as the employee's own act, condition on return, loss and damage with a cost-recovery decision that requires reasoning and freezes once taken)
- [x] Travel and expenses — **Tested** (per diem and mileage rates as effective-dated configuration with a source reference and approver; the claimant enters days or kilometres and the database prices the line; duplicate detection that warns rather than blocks; nobody approves their own claim)
- [x] HR helpdesk — **Tested** (service levels stamped onto a ticket when it opens, so a later change cannot make a breach look compliant; internal notes separated from replies; satisfaction rated only by the raiser)
- [x] Engagement — **Tested** (anonymous responses carry no respondent link, undeclared attributes are stripped on insert, and results below the configured minimum return **no average and no response count**)
- [x] Offboarding — **Tested** (clearance generated from the assets, loans, advances and leave actually outstanding; final pay refused while a mandatory item is open; completion archives the employee record rather than deleting it)
- [x] Document/letter generation — **Tested** (versioned templates approved before use, declared merge fields, a compensation gate on letters disclosing pay, and the issued text stored rather than re-rendered)

Phase 7 exit criteria met on the live development database (2026-07-29):
534/534 pgTAP assertions across 24 suites, 97/97 unit tests and 285/285
live HTTP checks across Phases 1-7.

**The seeded per diem and mileage rates are development placeholders** and,
like the payroll statutory rates, must be replaced with authorised figures
before anyone is reimbursed against them (R-027).

Phase 8 (Intelligence and analytics) may begin.

## Phase 8 — Intelligence and analytics

- [x] Governed metric catalogue — 10 metrics carrying definition, method and caveat; migration 78 refuses to apply if any entry names a function or permission that does not exist
- [x] Role dashboards — every tile resolves to a catalogue metric and links to its definition, method and caveat. The definitions rendered are scoped to the tiles that viewer can actually see, so an employee is not shown definitions for figures they cannot see. 19 dashboard metrics added in migration 95; the migration refuses to apply if a tile has no definition
- [x] Report catalogue and exports — 8 reports, each a `SECURITY INVOKER` function named by the catalogue; CSV export re-runs server-side and is recorded before the file is handed over (Excel and PDF declared but not implemented)
- [x] Global search — permission-filtered; a record you cannot open is neither shown nor counted; disciplinary, grievance and whistleblowing records are absent from the surface entirely
- [x] AI tool layer — five `SECURITY INVOKER` tools; restricted categories have no tool registered against them at all
- [x] AI assistant — deterministic router with provenance on every figure; a language model may sit in front without any safety property depending on it
- [x] AI evaluation and security tests — 37 adversarial pgTAP assertions (suite 26); found that the guard was broken outright and that the assistant offered ordinary employees nothing
- [x] Scheduled reports and analytics jobs — `run_report_schedules` checks each recipient's permission at send time and records a skip with its reason; wired into `/api/jobs/report-schedules`

## Phase 9 — Production readiness

- [x] Full regression — 634 pgTAP, 110 unit, 329 live HTTP checks, all passing
- [x] RLS and permission suite — RLS enabled *and forced* on all 263 tables; 522 policies; pgTAP suite 28 asserts it as a whole-database invariant
- [x] Security testing — anon reduced to two anonymous-whistleblowing functions and no table privilege; TRUNCATE/TRIGGER/REFERENCES revoked from 133 tables; every SECURITY DEFINER function pins its search_path; no committed secrets
- [x] Performance testing — 393 indexes added for join paths and RLS predicates; 0 unindexed policy predicates remain; 273 actor-column FKs deliberately left unindexed. **Load testing at realistic volumes still outstanding**
- [x] Accessibility testing — 13/13 structural checks, 12/12 routes. Contrast, focus order and keyboard behaviour need a real browser and are **not** claimed
- [x] Migration rehearsal and reconciliation — all 84 migrations replay into an empty database; 9 inventories identical to development. Found and fixed a defect that would have broken the first deployment
- [ ] Backup restore test — **needs infrastructure access** (runbook §4)
- [ ] User acceptance testing — **needs the HR team** (runbook §6)
- [x] Zimbabwe configuration validation — statutory and travel rates verified as development placeholders; `app.production_readiness()` reports them as blockers
- [ ] Staging deployment — **needs staging credentials** (runbook §2)
- [ ] Production deployment — **needs explicit authorisation; irreversible** (runbook §3)
- [ ] Monitoring and support — **needs hosting/alerting accounts** (runbook §5)
- [x] Documentation — production readiness report, go-live runbook, completion report
- [x] Final completion report — `docs/68_PROJECT_COMPLETION_REPORT.md`

**Go-live gate: 17 blockers outstanding.** Run `node scripts/run-sql.mjs supabase/checks/readiness.sql`; it exits non-zero while any remain.

## Payroll commissioning stage — complete as apparatus, pending as activity

- [x] Blocker register, computed rather than narrated (`app.commissioning_blockers()`)
- [x] Intake grouping into six categories with owner and required evidence
- [x] Test/production separation enforced by trigger — a test record cannot be verified, approved or scoped to production
- [x] Source instruments bound as documents, in a table that is not the employee register
- [x] Emergency override of separation of duties: recorded, reasoned, expiring, reported
- [x] Evidence mode on all five worked examples — they refuse on uncommissioned rules
- [x] Parallel-payroll comparison, 17 measures, mandatory provenance, zero-tolerance sign-off gate
- [x] Blank templates for all nine configuration areas, containing no figures
- [x] Staging commissioning guide — build from migrations, never clone development
- [x] Tagged `payroll-engine-complete`
- [ ] **Authorised statutory figures** — external
- [ ] **Source instruments on file** — external
- [ ] **Company travel, rounding and cutoff policies** — external
- [ ] **Three real approvers per rule** — external
- [ ] **Independent parallel payroll, two cycles** — external
- [ ] **Staging project provisioned** — needs credentials
