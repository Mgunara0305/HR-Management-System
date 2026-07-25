# Intelligent Human Resources Management System (IHRMS)

Production HRMS for a multi-company group operating in Zimbabwe. Built with
Next.js (App Router, strict TypeScript), Tailwind CSS + shadcn/ui, and
Supabase (PostgreSQL, Auth, Storage) with Row Level Security on every
sensitive table.

> Employee identity, salary, bank, medical, grievance, disciplinary, payroll,
> document, and performance data are confidential. Read `CLAUDE.md` and
> `docs/05_SECURITY_RLS_AND_PRIVACY.md` before changing code.

## Current state

Phase 1 (Foundation) is implemented: authentication, profiles, roles and
granular permissions, multi-company organisation structure, RLS, immutable
audit, notifications, effective-dated settings, workflow/job foundations, and
the responsive application shell. See `checklists/PROJECT_STATUS.md` for the
authoritative status and blockers, and `prompts/` for the remaining phases.

## Prerequisites

- Node.js 20+ and npm
- A Supabase project (hosted) or Docker Desktop for the local Supabase stack
- Supabase CLI (bundled as a dev dependency; use `npx supabase …`)

## Local development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment variables:

   ```bash
   cp .env.example .env.local
   ```

   Set at minimum `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   and (server-side features such as user invitations) `SUPABASE_SERVICE_ROLE_KEY`.
   Never commit `.env.local`. Never expose the service-role key to the browser.

3. Apply the database schema.

   **Hosted Supabase project:**

   ```bash
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```

   Then run `supabase/seed.sql` against the project **only for development
   environments** (it creates fictional companies and users with the dev
   password `Password!2345`).

   **Local stack (requires Docker):**

   ```bash
   npx supabase start
   npx supabase db reset   # applies migrations + seed.sql
   ```

4. Start the app:

   ```bash
   npm run dev
   ```

   Sign in with a seed user, e.g. `admin@zimgroup.example` / `Password!2345`.

## Quality gate

```bash
npm run lint
npm run typecheck
npm test
npm run build
npx supabase test db   # RLS/pgTAP tests; requires the local Docker stack
```

Without Docker, the same pgTAP suites run against the linked hosted project,
and two HTTP harnesses verify per-role access against a running dev server
(see `docs/27_PHASE1_LIVE_VERIFICATION_REPORT.md`):

```bash
node scripts/run-pgtap.mjs
node scripts/verify-live.mjs
node scripts/verify-live2.mjs
```

## Repository map

| Path | Purpose |
|---|---|
| `src/app` | Routes: `(auth)` sign-in flows, `(app)` authenticated shell |
| `src/domains` | Server actions per domain (organisation, access, settings, profile) |
| `src/lib` | Supabase clients, permissions, audit, validation, errors, logging |
| `src/components` | UI (shadcn) and shell components |
| `supabase/migrations` | Database schema, RLS policies, permission catalogue |
| `supabase/seed.sql` | Fictional development seed data |
| `supabase/tests` | pgTAP RLS and isolation tests |
| `docs/`, `prompts/`, `checklists/` | Specifications, phase prompts, status |
| `templates/imports` | CSV import templates |

## Security notes

- All data access is constrained by PostgreSQL RLS; the service-role client
  exists only in `src/lib/database/admin.ts` (server-only module).
- Audit entries are append-only (`audit_logs`); login and security events are
  recorded in dedicated append-only tables.
- Statutory values, public holidays, and policy rules are configuration
  (effective-dated `system_settings`, `public_holidays`), never hardcoded.
