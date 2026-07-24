# Requirements Traceability Matrix

Claude Code must expand this table so every requirement ID in `docs/02_FUNCTIONAL_REQUIREMENTS.md` has implementation and test evidence.

Allowed statuses: `Not started`, `In progress`, `Implemented`, `Tested`, `Completed`, `Blocked`.

| Requirement | Design reference | Implementation files | Migration / function | Test evidence | Status | Notes |
|---|---|---|---|---|---|---|
| ORG-001 | Functional requirements |  |  |  | Not started |  |
| IAM-001 | Security specification |  |  |  | Not started |  |
| EMP-001 | Employee requirements |  |  |  | Not started |  |
| LEV-001 | Leave rules |  |  |  | Not started |  |
| ATT-003 | Leave/attendance rules |  |  |  | Not started |  |
| PAY-003 | Payroll specification |  |  |  | Not started |  |
| AI-003 | AI specification |  |  |  | Not started |  |
| NFR-002 | Security specification |  |  |  | Not started |  |

## Updating rules

- Add one row per requirement.
- Link exact code files, migrations, database functions, RLS tests, and E2E tests.
- `Implemented` means code exists and works in a development environment.
- `Tested` means required automated/manual tests pass.
- `Completed` means documentation, deployment implications, and acceptance evidence are also finished.
- `Blocked` must include the exact missing dependency and owner.
