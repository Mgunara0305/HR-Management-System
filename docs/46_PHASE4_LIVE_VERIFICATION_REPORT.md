# Phase 4 — Payroll: Live Verification Report

**Date:** 28 July 2026
**Environment:** hosted Supabase development project, production Next.js build
served locally
**Result:** 236/236 pgTAP assertions, 41/41 unit tests, 141/141 live HTTP
checks. No failures.

---

## 1. What was verified and how

Three independent layers, each capable of catching what the others miss:

| Layer | Mechanism | Covers |
|---|---|---|
| pgTAP (12 suites) | SQL assertions run in a transaction against the hosted database, rolled back | Calculation arithmetic, lifecycle, immutability, RLS for every role |
| Unit tests (vitest) | A second implementation of the tax arithmetic in TypeScript | That the SQL engine's figures are not merely self-consistent |
| HTTP harnesses (6 scripts) | Real GoTrue sessions, real cookies, real server-rendered pages | That permissions hold through the actual request path, not just in SQL |

The unit tests matter because a pgTAP suite that asserts "the engine produced
X" only proves the engine is deterministic. `tests/unit/payroll-math.test.ts`
independently computes the progressive band walk, the capped percentage and
the proration factor, and asserts the same 1170.55 / 31.50 / 3562.83 that the
SQL produced — plus properties the SQL tests cannot easily express
(monotonicity of tax across 80 income levels, tax never exceeding income).

## 2. Live calculation

The June 2026 run was calculated for real and committed, so the development
database now holds genuine results rather than only rolled-back test state:

| Figure | Value |
|---|---|
| Employees | 32 |
| Gross | 35,386.00 |
| Deductions | 6,943.48 |
| Net | 28,442.52 |
| Employer contributions | 969.32 |
| Exceptions raised | 0 |

Reconciliation, run live:

| Check | Expected | Actual | Result |
|---|---|---|---|
| Gross equals sum of earnings | 35,386.00 | 35,386.00 | ok |
| Deductions equal sum of deduction lines | 6,943.48 | 6,943.48 | ok |
| Employer contributions tie | 969.32 | 969.32 | ok |
| Gross minus deductions equals net | 28,442.52 | 28,442.52 | ok |
| Headcount matches snapshots | 32 | 32 | ok |

The reference employee ACA-0001 came out at gross 4,800.00, taxable 4,768.50,
deductions 1,237.17, net 3,562.83 — matching the independent hand calculation
recorded in the header of `supabase/tests/10_payroll_calculation.sql` exactly.

## 3. HTTP verification

| Harness | Phase | Checks |
|---|---|---|
| `verify-live.mjs` | 1 — auth, organisation, access | 24 |
| `verify-live2.mjs` | 1 — roles and permissions | 22 |
| `verify-live3.mjs` | 2 — employees, visibility | 21 |
| `verify-live4.mjs` | 2 — lifecycle, documents | 11 |
| `verify-live5.mjs` | 3 — leave, attendance, reports | 27 |
| `verify-live6.mjs` | 4 — payroll | 36 |
| **Total** | | **141, all passing** |

Phases 1–3 were re-run after the Phase 4 changes; nothing regressed.

### Confidentiality checks that matter most

Verified through the real request path, per role:

- A **line manager** sees no payroll runs and cannot open a direct report's
  salary tab — the reporting hierarchy that governs leave and attendance does
  not extend to pay.
- An **employee** sees their own payslips and pay details, and nothing else:
  no runs, no configuration, no other person's compensation.
- **Company HR** can read compensation and open the employee payroll tab but
  is offered no payroll processing controls.
- The **IT administrator** sees no salary, bank, payroll or payslip data at
  all.
- The **auditor** is offered no processing, approval or reopen controls.
- **Anonymous** requests to `/payroll` and `/my/payslips` are redirected.
- No full bank account number appears anywhere in the rendered payroll
  workspace (verified after stripping UUIDs and dates, so the check cannot
  pass vacuously); only the masked form is rendered.

## 4. Defects found during verification

1. **`reduces_taxable` was ignored for statutory contributions.** Social
   security was computed after taxable pay had been fixed, so income tax was
   charged on an unreduced base. Found by inspecting the first live run rather
   than by a failing test — the tests were asserting the engine's own output.
   Fixed by ordering the statutory loop and subtracting each qualifying
   contribution from taxable pay. Tax on the reference employee moved from
   1,180.00 to 1,170.55.
2. **The accounting journal did not balance.** Employer contributions were
   debited as expense with no matching liability credit. Fixed by adding an
   `EMPLOYER-CONTRIB-PAYABLE` credit leg.
3. **A tax-band edit guard could be bypassed.** The application check read
   `payroll_deductions`, which RLS gates on `payroll.read`; a user holding
   `payroll.configure` without it would see zero rows and the guard would pass
   silently, allowing the rates behind a locked payslip to be rewritten. Moved
   into database triggers (migration 33) so it holds regardless of permission
   combination or entry point. Three pgTAP assertions now cover it, including
   one confirming that documentation fields remain editable.
4. **Year-to-date tax was never accumulated.** `ytd_tax` was declared with a
   default of 0 and no statement ever wrote to it, so every payslip would have
   reported zero tax paid to date while YTD gross and YTD net were correct.
   Found by reading the rendered workspace in a browser, not by a test — the
   pgTAP suites asserted the fields the engine wrote and never the one it did
   not. Fixed in migration 34, which identifies income tax by rule *kind*
   rather than a hardcoded code, so a jurisdiction using a different code
   still reports correctly. Two assertions added to suite 10.
5. Test-harness errors: two plan-count mismatches, an incorrect assumption
   about which role holds `payroll.reopen`, an RLS INSERT that raises rather
   than silently filtering, and a wrong seed email in the Phase 4 harness.

Defects 3 and 4 are worth dwelling on: both were invisible to a test suite
that only checked what the code already did. The lesson applied here was to
verify against an independent expectation — a hand calculation, a second
implementation, or a human reading the actual screen — rather than against the
engine's own output.

## 5. Environment note

The dev server started through the preview tool has no outbound network access
in this sandbox, so every Supabase call from it fails with
`AuthRetryableFetchError` and each request stalls ~26s in `proxy.ts` before
redirecting to `/login`. This is a sandbox limitation, not an application
defect: the same build served by `next start` with network access passes all
141 checks. Anyone re-running the harnesses must ensure the server process can
reach the Supabase project.

## 6. Outstanding before production

Unchanged from the implementation report and tracked as R-013 and R-020: the
seeded statutory rates are illustrative placeholders. Authorised rates,
independent manual calculations, a parallel run against the existing trusted
process, full reconciliation and written sign-off from payroll, finance, HR
and management are all required before this system pays a real person.
