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
