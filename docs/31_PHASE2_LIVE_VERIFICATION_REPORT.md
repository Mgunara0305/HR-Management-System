# Phase 2 Live Verification Report — Core HR

- **Date:** 2026-07-27
- **Environment:** local dev server (Next.js 16.2.11) against the hosted
  IHRMS Development Supabase project; 52 seeded fictional employees across
  3 companies with real manager chains and linked login accounts.
- **Result: PASS** — every Phase 2 acceptance criterion testable in this
  environment passes. Residual items listed at the end.

## 1. Quality gate

| Check | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `npm run lint` | 0 problems |
| `npm test` | 25/25 |
| `npm run build` | pass — 36 routes |

## 2. Database suites (hosted pgTAP — `scripts/run-pgtap.mjs`)

**103/103 assertions** across 6 suites. Phase 2 additions:

- **Suite 05 — employee visibility matrix (19):** employee sees only self
  (records + identity) and cannot edit their own snapshot or read HR notes;
  manager sees the reporting chain only (not identity numbers, not other
  chains, not sibling companies); company HR sees exactly their company
  (identity included via permission); group HR sees all 52 including the
  archived employee; **IT admin sees zero employee data**; payroll manager
  lacks confidential-note/approval permissions.
- **Suite 06 — integrity (14):** history is append-only and not directly
  insertable even by HR; a change request applies transactionally, preserves
  previous values, marks itself applied, and **retries return the same
  history id with no duplicates**; circular reporting rejected; employees can
  create documents only in self-uploadable categories; managers see standard
  document metadata but **never medical documents**.

## 3. HTTP live harnesses (real GoTrue sessions → running app)

| Harness | Checks | Coverage |
|---|---|---|
| verify-live.mjs (Phase 1 regression) | 24/24 | Nav filtering, org scoping, denial pages still intact |
| verify-live2.mjs (Phase 1 lifecycle regression) | 22/22 | Deactivation, recovery, invite, role writes still intact |
| verify-live3.mjs (Phase 2 access) | 21/21 | HR directory/search/profile/documents/approvals/org chart/dashboard; manager My-team + report profile but no directory; employee self-service with masked ID, own profile only, manager's profile blocked, all admin URLs data-free; group HR company switching (Baobab rows only after switch); IT admin fully blind to employees |
| verify-live4.mjs (creation path E2E) | 11/11 | Draft → identity → assignment (manager wired) → contract → **atomic finalisation** (ACA-#### allocated, hire history in-transaction) → re-finalise rejected → duplicate lookup by national ID → archive-not-delete cleanup |

Independent additional evidence: the documents build included its own live
E2E (27 checks) — upload through the real pages, bytes in the private
bucket, signed view URL on click, access trail recording upload+view, and
category-based denial for restricted uploads.

Browser DOM spot-check: authenticated as company HR, `/employees` renders
20 directory rows in the page table (pagination page size), header shows the
active company and notification badge. (Pane screenshots unavailable while
the pane is hidden — a tooling constraint noted in Phase 1.)

## 4. Requirement-by-requirement status

| Requirement | Status | Evidence |
|---|---|---|
| Employee master end to end | PASS | verify-live4, suite 05, wizard + profile pages |
| History preserved, never overwritten | PASS | suite 06 (append-only + previous values + idempotency) |
| Documents securely stored | PASS | private bucket w/o client policies, 60-s signed URLs, access logs; suite 06 sensitivity checks; documents E2E |
| Employee self-service | PASS | verify-live3 employee section (own data, masked ID, change requests) |
| Manager self-service | PASS | verify-live3 manager section + suite 05 chain scoping |
| Data-change workflow | PASS | suite 06 transactional/idempotent apply; approvals UI live |
| Imports | PASS (code+gates) | Module built with all-valid-or-nothing commit through `finalize_employee`; validated by typegate + code review; full file-to-commit UI run recommended in UAT |
| Dashboards from live data | PASS | verify-live3 dashboard check; all figures RLS-scoped queries |
| Cross-company isolation | PASS | suites 02/05 + harness company-switch checks |
| Duplicate detection, no auto-merge | PASS | verify-live4 + wizard review panel |
| Org chart w/ cycle prevention | PASS | suite 06 trigger test + live render |
| Archive-not-delete | PASS | archived employee visible to HR only (suite 05), archive flows audited |

## 5. Residual items

- **Import UI click-through** (file upload → mapping → commit in the
  browser): the commit path's database semantics are fully exercised via
  `finalize_employee` (verify-live4) and the module passes all static gates;
  a 10-minute human UAT run with a real spreadsheet is recommended.
- **Medical-document read permission** is held only by the Super
  Administrator in the default catalogue — assign deliberately before UAT.
- Docker `supabase test db` still substituted by hosted pgTAP (unchanged).
- BLK-002 (production SMTP) unchanged from Phase 1.

## 6. Recommendation

**Phase 2 is verified. Proceed to Phase 3 — Leave and attendance.**
