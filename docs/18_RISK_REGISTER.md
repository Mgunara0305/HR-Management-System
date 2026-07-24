# Risk Register

| ID | Risk | Likelihood | Impact | Controls and mitigation | Owner | Status |
|---|---|---:|---:|---|---|---|
| R-001 | Cross-company data disclosure | Medium | Critical | RLS, explicit scope, permission tests, audit, security review |  | Open |
| R-002 | Incorrect leave accrual/reversal | Medium | High | Ledger, idempotency, transactions, boundary/concurrency tests, reconciliation |  | Open |
| R-003 | Incorrect payroll | Medium | Critical | Effective-dated rules, independent test cases, parallel run, approval, lock, reconciliation |  | Open |
| R-004 | Confidential document exposure | Medium | Critical | Private buckets, permission-checked signed URLs, access logs |  | Open |
| R-005 | AI leaks restricted data | Medium | Critical | Approved tools, user scope, masking, adversarial tests, audit |  | Open |
| R-006 | Poor source-data quality | High | High | Profiling, duplicate review, validation, error files, reconciliation, owner sign-off |  | Open |
| R-007 | Scope too large for one delivery cycle | High | High | Phase gates, traceability, prioritised foundation, honest blockers |  | Open |
| R-008 | Statutory configuration becomes outdated | High | High | Effective dates, assigned owner, review reminders, no hardcoding |  | Open |
| R-009 | Scheduled job duplicates postings | Medium | High | Idempotency key, unique constraints, job ledger, replay tests |  | Open |
| R-010 | Backup cannot be restored | Medium | Critical | RPO/RTO, automatic backups, isolated restore exercises |  | Open |
| R-011 | Unfair performance ranking | Medium | High | Transparent method, evidence threshold, calibration, role comparison rules, human review |  | Open |
| R-012 | Bulk export misuse | Medium | Critical | Export permission, allowed columns, warning, audit, volume/rate limits |  | Open |
| R-013 | Payroll or leave policy not legally validated | Medium | Critical | Zimbabwe configuration checklist and authorised professional sign-off |  | Open |
| R-014 | Migration loses historical evidence | Medium | High | Source archive, snapshots, reconciliation, rollback/cutover plan |  | Open |
| R-015 | No Supabase project/credentials and no Docker on the dev machine: migrations, RLS tests, and end-to-end auth cannot run against a live database | High | High | Migrations + pgTAP suites are written and version-controlled; README documents `db push`/`db reset`; blocker recorded in PROJECT_STATUS; hand-written DB types to be replaced by generated types once linked (ADR-006) | Project owner | Open |
| R-016 | Hand-written TS database types drift from SQL migrations until types are generated from a live schema | Medium | Medium | Single source of truth is migrations; `npm run db:types` replaces the file once linked; zod validation at boundaries |  | Open |

A critical open risk blocks production unless formally accepted in writing by authorised leadership.
