# Architecture and Product Decisions Log

## ADR-001 — Immutable leave ledger

- **Status:** Accepted
- **Decision:** Leave balances derive from append-only transactions. A cached balance may be used only with reconciliation.
- **Reason:** Supports traceability, reversal, concurrency safety, and historical explanation.
- **Consequences:** Posting logic requires transactions, idempotency, and reconciliation tests.

## ADR-002 — Effective-dated rules

- **Status:** Accepted
- **Decision:** Payroll, statutory, leave, benefit, currency, compensation, assignment, and policy rules use effective dates.
- **Reason:** Historical results must remain reproducible after rules change.
- **Consequences:** Payroll and other calculations store the rule version used.

## ADR-003 — Controlled AI tools

- **Status:** Accepted
- **Decision:** The AI assistant cannot run unrestricted SQL. It calls approved permission-aware domain tools.
- **Reason:** Protects confidentiality, consistency, and auditability.
- **Consequences:** New question categories may require new reviewed tools.

## ADR-004 — Private document storage

- **Status:** Accepted
- **Decision:** Employee and case files use private storage and short-lived permission-checked signed URLs.
- **Reason:** File paths alone are not authorisation.
- **Consequences:** Viewing and downloading require server actions and access audit.

## ADR-005 — Access helpers as SECURITY DEFINER functions in an `app` schema

- **Status:** Accepted
- **Date:** 2026-07-24
- **Context:** RLS policies and server code both need one authoritative access decision (permission × company scope × active user).
- **Decision:** All access checks live in `app.has_permission`, `app.has_permission_in_company`, `app.in_company_scope`, and `app.is_active_user` (SECURITY DEFINER, STABLE, pinned `search_path`). RLS policies wrap calls in `(select …)` so the planner caches them per statement. PostgREST exposes only thin `public.*` wrappers.
- **Alternatives considered:** Inline policy subqueries (duplicated logic, drift risk); JWT custom claims (stale on role change).
- **Consequences:** Role/permission changes apply immediately; helper functions are the single point to audit for access logic.

## ADR-006 — Hand-maintained Database types until a live project is linked

- **Status:** Accepted
- **Date:** 2026-07-24
- **Context:** `supabase gen types` requires a running database; none is linked yet (no credentials, no Docker).
- **Decision:** `src/lib/database/types.ts` is hand-written with `type` aliases (interfaces break supabase-js inference) and `Insert/Update = Partial<Row>`; zod schemas enforce required fields at every boundary. Regenerate with `npm run db:types` once linked.
- **Consequences:** Field drift between SQL and TS is possible until generation replaces the file; migrations remain the source of truth.

## ADR-007 — Company context via validated cookie

- **Status:** Accepted
- **Date:** 2026-07-24
- **Context:** Users with multi-company access need an active-company selector that server components can read.
- **Decision:** The active company id is stored in an httpOnly cookie and re-validated against the caller's visible companies on every request (`getActiveCompany`); an invalid cookie silently falls back to the first visible company. The cookie is a UI convenience only — RLS and `requirePermissionInCompany` remain the enforcement.
- **Consequences:** No client-side trust in the cookie value; switching companies revalidates the whole layout.

## ADR-008 — Kit documents copied to repository root

- **Status:** Accepted
- **Date:** 2026-07-24
- **Context:** `CLAUDE.md` references `docs/…`, `prompts/…`, `checklists/…` relative to the repository root, but the kit shipped them inside `HRMS_Claude_Code_Execution_Kit/`.
- **Decision:** `docs/`, `prompts/`, `checklists/`, `database/`, `api/`, `templates/`, and `.env.example` are copied to the root as the working copies; the kit folder is preserved as the pristine original. Root copies are authoritative.
- **Consequences:** Status/traceability updates happen in the root copies only.

## ADR-009 — Explicit, deny-by-default database privileges

- **Status:** Accepted
- **Date:** 2026-07-25
- **Context:** Live verification showed the hosted project grants no table
  privileges to API roles by default, and PostgreSQL grants EXECUTE on
  functions to PUBLIC — two opposite failure modes (everything broken vs.
  anon-callable functions).
- **Decision:** Privileges are explicit in migrations: `authenticated` gets
  select/insert/update/delete on tables (RLS filters rows; TRUNCATE never
  granted), `service_role` gets all, `anon` gets nothing; all function
  EXECUTE is revoked from PUBLIC/anon and re-granted per function. Default
  privileges make future tables/functions inherit these rules.
- **Consequences:** New tables/functions in later phases are covered
  automatically; suite 04 guards the anon boundary.

## ADR-010 — uuid validation matches PostgreSQL, not RFC-4122

- **Status:** Accepted
- **Date:** 2026-07-25
- **Context:** zod v4's `z.uuid()` enforces RFC-4122 version/variant bits and
  rejected the development seed's synthetic ids (e.g. `22222222-…`), breaking
  every form referencing seeded rows.
- **Decision:** `uuidSchema` uses `z.guid()` — any 8-4-4-4-12 hex string —
  matching what the PostgreSQL `uuid` type accepts. Regression unit test in
  `tests/unit/validation.test.ts`.
- **Consequences:** Application ids (gen_random_uuid) are unaffected; seed
  and imported historical ids validate consistently with the database.

## ADR-011 — No INSERT…RETURNING on tables with self-referential SELECT policies

- **Status:** Accepted
- **Date:** 2026-07-27
- **Context:** RLS SELECT policies on `employees` and `documents` resolve
  through STABLE SECURITY DEFINER functions that query the same table. Under
  READ COMMITTED, those functions evaluate against the statement snapshot,
  which cannot include the row being inserted — so `INSERT … RETURNING` is
  always denied (42501) even for fully authorised writers. Found live three
  times (documents, wizard drafts, import commits).
- **Decision:** For any table whose SELECT policy self-queries, application
  code pre-generates the UUID (`crypto.randomUUID()`) and inserts WITHOUT
  RETURNING. Verified by scripts/verify-live4.mjs and the documents E2E.
- **Consequences:** Later phases (leave, payroll) must follow the pattern for
  ledger/case tables with hierarchy- or ownership-based visibility.

## ADR-012 — Leave and time logic lives in SECURITY DEFINER SQL functions

- **Status:** Accepted
- **Date:** 2026-07-27
- **Context:** Leave submission, approval, cancellation, accrual, attendance
  derivation, roster publication, and overtime approval each mutate several
  tables and must be atomic and retry-safe. Implementing them in server
  actions would make partial writes and double-posting possible under
  retries, and would let a future AI tool or job bypass the rules.
- **Decision:** These operations are `SECURITY DEFINER` PL/pgSQL functions
  with permission checks inside. Server actions authenticate, validate with
  zod, call the function, and map SQL errors to stable codes.
- **Consequences:** One implementation serves UI, cron, and future tooling;
  transactions are genuinely atomic; tests target the functions directly.

## ADR-013 — Immutable ledger with rebuildable projections

- **Status:** Accepted
- **Date:** 2026-07-27
- **Context:** A single mutable balance column cannot explain itself, cannot
  be audited, and corrupts silently under concurrency.
- **Decision:** `leave_ledger` (and `time_off_in_lieu_ledger`) are
  append-only with UNIQUE idempotency keys; corrections are reversal
  transactions. `leave_balance_projections` is a cache maintained
  incrementally, rebuildable from the ledger, with
  `reconcile_leave_balances()` reporting divergence.
- **Consequences:** Balances are explainable transaction by transaction; a
  retried job is a no-op; reconciliation is a routine operation, not a
  rescue.

## ADR-014 — Attendance exceptions never trigger automatic consequences

- **Status:** Accepted
- **Date:** 2026-07-27
- **Context:** Attendance systems that auto-deduct pay or auto-raise
  discipline cause unfair outcomes from missing punches and device faults.
- **Decision:** A missing punch becomes an exception status, never an
  invented time. `payroll_impact` and `disciplinary_flag` are HR-only
  decisions recorded after human review, and both are audited. Phase 4 reads
  the flag; it never sets it.
- **Consequences:** Every financial or disciplinary consequence traces to a
  named person and a recorded reason.

## Decision template

### ADR-XXX — Title

- **Status:** Proposed / Accepted / Superseded / Rejected
- **Date:**
- **Context:**
- **Decision:**
- **Alternatives considered:**
- **Reason:**
- **Consequences:**
- **Related requirements:**

## ADR-015 — Statutory rates are data, never code

**Context.** Tax bands, contribution rates and ceilings change by law, often
mid-year, and differ by jurisdiction. Any figure compiled into the
application becomes a deployment to change and an invisible assumption.

**Decision.** All statutory parameters live in `statutory_rule_sets` and
`tax_bands` as effective-dated rows. Each version carries `source_reference`
(where the figures came from) and `approved_by`/`approved_at`. The engine
resolves rules by period end date. No rate, band, ceiling or threshold
appears in SQL function bodies or TypeScript.

**Consequences.** A rate change is a configuration action with provenance, not
a release. Historical runs keep their rules. The system ships with no legal
rates at all, so a deployment cannot accidentally pay someone using
developer placeholders — the seed is explicit that its figures are fictional.

---

## ADR-016 — Payroll results are frozen snapshots, not live joins

**Context.** A payslip must still be explainable years later, after the
employee has changed grade, bank, department and name.

**Decision.** `payroll_employee_snapshots` copies the employee facts that
affect or explain pay at calculation time — name, employee number, grade,
department, cost centre, masked bank account, tax number, basic salary,
proration — and stores the resolved statutory rule versions and their results
in a `rule_versions` JSON column. Payslips render from the snapshot, never
from a join to current master data.

**Consequences.** Storage cost per run is higher. In exchange, reprinting a
payslip cannot produce a different document than the one originally issued,
and an auditor can see which rule version produced each figure without
reconstructing history.

---

## ADR-017 — Separation of duties enforced in the database

**Context.** "The preparer cannot approve" is a control that must hold
regardless of entry point — UI, API, direct SQL, or a future integration.

**Decision.** `transition_payroll_run` compares the approving user against
`submitted_by` and raises `42501` when they match, and `decide_employee_loan`
does the same against the requester. Permission checks alone are not
sufficient, because one person can legitimately hold both `payroll.process`
and `payroll.approve`.

**Consequences.** A single-person payroll team cannot complete a run without a
second authorised person. This is intentional; the alternative is a control
that exists only in the interface.

---

## ADR-018 — Locking consumes sources; reopening releases only what is safe

**Context.** Overtime and loan instalments must be paid exactly once, but a
run may legitimately need reopening.

**Decision.** Locking marks overtime `locked_by_payroll` and loan schedule
rows `paid`, writing `loan_repayments` with an idempotency key. Reopening
releases overtime (it has not left the business) but leaves loan repayments
posted (they have reduced a real balance). Reversing a repayment is a
deliberate correction, not a side effect of reopening.

**Consequences.** Reopen-and-recalculate is safe for the common case
(a late allowance, a wrong salary) without silently unwinding financial
postings.
