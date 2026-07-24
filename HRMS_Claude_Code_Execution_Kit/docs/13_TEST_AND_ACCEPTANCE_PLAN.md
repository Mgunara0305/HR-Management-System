# Test and Acceptance Plan

## Test layers

- Static analysis and type checking
- Unit tests
- Database constraints and functions
- RLS and permission tests
- Integration tests
- End-to-end tests
- Accessibility tests
- Performance tests
- Security tests
- Migration reconciliation
- User Acceptance Testing
- Backup/restore exercise

## Passed-feature rule

A feature passes only when happy path, validation, errors, permissions, RLS, audit, persistence, concurrency/duplicate risks, responsive UI, automated tests, manual verification, documentation, and traceability are complete.

## Critical end-to-end scenarios

1. Create organisation, position, manager, and employee.
2. Convert candidate to employee and finish onboarding.
3. Accrue leave; submit, reserve, approve, deduct, cancel, and reverse.
4. Detect absence; obtain explanation; authorise; determine payroll effect.
5. Assign roster; capture attendance; correct it; approve overtime.
6. Prepare payroll; calculate; resolve exception; approve; lock; publish payslip; generate bank and journal files.
7. Complete goals, self-review, manager review, evidence, calibration, and final score.
8. Assign and return an asset.
9. Create and restrict employee-relations cases.
10. Offboard, clear assets/access/finance, calculate final leave/pay, and archive.
11. Ask AI an absence question and verify scope/method/evidence.
12. Ask AI a performance question with ties or missing data.

## Permission tests

Test every role against create/read/update/archive/export/approve actions in every sensitive domain. Include direct-ID changes, cross-company attempts, direct URLs, REST calls, storage paths, and AI.

## Performance areas

Employee lists, monthly attendance, expected payroll headcount, dashboard aggregates, global search, bounded AI tools, large imports, and exports.

## UAT sign-off

HR owner, payroll owner, finance reviewer, manager representative, employee representative, IT/security, and executive sponsor.

## Release blockers

Cross-company disclosure, incorrect leave posting, unreconciled payroll, unauthorised financial/medical/case/document access, AI scope bypass, data loss, failed build, failed restore, or critical accessibility barrier.
