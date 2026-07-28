# Accrual and Scheduled Job Operations Guide

## Endpoints

```
POST /api/jobs/leave-accrual          previous calendar month
POST /api/jobs/carry-forward-expiry   expires unused carry-forward
POST /api/jobs/detect-absences        yesterday
POST /api/jobs/finalise-attendance    the day before yesterday
```

Every call requires the header `x-cron-secret: $CRON_SECRET`. Without it the
endpoint returns 401 and does nothing.

Example Vercel cron configuration (`vercel.json`):

```json
{
  "crons": [
    { "path": "/api/jobs/leave-accrual", "schedule": "0 2 1 * *" },
    { "path": "/api/jobs/carry-forward-expiry", "schedule": "0 3 * * *" },
    { "path": "/api/jobs/detect-absences", "schedule": "0 5 * * *" },
    { "path": "/api/jobs/finalise-attendance", "schedule": "30 5 * * *" }
  ]
}
```

(Vercel cron issues GET requests; front these with a small scheduled function
that POSTs with the secret, or use any scheduler that can send headers.)

## Idempotency — two layers

1. **Job-run ledger.** Each job computes a logical key for its period
   (`2026-07` for accrual, a date for the others). A completed run with the
   same key short-circuits with `{"skipped": true}`.
2. **Ledger keys.** Even if the ledger row were lost, `run_leave_accrual`
   posts with `accrual:<employee>:<type>:<rule>:<YYYY-MM>` against a UNIQUE
   constraint, so a duplicate is a no-op.

Running any job twice therefore cannot duplicate accruals, absences,
expiries, or notifications.

## Manual operation

**Leave administration** offers the same actions with a preview:

- **Preview (dry run)** reports what *would* be processed and skipped
  without writing anything.
- **Execute** posts and records a `job_runs` entry attributed to the
  operator.

Both require `leave.admin`.

## Monitoring

`job_runs` holds `job_key`, `logical_key`, `status`
(`running`/`succeeded`/`failed`/`skipped`), start and finish times, a JSON
`detail` with processed/skipped counts, and the error text on failure. The
Leave administration page lists recent leave job runs; Settings lists the
registry.

## Recovery

- **Failed run:** fix the cause and POST again — the same logical key is
  retried because only `succeeded` short-circuits.
- **Missed month:** run the accrual manually with that month's date; the
  function refuses months that have not yet completed.
- **Suspected drift:** run **Reconciliation** (see
  `docs/41_LEAVE_RECONCILIATION_GUIDE.md`).
