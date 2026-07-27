# Employee Document Security Guide

How employee files are stored, who can see them, and how every access is
controlled and recorded. Applies from Phase 2 onwards.

## Storage model

- All files live in the private Supabase Storage bucket
  **`employee-documents`** (10 MB per file; PDF, JPEG/PNG/WebP, Word, Excel).
- The bucket has **no client access policies at all**: browsers can never
  read, list, upload, or guess their way to a file. Storage paths are not
  authorisation.
- Every byte moves through the server-only service
  `src/lib/storage/documents.ts`:
  1. The caller's own database session must first pass RLS on the
     `documents` / `document_versions` row (authorisation happens in the
     database, not in application if-statements).
  2. Only then does the service role perform the storage read/write.
  3. Reads are delivered as **signed URLs valid for 60 seconds**, generated
     per click and never persisted or rendered into server HTML.
- Paths are structured `company/employee/document/version-filename` for
  operability, but nothing depends on their secrecy.

## Sensitivity model

Every document belongs to a category (`document_categories`) with:

| Property | Effect |
|---|---|
| `sensitivity = standard` | Visible to the employee (when `employee_can_view`), their reporting-line managers (active reports only), and holders of `documents.read` in the company |
| `sensitivity = confidential` | Adds the `documents.read_confidential` requirement for staff; managers never see these |
| `sensitivity = medical` | Requires `employees.read_medical`; in the default role catalogue **only the System Super Administrator** holds it — grant deliberately |
| `employee_can_view` | Whether the employee may see their own documents in this category (off for disciplinary, performance, exit) |
| `employee_can_upload` | Whether employees may self-upload into this category (IDs, CVs, certificates, medical notes, leave documents) |

## Access recording

- `document_access_logs` (append-only) records **view, download, upload,
  archive, restore** with user, version, timestamp, and IP.
- Upload/archive actions additionally write to the immutable `audit_logs`.
- Log entries never contain file contents; audit values never contain
  identity numbers.

## Lifecycle rules

- Versions are immutable: replacing a file adds `version_no + 1`; older
  versions stay readable to authorised users.
- Documents are **archived, never deleted**, through the UI; archived
  documents stay available to `documents.manage` holders.
- Categories flagged `requires_expiry` force an expiry date; dashboards and
  the required-documents checklist surface *Expiring (≤30 days)* and
  *Expired* states.
- Required documents per company/employment type come from
  `required_document_rules` (group defaults, overridable per company).

## Operational cautions

- Never grant `storage.objects` policies on this bucket to `anon` or
  `authenticated` — that would bypass the entire model.
- Never widen signed-URL TTL without a decision record; 60 s is deliberate.
- Malware scanning is not yet wired (`MALWARE_SCAN_*` env placeholders);
  treat downloads from untrusted uploads accordingly and add scanning before
  production (tracked in the risk register).
- Medical documents: before production, decide which clinical/HR roles hold
  `employees.read_medical` and document the assignment.

## Verifying the controls

- pgTAP: `supabase/tests/06_employee_history_documents.sql` (self-upload
  categories, restricted categories, manager standard-only, medical hidden).
- Live: `scripts/verify-live3.mjs` plus the browser walkthrough in the
  Phase 2 live-verification report.
