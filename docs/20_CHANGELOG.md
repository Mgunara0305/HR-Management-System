# Changelog

All notable changes must be recorded.

## Unreleased

### Added

- **2026-07-27 — Phase 2 Core HR implemented and live-verified** (docs/30,
  docs/31): employee master + gated identity details, effective-dated
  contracts/assignments with reporting-cycle guard, append-only movement
  history, qualifications/skills/languages/memberships/experience/notes,
  private document management (versions, 60-s signed URLs, access logs,
  required-document rules, sensitivity tiers), creation wizard (drafts,
  duplicate review, atomic finalisation), directory, org chart, Core HR
  dashboard, employee/manager self-service, transactional idempotent
  data-change workflow with notifications, CSV/XLSX imports with
  all-valid-or-nothing commits. Migrations 0013–0020; permissions
  +approve_changes/+import/+read_notes_confidential; company-wide
  employees.read removed from reporting-line manager roles. Quality gate:
  lint 0, types 0, unit 25/25, build 36 routes, pgTAP 103/103, live
  harnesses 78/78 (+27 documents E2E). Fixed live: INSERT…RETURNING
  snapshot denials ×3 (ADR-011), seed archive gap, dialog lint patterns.

- Initial HRMS Claude Code execution kit.
- **2026-07-24 — Phase 1 Foundation implemented:**
  - Next.js 16 + strict TypeScript + Tailwind v4 + shadcn/ui application scaffold with lockfile.
  - Nine database migrations: app helpers, multi-company organisation structure (organisations → companies → branches/locations/divisions/departments/teams/cost centres/job families/grades/positions/headcount/reporting lines/calendars/holidays), identity & access (profiles, roles, permissions, role_permissions, user_roles, company/branch/department scopes, delegated approvals, login history, security events), immutable audit log, workflow foundation, notifications (+preferences, deliveries), scheduled-job ledger, effective-dated system settings, numbering sequences, public RPC surface, and the seeded permission catalogue (57 permissions) with 20 default system roles.
  - RLS enabled with deny-by-default policies on all 39 Phase 1 tables; access decisions centralised in `app.*` SECURITY DEFINER helpers.
  - Authentication: sign-in, sign-out, forgot/reset password, invite acceptance (`/welcome`), email-link verification route, session-refresh proxy, active-user enforcement, login history recording, deactivated-account blocking.
  - Responsive shell: permission-aware sidebar navigation, mobile sheet nav, company switcher (validated httpOnly cookie), notification bell with always-visible unread count, profile menu, light/dark theme.
  - Organisation management: companies (+group organisation bootstrap), branches & locations, departments/divisions/teams/cost centres, job grades & families, positions with effective-dated approved headcount, working calendars and public holidays — all with validation, permission checks, audit, and archive-not-delete.
  - Users & access administration: invitations (Supabase admin invite), role assignment with optional company binding, company scope grants, deactivation/reactivation with auth ban, all audited.
  - Audit log viewer with filters, pagination, and detail dialogs.
  - Notifications centre with mark-as-read/mark-all-read; per-category notification preferences.
  - Effective-dated system settings UI; scheduled-jobs registry view; own-profile management.
  - Fictional development seed (1 group, 3 companies, structure, 8 role-assigned users) and pgTAP RLS test suites.
  - Unit tests (validation, permission-filtered navigation, log redaction, error mapping) — 19 passing.

### Quality gate — 2026-07-24 (Phase 1)

- `npm run lint` — pass (0 problems)
- `npm run typecheck` — pass (0 errors)
- `npm test` — pass (4 files, 19 tests)
- `npm run build` — pass (20 routes; data routes dynamic, shell routes static)
- Runtime smoke test — unconfigured deployment redirects to `/setup-required` (307→200) as designed
- `npx supabase test db` (pgTAP RLS suites) — **Blocked (BLK-001: no Supabase credentials / no Docker)**; suites written in `supabase/tests/`

### Live verification — 2026-07-25 (Phase 1, hosted dev project)

- Linked the IHRMS Development Supabase project; applied all migrations via
  CLI; loaded fictional seed; generated DB types from the live schema
  (`database.types.ts` + alias shim, replacing hand-written types per ADR-006).
- pgTAP suites (hosted): **70/70** — RLS on all 39 tables, cross-company
  isolation, protected profile columns, sensitive-permission boundaries.
- HTTP live harnesses (`scripts/verify-live*.mjs`): **46/46** — per-role nav
  filtering, data scoping, direct-URL denial, deactivation enforcement,
  recovery and invite flows, role-assignment RLS.
- Browser UI walkthrough: login, live dashboards, company switching, branch
  CRUD + archive/restore with audit rows, notifications mark-read, settings
  creation, responsive layouts.
- Auth config via Management API: site URL, redirect allow-list, public
  signups disabled.
- Full report: `docs/27_PHASE1_LIVE_VERIFICATION_REPORT.md`. Quality gate
  re-run green (lint, typecheck, 21 unit tests, production build).

### Changed

- `uuidSchema` now uses `z.guid()` (ADR-010).
- Navigation config uses string icon names resolved client-side
  (`nav-icons.ts`) — RSC serialisation fix.
- Seed auth users include empty-string token columns for GoTrue
  compatibility; `crypt`/`gen_salt` schema-qualified.

### Fixed

- **D1:** Missing table privileges for API roles → migration
  `20260724000011_grants.sql` (explicit grants + default privileges).
- **D2:** Functions executable by `anon` via PUBLIC default → migration
  `20260724000012_function_privileges.sql` (deny-by-default EXECUTE).
- **D4:** Next 16 RSC error passing icon components from server layout to
  client nav (broke all authenticated pages on first live run).
- **D5:** zod v4 `z.uuid()` rejecting Postgres-valid seed ids (broke forms
  referencing seeded rows).
- Sign-in failures now logged with redacted structured context.

### Security

- anon role: no table access, no function execution (verified by pgTAP).
- Public signups disabled on the dev project; IHRMS is invite-only.
- Database URL normaliser avoids credential exposure while fixing encoding.

- All Phase 1 tables protected by RLS; audit/login/security-event tables are append-only (trigger-enforced).
- Service-role usage confined to `src/lib/database/admin.ts` (`server-only`); redacted structured logging masks identity/bank/salary/medical/case keys.

## Release template

## [Version] — YYYY-MM-DD

### Added
### Changed
### Fixed
### Security
### Database migrations
### Configuration changes
### Known limitations
