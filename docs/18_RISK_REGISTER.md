# Risk Register

| ID | Risk | Likelihood | Impact | Controls and mitigation | Owner | Status |
|---|---|---:|---:|---|---|---|
| R-001 | Cross-company data disclosure | Medium | Critical | RLS, explicit scope, permission tests, audit, security review |  | Open |
| R-002 | Incorrect leave accrual/reversal | Medium | High | **Mitigated 2026-07-27:** immutable ledger + UNIQUE idempotency keys; 25 pgTAP assertions prove 2.5/month, 30/year, retry-safety, single deduction, single reversal; `reconcile_leave_balances` reports drift | Project owner | Mitigated |
| R-003 | Incorrect payroll | Medium | Critical | Effective-dated rules, independent test cases, parallel run, approval, lock, reconciliation | Engineering | Mitigated — engine built with effective-dated rules only; pgTAP 10 asserts every component against an independent hand calculation and `tests/unit/payroll-math.test.ts` reproduces it in a second implementation; five-way reconciliation; separation of duties and immutability enforced in SQL. **Parallel run and professional sign-off remain outstanding (R-013, R-020)** |
| R-004 | Confidential document exposure | Medium | Critical | Private buckets, permission-checked signed URLs, access logs |  | Open |
| R-005 | AI leaks restricted data | Medium | Critical | Approved tools, user scope, masking, adversarial tests, audit |  | Open |
| R-006 | Poor source-data quality | High | High | Profiling, duplicate review, validation, error files, reconciliation, owner sign-off |  | Open |
| R-007 | Scope too large for one delivery cycle | High | High | Phase gates, traceability, prioritised foundation, honest blockers |  | Open |
| R-008 | Statutory configuration becomes outdated | High | High | Effective dates, assigned owner, review reminders, no hardcoding |  | Open |
| R-009 | Scheduled job duplicates postings | Medium | High | **Mitigated 2026-07-27:** two-layer idempotency (job_runs logical key + ledger UNIQUE key); replay proven to process 0 rows | Project owner | Mitigated |
| R-010 | Backup cannot be restored | Medium | Critical | RPO/RTO, automatic backups, isolated restore exercises |  | Open |
| R-011 | Unfair performance ranking | Medium | High | Transparent method, evidence threshold, calibration, role comparison rules, human review |  | Open |
| R-012 | Bulk export misuse | Medium | Critical | Export permission, allowed columns, warning, audit, volume/rate limits |  | Open |
| R-013 | Payroll or leave policy not legally validated | Medium | Critical | Zimbabwe configuration checklist and authorised professional sign-off |  | Open |
| R-014 | Migration loses historical evidence | Medium | High | Source archive, snapshots, reconciliation, rollback/cutover plan |  | Open |
| R-015 | No Supabase project/credentials and no Docker on the dev machine | High | High | **Closed 2026-07-25:** dev project linked, 12 migrations applied, 70/70 pgTAP + 46/46 HTTP checks pass on hosted DB. Docker-based `supabase test db` still outstanding for CI (suites run hosted via scripts/run-pgtap.mjs) | Project owner | Closed |
| R-016 | Hand-written TS database types drift from SQL migrations | Medium | Medium | **Closed 2026-07-25:** types generated from the live schema (`npm run db:types`); `types.ts` is now a thin alias shim over generated `database.types.ts` |  | Closed |
| R-017 | Platform privilege defaults differ from assumptions (live verification found missing table grants and PUBLIC-executable functions) | Medium | Critical | Explicit grants + function-privilege migrations (0011/0012) with default-privilege rules for future objects; pgTAP suite 04 asserts anon has no access; re-verify on every new environment | Project owner | Mitigated |
| R-018 | STABLE definer-function SELECT policies deny INSERT…RETURNING (three occurrences found live) | High | High | Pattern documented (ADR-011): pre-generate UUIDs, never RETURNING on such tables; harness verify-live4 guards employees path | Engineering | Mitigated |
| R-019 | Medical-document permission held only by super admin by default | Medium | Medium | Deliberate default; assign employees.read_medical before UAT and record who holds it | Project owner | Open |
| R-020 | Placeholder statutory rates mistaken for legal rates | Medium | Critical | Seed opens with a loud banner stating the rates are illustrative and must not be used to pay a real person; the configuration screen repeats the warning; every rule version requires a `source_reference` and an approver before it can be saved; `docs/21_ZIMBABWE_CONFIGURATION_CHECKLIST.md` gates production use | Payroll + Engineering | Open — closes only when authorised rates are entered, a parallel run is reconciled, and payroll/finance/HR/management sign off |
| R-021 | Bank payment file contains full account numbers | Medium | Critical | The CSV export is the only path where account numbers leave the database; gated on `payroll.export`, audited with batch id and row count; every screen renders the masked form; duplicate-account detection raises a blocker before payment | Payroll + Engineering | Mitigated — file handling and transmission to the bank remain an operational control |

A critical open risk blocks production unless formally accepted in writing by authorised leadership.
