# Claude Code Repository Instructions — Intelligent HRMS

You are working on a production Human Resources Management System. Employee identity, salary, bank, medical, grievance, disciplinary, payroll, document, and performance data are confidential.

## Read before changing code

1. `START_HERE.md`
2. `MASTER_HRMS_CLAUDE_PROMPT.md`
3. `docs/01_PRODUCT_REQUIREMENTS_DOCUMENT.md`
4. `docs/02_FUNCTIONAL_REQUIREMENTS.md`
5. `docs/03_SYSTEM_ARCHITECTURE.md`
6. `docs/04_DATABASE_BLUEPRINT.md`
7. `docs/05_SECURITY_RLS_AND_PRIVACY.md`
8. The current phase prompt in `prompts/`
9. `checklists/PROJECT_STATUS.md`
10. Existing migrations, source code, tests, and deployment configuration

## Working method

1. Inspect before editing. Never assume the repository is empty.
2. Preserve useful working code and data.
3. Maintain one connected architecture; do not build disconnected demos.
4. Use database migrations for schema changes.
5. Add RLS, server authorisation, audit, validation, and tests as each feature is built.
6. Run linting, type checking, database checks, tests, and production builds regularly.
7. Update status, traceability, decisions, risk register, and changelog after every implementation batch.
8. Never call a feature complete because a page exists. Completion requires persistence, validation, permissions, audit, error handling, and tests.
9. Do not silently weaken requirements. Record blockers and the exact missing dependency.
10. Use configuration for organisation-specific and changeable legal/statutory rules.

## Engineering standards

- Strict TypeScript. Avoid `any` unless documented and justified.
- Validate inputs in the UI for usability and again on the server for security.
- Enforce authorisation in server logic and PostgreSQL RLS, not only by hiding UI.
- Keep privileged Supabase and Anthropic operations in server-only modules.
- Never expose the Supabase service-role key or Anthropic API key to the browser.
- Use transactions or atomic database functions for leave postings, payroll posting, final settlement, loan posting, and asset clearance.
- Scheduled jobs must be idempotent and recorded in a job-run ledger.
- Use immutable ledgers for leave and posted payroll values.
- Use effective-dated configuration for tax, statutory, leave, salary, benefit, exchange-rate, and policy rules.
- Normal users must archive employment history rather than permanently delete it.
- Use private storage and short-lived signed URLs for confidential files.
- Do not log raw national IDs, bank accounts, salaries, medical details, grievance text, disciplinary text, or document contents.
- Every sensitive export must be authorised, explicit, and audited.

## Default leave rules

- Leave year: January 1 to December 31.
- Default annual leave: 2.5 days for each eligible completed month, producing 30 days over 12 eligible months.
- Policies remain configurable by company, category, grade, employment type, and leave group.
- Pending requests reserve balance.
- Approval posts one deduction.
- Rejection releases the reservation.
- Approved cancellation posts one reversal.
- Weekends, holidays, shutdowns, shifts, proration, carry-forward, expiry, and encashment are configurable.
- Do not hardcode public holidays or legal/statutory values.

## No-placeholder rule

Do not leave:

- Buttons with no action
- Forms that do not save
- Navigation to empty pages
- Reports with fake totals
- AI answers without evidence
- Unimplemented permission checks
- Accepted requirements hidden behind `TODO`
- “Coming soon” production modules

A blocked feature must be recorded as `Blocked` in `checklists/PROJECT_STATUS.md` with its missing input and a safe temporary behaviour.

## Quality gate

Determine the package manager from the lockfile and run the repository equivalents of:

```text
lint
typecheck
unit tests
database tests
RLS and permission tests
integration tests
end-to-end tests
production build
```

## Required phase report

After every phase provide:

- Implemented requirement IDs
- Migrations added
- RLS and permission changes
- Audit events added
- Tests added and results
- Manual verification performed
- Defects or blockers
- Security implications
- Updated status, traceability, decisions, risks, and changelog
