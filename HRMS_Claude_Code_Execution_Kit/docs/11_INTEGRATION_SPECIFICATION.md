# Integration Specification

## Principles

- Integrations use adapters behind stable domain interfaces.
- Provider secrets remain server-side.
- Inbound events are authenticated, validated, idempotent, and audited.
- Outbound requests have timeout, retry, error handling, and reconciliation.
- The HRMS remains authoritative for approved HR records unless a data-ownership matrix states otherwise.

## Candidate integrations

- Biometric attendance and access control
- Microsoft 365 and Google Workspace
- Accounting/ERP
- Bank payment channels
- Email, SMS, and WhatsApp Business
- Identity providers
- Job boards
- Learning platforms
- Statutory reporting systems

## Required integration contract

For each integration document:

- Purpose and owner
- Provider and authentication
- Direction and trigger/schedule
- Input/output schema
- Field mapping
- Idempotency key
- Retry and timeout
- Reconciliation
- Error and dead-letter handling
- Audit and data classification
- Retention
- Disable/recovery process

## Attendance devices

Store raw device events in staging. Validate device/employee mapping, timezone, duplicates, and shift context before creating attendance records. Preserve raw references for audit.

## Accounting

Export only approved locked payroll journals with configured accounts, companies, cost centres, currencies, and dimensions. Reconcile accepted, rejected, and reposted journals.

## Communications

In-app notification is the primary record. External channels are optional delivery. Do not place highly sensitive case, salary, medical, bank, or identity details in message bodies.

## Banking

Begin with generated approved bank files. Direct bank execution requires a separate security, approval, credential, fraud, and reconciliation design.
