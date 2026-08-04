# Release notes — v1.0.0-rc.1

Tagged, and a candidate rather than a release. The go-live register reports
**NOT READY**, which is the normal state for a candidate: the tag marks a build
that is ready to be *evaluated*, and the register's verdict is written into the
tag annotation rather than hidden by it.

`v1.0.0` must not be cut until the register reports READY.

```bash
node scripts/run-sql.mjs supabase/checks/go-live.sql
```

---

## What this workstream changed

### Report exports — CSV, XLSX, PDF, print

Exports were CSV-only and streamed inline. Now three formats plus a printable
view, with a queue, retries, a private artefact store, an expiry and
short-lived signed links. One file per recipient for scheduled delivery, never
one shared, because two subscribers to the same report legitimately see
different rows.

The background worker never reads report rows itself. It asks the database to
run the report **as the requester**, dropping its service role to that person's
identity — a payroll register rendered by the scheduler contains the whole
group.

### Candidate data retention

Built around the deletions that must not happen. Two people enforced in the
database; the approved list re-checked at execution so a hold placed in between
wins; archive before destroy; anonymise by default so the recruitment
statistics that show hiring was fair survive.

### Go-live register

Computed gates decided by querying the database and impossible to attest;
attested gates needing a name, a role and an evidence reference. `not_evidenced`
is never a pass, and the verdict is one row.

---

## Defects found and fixed

Twelve, of which nine were pre-existing and would have reached production.

### The scheduled jobs could never run

**Five** independent faults, each sufficient alone. Three were found while
wiring the endpoint and two more while preparing the first deployment.

`/api/jobs/*` was not a public path, so the proxy answered every scheduler POST
with a redirect — which cron treats as success. Seven job functions were not
executable by `service_role`, because `revoke all ... from public` removes the
grant from every role including the worker.

Then, at deployment: **there was no `vercel.json`**, so nothing was scheduled at
all; the route exported **`POST` only** while Vercel Cron issues a **GET**; and
the secret was read from `x-cron-secret` while Vercel sends
`Authorization: Bearer`. Any one of those three leaves the same outcome as the
first two — no job ever runs.

The shape repeated every time: the jobs work when called the way the tests call
them, and the scheduler cannot call them that way. The checks now assert the
platform's contract instead. Full account in
[SCHEDULED_JOBS.md](SCHEDULED_JOBS.md).

Onboarding, probation, performance, safety and relations reminders, certificate
expiry, sanction expiry and the report schedules **had never run**. Every pgTAP
suite passed throughout, because they all call these as `postgres`, which owns
them.

### Twenty-nine functions the public anon key could call

All `SECURITY DEFINER`, including `set_employee_compensation`,
`calculate_payroll_run`, `generate_bank_batch` and `publish_payslips`. Tested:
`calculate_payroll_run` with nothing but the browser key returned "Payroll run
not found" — a data lookup, so no authorisation ran first.

### Four job functions callable by any signed-in employee

`run_leave_accrual`, `run_carry_forward_expiry`, `detect_absences`,
`finalise_attendance`. Never revoked; EXECUTE defaults to PUBLIC.

### The employee list was a second in the database

The RLS policy called a `SECURITY DEFINER` function once per row that re-read
the row being scanned. Linear, invisible at 64 employees, ten seconds at ten
thousand. At 5,000: list 999 → 4.3ms, headcount tile 1003 → 2.8ms, search
490 → 1.4ms. Both fixes carry a self-check comparing the new policy against the
old predicate for every user and failing the migration on any difference.

### The others

- Default privileges hand `anon` TRUNCATE on every new table; RLS does not
  restrain TRUNCATE. 278 tables swept.
- CSV export silently truncated to 500 rows while auditing the full count.
- SheetJS 0.18.5 parsed untrusted uploads with an unfixable prototype-pollution
  advisory, declared a devDependency while running in production code.
- Background-rendered exports had scrambled columns — `jsonb` sorts keys by
  length.
- Two CSV writers existed; one had no formula-injection guard.

---

## Known limitations

| | |
|---|---|
| **Payroll is operationally blocked** | By design. Seventeen commissioning blockers remain and the gates are triggers, not policy. |
| **Two operations over budget at scale** | The org chart and the headcount report, ~1ms per employee from a per-employee lateral join. Documented in `LOAD_TEST_RESULTS.md`. |
| **Three dependency advisories** | `next`, `postcss`, `sharp` — Next.js's own transitive deps whose only remedy is downgrading to 9.3.3. `sharp` is never invoked (no `next/image` anywhere); `postcss` is build-time. Acceptance needs a name. |
| **Retention automation covers candidates only** | Every other category is manual. |
| **No concurrency or write-throughput testing** | Reads only, one at a time. |
| **Real user input not driven** | Hydration is verified across 8 roles; clicking through whole workflows belongs to UAT. |

---

## Upgrade notes

- Migrations 96–106. All 106 replay into an empty database with zero drift
  across nine inventories.
- New dependencies: `exceljs`, `pdfkit`. Both must stay in
  `serverExternalPackages` — they read data files from their own package
  directory and bundling breaks them at run time, not at build time.
- `xlsx` (SheetJS) removed.
- New environment requirement: none. `CRON_SECRET` was already required and is
  now actually reachable.
- **After deploying, confirm the background jobs run.** They fail silently and
  this release is the first in which they can succeed.

---

## Verification

| | |
|---|---|
| pgTAP | 709 assertions, 0 failures |
| Unit | 124 tests |
| Live harnesses | 389 checks across 11 harnesses, real sessions over HTTP |
| Browser hydration | 148 checks across 8 roles in a real Chromium, 0 failures |
| Migrations | 106 replayed into an empty database, zero drift |
| Security review | 30 pass, 0 critical, 1 high (accepted, needs a name) |
| Load test | 14 of 16 operations within budget at 1,000 / 5,000 / 10,000 |
| Go-live register | **NOT READY** — 20 blocking gates, 6 pass, 1 fail, 13 unevidenced |
