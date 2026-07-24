# System Architecture

## Goals

- Secure multi-company isolation
- Explicit domain boundaries
- Reproducible calculations
- Auditable workflows
- Permission-aware reporting and AI
- Efficient server-side data access
- Replaceable integration adapters
- Safe deployment and rollback

## Logical architecture

```mermaid
flowchart LR
    U[Browser / PWA] --> W[Next.js Application]
    W --> A[Auth and Session]
    W --> B[Server Actions / Route Handlers]
    B --> P[Permission and Scope Service]
    B --> D[Domain Services]
    D --> Q[Data Access Layer]
    Q --> S[(Supabase PostgreSQL)]
    D --> F[Private Supabase Storage]
    D --> N[Notification Service]
    D --> R[Reporting Service]
    D --> J[Background Jobs]
    B --> AI[AI Orchestrator]
    AI --> T[Approved HR Data Tools]
    T --> P
    T --> Q
    D --> I[Integration Adapters]
    B --> AU[Audit Service]
    J --> AU
    AI --> AU
```

## Layers

### Client

Server-rendered pages where practical and client components only for interactive needs. No service-role database calls. Do not store confidential records in unsafe browser storage.

### Server boundary

Every action authenticates the user, validates input, resolves organisational scope, checks permission, calls a domain service, records audit where required, and returns a safe typed result.

### Domain services

Organisation, identity/access, employees, recruitment, onboarding, leave, attendance, payroll, performance, training, relations, safety, assets, expenses, documents, engagement, succession, offboarding, helpdesk, notifications, reporting, and AI each own their business rules.

### Persistence

PostgreSQL is the system of record. Use migrations, constraints, RLS, indexes, transactions, and approved analytics views.

### Storage

Private buckets by data classification. Metadata lives in PostgreSQL. Signed URLs are generated after record-level permission checks and expire quickly.

### AI

Server-side orchestration only. The model calls strict, approved tools that apply the same permission and scope logic as normal reports. No unrestricted SQL.

## Recommended repository structure

```text
app/
components/
config/
domains/
  organisation/
  employees/
  recruitment/
  onboarding/
  leave/
  attendance/
  payroll/
  performance/
  training/
  relations/
  safety/
  assets/
  expenses/
  documents/
  offboarding/
  reporting/
  ai/
lib/
  auth/
  permissions/
  audit/
  database/
  storage/
  validation/
  notifications/
  jobs/
  integrations/
  observability/
supabase/
  migrations/
  seed/
  tests/
tests/
  unit/
  integration/
  e2e/
docs/
```

Adapt to existing repository conventions rather than moving code without value.

## Atomic transactions

Required for:

- Leave reservation, approval, cancellation, and reversal
- Monthly leave accrual
- Payroll snapshot/posting and controlled reopening
- Loan repayments
- Candidate-to-employee conversion
- Final settlement and offboarding
- Asset issue and return
- Effective-dated assignment and compensation changes

## Idempotency

Use unique logical keys for leave accrual, payroll imports, notifications, integration events, and scheduled reports. Record job attempts and outcomes.

## Stable error codes

Examples: `UNAUTHENTICATED`, `FORBIDDEN`, `VALIDATION_ERROR`, `CONFLICT`, `INSUFFICIENT_LEAVE_BALANCE`, `PAYROLL_LOCKED`, `OUTSIDE_APPROVAL_SCOPE`, `DOCUMENT_ACCESS_DENIED`, `DEPENDENCY_INCOMPLETE`, `INTEGRATION_UNAVAILABLE`.

Never expose internal SQL, secrets, stack traces, or restricted fields.

## Observability

Capture correlation IDs, redacted errors, slow queries, job outcomes, import reconciliation, payroll/leave posting totals, AI tool failures, and security anomalies.

## Environment isolation

Use separate staging and production resources, secrets, storage, AI keys, integrations, and jobs. Do not copy real production HR data into development without approved anonymisation.
