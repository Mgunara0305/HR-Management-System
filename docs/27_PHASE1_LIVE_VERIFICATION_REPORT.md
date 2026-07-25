# Phase 1 Live Verification Report

- **Date:** 2026-07-25
- **Environment:** Local dev server (`npm run dev`, Next.js 16.2.11) against the
  hosted **IHRMS Development** Supabase project (linked via CLI).
- **Verifier:** Claude Code (autonomous), evidence reproducible via the
  scripts referenced below.
- **Result: PASS** — every Phase 1 acceptance criterion that can be tested in
  this environment passes. Residual items are listed at the end with reasons.

## 1. Environment and schema

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | `.env.example` complete; `.env.local` present with all 5 required Supabase values (values never displayed) | PASS | Variable-name inspection only |
| 2 | `.env.local` ignored by git (`.gitignore` `.env*`), never tracked | PASS | `git check-ignore`, `git ls-files` |
| 3 | CLI authenticated and repository linked to the dev project | PASS | `supabase link` (ref masked) |
| 4 | `db push --dry-run` reviewed — exactly migrations 0001–0010 listed, in order | PASS | Dry-run output |
| 5 | All migrations applied from `supabase/migrations` only (no Table Editor edits) | PASS | `supabase migration list`: local = remote for all 12 |
| 6 | Migration count note | — | 10 original + **2 added during verification** (see Defects D1, D2) |
| 7 | `seed.sql` fictional-only (`.example` addresses, invented names, no realistic identifiers) | PASS | Pattern scan |
| 8 | Seed applied; row counts verified (8 users→8 profiles via trigger, 1 org, 3 companies, 4 branches, 5 departments, 3 positions, 20 roles, 57 permissions, 8 user_roles, 9 scopes, 5 settings, 8 notifications, 4 holidays) | PASS | `scripts/run-sql.mjs` + count query |
| 9 | Types generated from live schema; hand-written types replaced by shim over `database.types.ts` (ADR-006) | PASS | `npm run db:types` output committed |

## 2. Quality gate (after type replacement and fixes)

| Check | Result |
|---|---|
| `npm run lint` | PASS (0 problems) |
| `npm run typecheck` | PASS (0 errors) |
| `npm test` | PASS (4 files, **21** unit tests) |
| `npm run build` | PASS (20 routes) |

## 3. RLS and permission suites (hosted database)

Runner: `node scripts/run-pgtap.mjs` (pgTAP on the hosted project — substitute
for `supabase test db`, which needs Docker).

| Suite | Assertions | Result |
|---|---|---|
| 01 RLS enabled on all 39 tables + audit append-only | 40 | PASS |
| 02 Cross-company isolation + permission scoping | 10 | PASS |
| 03 Protected profile columns | 3 | PASS |
| 04 Sensitive permission boundaries (steps 16–20) | 17 | PASS |
| **Total** | **70** | **70/70 PASS** |

Suite 04 explicitly confirms: employee sees no other profiles or login
history; employee/line-manager/IT-admin hold **no** payroll, disciplinary,
grievance, medical, bank, compensation, or confidential-document permissions;
IT admin can administer users; `anon` can neither execute RPC functions nor
read tables.

## 4. Auth configuration (step 21)

Via Management API (verified by re-read): `site_url = http://localhost:3000`,
`uri_allow_list = http://localhost:3000/**`, and **public signups disabled**
(IHRMS is invite-only; admin invites still work).

## 5. Live application flows

**5a. Verified in the browser UI** (dev server, real Supabase):

| Flow | Result |
|---|---|
| Login (seed super admin) → dashboard with live DB counts (3/2/3/8/1) | PASS |
| Company switcher → Baobab; dashboard counts change to Baobab's data (1/1) | PASS |
| Permission-filtered navigation (12 items for super admin) | PASS |
| Branch create → toast + row appears (validation → permission → insert → audit) | PASS |
| Branch archive with confirmation dialog → "Archived" badge (no delete) | PASS |
| Branch restore | PASS |
| Notifications: unread badge 1 → mark-as-read → badge shows **0** (count always visible) | PASS |
| Settings: effective-dated value created, company-scoped (Baobab · leave · carry_forward_max_days) | PASS |
| Users page: all 8 users with role/scope badges; **no deactivate button on own row** | PASS |
| Mobile responsive layout (hamburger nav, scrollable tables) | PASS |

**5b. Verified over HTTP with real GoTrue sessions** —
`scripts/verify-live.mjs` (**24/24**) and `scripts/verify-live2.mjs`
(**22/22**), covering steps 14–20 and 22:

- Unauthenticated requests to protected routes → 307 to `/login`.
- Super admin: full nav, all three companies visible, audit page lists the
  recorded actions.
- Company HR (Acacia): sees ACACIA only — BAOBAB/MOPANI absent from the
  rendered page; can *view* users (`users.read`) but has **no** Invite or
  Deactivate controls (`users.manage` boundary).
- Employee: minimal nav; direct URLs to `/admin/users`, `/settings`,
  `/admin/audit` render no data (no user emails, no config, no audit rows).
- IT admin: user administration reachable; no confidential HR permissions
  (suite 04).
- Deactivation: flipping `is_active` off invalidates an **existing session**
  (app rejects at next request, 307 → login); reactivation restores access.
- Recovery: `/auth/confirm` verifies the token, sets the session cookie, and
  redirects to `/reset-password`; password change works; old password stops
  working; seed password restored.
- Invite: link creates the user; `/auth/confirm` redirects to `/welcome`;
  profile row auto-created by trigger; invited user sets a password, signs
  in, and gets the minimal shell with no admin/organisation nav.
- Role assignment: admin (users.manage) can assign and remove a role via
  RLS-governed writes; employee cannot self-assign roles or grant scopes.

**5c. Database evidence** (service-role read after the UI session):

- `audit_logs`: `branch.created`, `branch.archived`, `branch.restored`,
  `setting.created` — one row each, matching the UI actions exactly.
- `login_history`: `login_success` recorded for each app sign-in.
- `notifications`: 8 total, exactly 1 marked read.

## 6. Defects found by live verification (all fixed and re-tested)

| ID | Defect | Fix |
|---|---|---|
| D1 | **No table privileges for API roles** — this project grants nothing to `authenticated` by default, so every query failed despite correct RLS ("permission denied for table") | Migration `…0011_grants.sql`: explicit grants (authenticated: select/insert/update/delete; service_role: all; anon: none; TRUNCATE never granted) + default privileges for future tables |
| D2 | **Functions executable by `anon`** — PostgreSQL grants EXECUTE to PUBLIC by default; anon could call e.g. `get_effective_setting` | Migration `…0012_function_privileges.sql`: revoke from PUBLIC/anon on all `public`/`app` functions, re-grant intended surface, default-privileges closed |
| D3 | Manually-seeded auth users failed GoTrue string scans (NULL token columns) | Seed sets `confirmation_token`/`recovery_token`/`email_change`/`email_change_token_new` to `''` |
| D4 | Server layout passed Lucide icon components to client components (Next 16 RSC serialisation error, broke every authenticated page) | Nav config uses string icon names; client-side `NAV_ICONS` map resolves them |
| D5 | `z.uuid()` (zod v4) enforces RFC-4122 version bits and rejected the seed's synthetic ids, breaking every form referencing seeded rows | `uuidSchema` switched to `z.guid()` (matches PostgreSQL's `uuid` acceptance); regression unit test added |
| D6 | DB URL usability: unencoded password characters and bracket-wrapped password from the dashboard template | `scripts/normalize-db-url.mjs` percent-encodes in place (no values displayed) |

## 7. Residual items (not fully testable in this environment)

| Item | Status | Reason / plan |
|---|---|---|
| `supabase test db` via Docker | Substituted | Docker unavailable; identical pgTAP suites executed against the hosted dev DB (70/70). Run under Docker in CI later. |
| Email delivery (reset/invite emails to real inboxes) | **BLK-002 open** | Supabase built-in SMTP only delivers to project-team addresses; flows fully verified via admin-generated links. Configure production SMTP before UAT. |
| Users-admin dialog click-through, logout button, profile form submit in the visual browser | Verified at API/RLS/database level + same code pattern UI-proven on branch/settings forms | Browser-pane compositing froze React hydration for hidden tabs (tooling constraint, not an app defect). Recommend 5-minute human smoke of these three dialogs during UAT. |
| Payroll/disciplinary/grievance/medical **data** isolation | Permission boundaries verified (suite 04) | The tables arrive in Phases 4/6; boundary tests will extend to row-level then. |
| Branch/department **scope** enforcement on data | Tables and RLS ready; enforced from Phase 2 | Phase 1 has no employee rows; company scope fully enforced and tested now. |

## 8. Readiness recommendation

**Phase 1 is verified and ready. Proceed to Phase 2 (Core HR).**

Rationale: all foundation acceptance criteria pass against a live database —
schema (12 migrations), deny-by-default RLS with explicit privileges, working
auth lifecycle (login, logout-by-session-invalidation, recovery, invite,
deactivation), multi-company isolation proven at SQL and HTTP levels, audit
trail demonstrably immutable and populated, notifications and effective-dated
settings live, quality gate green. The residual items above are environment
constraints or later-phase scope, none block Phase 2 foundation work.
