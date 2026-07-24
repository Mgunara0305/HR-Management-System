# Server API and Domain Contract

## General rule

Every operation must authenticate, resolve scope, check permission, validate input, call domain logic, audit where required, and return a safe typed result. Never trust a client-supplied company, employee, manager, payroll, or case scope without verifying it.

## Response shape

```ts
type ActionResult<T> =
  | { ok: true; data: T; correlationId: string }
  | {
      ok: false;
      error: {
        code: string;
        message: string;
        fieldErrors?: Record<string, string[]>;
      };
      correlationId: string;
    };
```

Do not return SQL errors, stack traces, secrets, or restricted values.

## Mutation contract

Sensitive mutations need:

- Idempotency key where duplicate submission is possible
- Expected record version where concurrency matters
- Reason for manual/exceptional changes
- Approval/workflow reference where required
- Transactional domain operation
- Audit event

## Query contract

- Server-side permission filtering
- Explicit fields
- Pagination and bounded page size
- Stable sorting
- Validated filters
- Data freshness for analytics
- No unrestricted `SELECT *`

## AI tool contract

Each tool defines name, purpose, required permission, allowed sensitivity, input schema, date/scope rules, maximum results, calculation, evidence output, redaction, and audit category.

## Export contract

Require report ID, validated filters, approved columns, permission, sensitivity warning, export audit, background generation for large files, and expiring download link.
