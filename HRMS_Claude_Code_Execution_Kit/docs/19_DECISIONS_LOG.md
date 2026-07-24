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
