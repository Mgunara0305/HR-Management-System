# Deployment Runbook

## Environments

Use separate local, staging/UAT, and production resources. Never point local development at production by default.

## Pre-deployment

- Reviewed commit and release notes
- Ordered/tested migrations
- No production seed data
- Environment variables configured
- RLS tests pass
- Private storage confirmed
- Scheduled jobs configured once
- AI/integration limits configured
- Lint, typecheck, tests, and build pass
- Backup captured
- Rollback plan approved

## Database deployment

1. Back up target.
2. Review migration SQL.
3. Apply to staging.
4. Run schema, constraint, RLS, reconciliation, and smoke tests.
5. Apply to production in the approved window.
6. Verify schema version and critical queries.
7. Record operator and outcome.

## Vercel deployment

Use preview deployments for review, deploy staging from the agreed branch, complete UAT, then promote the approved commit. Verify auth, server actions, storage, notifications, jobs, AI, reports, and exports.

## Smoke tests

Login/logout, role navigation, employee search, leave request/approval/balance, attendance, payroll access, payslip access, signed document link, notification count, report export, AI evidence, and cross-company denial.

## Rollback

- Application: redeploy previous known-good commit.
- Database: use tested backward migration or restore decision. Never blindly reverse data changes.
- Jobs: pause incompatible schedules.
- Integrations: pause outbound effects if reconciliation is uncertain.

## Post-deployment

Monitor errors, slow queries, authentication, jobs, imports, permission denials, AI failures, leave/payroll controls, and backups. Update changelog and deployment record.
