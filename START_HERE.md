# START HERE — Intelligent HRMS Claude Code Execution Kit

This package contains the working documents required to design, develop, test, secure, migrate, and deploy a complete intelligent Human Resources Management System using Claude Code.

## Intended stack

- Frontend: Next.js with TypeScript
- Styling: Tailwind CSS and shadcn/ui
- Database, authentication, storage, and backend services: Supabase
- Hosting: Vercel
- AI assistant: Anthropic Claude API through a server-side, permission-controlled tool layer
- Country context: Zimbabwe
- Default timezone: `Africa/Harare`
- Default leave year: January to December
- Default annual-leave accrual: 2.5 days per eligible completed month

Use current stable, mutually compatible package versions and commit the lockfile. Do not copy package version numbers from old tutorials without checking compatibility.

## How to use this kit

1. Copy the entire `HRMS_Claude_Code_Execution_Kit` folder into the root of the HRMS repository.
2. Keep `CLAUDE.md` in the repository root so Claude Code reads the permanent development rules.
3. Add organisation branding, company structure, policies, employee spreadsheets, payroll templates, and any existing code or Supabase details.
4. Open the repository in Claude Code.
5. Give Claude Code this instruction:

```text
Read CLAUDE.md, START_HERE.md, MASTER_HRMS_CLAUDE_PROMPT.md, and all referenced documents. Inspect the existing repository and Supabase project before changing anything. Update checklists/PROJECT_STATUS.md and docs/17_REQUIREMENTS_TRACEABILITY.md, then execute the phase prompts in numerical order. Do not mark a requirement complete until it works end to end and its tests pass. Do not use fake production data or leave placeholder buttons.
```

6. Begin with `prompts/PHASE_01_FOUNDATION.md`.
7. At the end of every phase, update:
   - `checklists/PROJECT_STATUS.md`
   - `docs/17_REQUIREMENTS_TRACEABILITY.md`
   - `docs/19_DECISIONS_LOG.md`
   - `docs/20_CHANGELOG.md`
   - `docs/18_RISK_REGISTER.md`
8. Before production, complete `docs/21_ZIMBABWE_CONFIGURATION_CHECKLIST.md`.

## Package contents

| File or folder | Purpose |
|---|---|
| `MASTER_HRMS_CLAUDE_PROMPT.md` | Main execution prompt |
| `CLAUDE.md` | Permanent repository rules for Claude Code |
| `ALL_IN_ONE_HRMS_EXECUTION_GUIDE.md` | Combined copy of the core documents |
| `docs/` | Product, architecture, security, payroll, leave, AI, testing, migration, and operations specifications |
| `database/` | Entity inventory, RLS matrix, and indexing plan |
| `api/` | Server and domain API conventions |
| `prompts/` | Phase-by-phase development prompts |
| `checklists/` | Project tracking and definition of done |
| `templates/imports/` | CSV templates for initial data migration |
| `.env.example` | Environment variables without secrets |

## Production blockers

The system is not production-ready until:

- Every sensitive table has tested Row Level Security.
- Multi-company isolation tests pass.
- Leave balances reconcile to the leave ledger.
- Payroll is reconciled against approved independent calculations.
- AI answers use authorised records and show evidence.
- Confidential documents use private storage and permission-checked signed links.
- No service-role key or Anthropic key reaches the browser.
- Backups and restoration have been tested.
- Current Zimbabwean HR, payroll, tax, statutory, privacy, and public-holiday configuration has been professionally reviewed.
- User acceptance testing has been signed off.
