# Operations, Backup, Recovery, and Support

## Ownership

Assign owners for application, database, identity/permissions, payroll configuration, leave policy, AI, integrations, backups, security incidents, and user support.

## Monitoring

Monitor availability, application errors, authentication failures, database health, slow queries, storage failures, job failures/duplicates, imports, leave/payroll reconciliation, notification delivery, AI latency/errors/denials, and access anomalies.

## Backup strategy

Define database frequency, point-in-time recovery, document storage backup, configuration/secret recovery, repository/deployment history, retention, Recovery Time Objective, and Recovery Point Objective.

## Restore test

1. Restore into an isolated environment.
2. Verify schema and row counts.
3. Validate employee data, leave ledger, payroll snapshots, documents, RLS, and audit.
4. Record recovery time and restored data point.
5. Correct failures.

## Support process

Ticket, confidentiality-aware triage, reproduce safely, resolve/escalate, communicate, verify, close with root cause, and add knowledge-base material where useful.

## Severity

- Critical: security disclosure, payroll corruption, widespread outage, unrecoverable data risk
- High: core workflow blocked, incorrect leave posting, failed payroll output
- Medium: limited defect with workaround
- Low: cosmetic/minor usability

## Production corrections

Never edit ledgers directly. Use approved correction transactions with reason, authorisation, source reference, audit, and reconciliation.
