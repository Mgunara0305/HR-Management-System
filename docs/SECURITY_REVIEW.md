# Security release review

Eighteen areas. Everything that can be computed is computed; the rest is marked
MANUAL with the method stated, rather than omitted so the report looks complete.

```bash
node scripts/security-review.mjs            # database, package and source checks
node scripts/security-review.mjs --http     # plus probes against a running app
```

Exit code is non-zero while any critical or high finding stands, so it can gate
a pipeline.

**Current result: 30 pass, 0 critical, 1 high, 6 notes, 6 manual.**

---

## 1. What this review found

### Twenty-nine functions the public anon key could call — fixed

The question nothing had asked before: which functions can the `anon` role
execute? Twenty-nine, all `SECURITY DEFINER`, including `set_employee_compensation`,
`calculate_payroll_run`, `generate_bank_batch`, `publish_payslips`,
`transition_payroll_run`, `decide_leave_request` and `finalize_employee`.

`anon` is the unauthenticated role and its key ships to the browser by design.
`SECURITY DEFINER` means the function runs as its owner and row level security
does not apply inside it.

This was tested rather than reasoned about. Calling `calculate_payroll_run`
over PostgREST with nothing but the public key returned:

```json
{"code":"P0002","message":"Payroll run not found"}
```

Not "permission denied" — the call reached the run lookup, so no authorisation
ran before it. With a valid run id an unauthenticated caller could have
triggered a payroll calculation.

Nobody granted this. Postgres grants EXECUTE to PUBLIC on every function it
creates and these were never revoked; `anon` inherits PUBLIC. It is the same
default that migration 99 dealt with from the opposite direction, where the
revoke had removed `service_role` along with everyone else.

Fixed in migration 106, verified live: `anon` now receives
`42501 permission denied` on all of them. Two functions keep the grant
deliberately — `submit_anonymous_report` and `open_anonymous_report` — because
raising or checking a concern must need no account. Both were re-tested after
the change and still work.

### Three findings that were mine, not the system's

Worth recording, because a review that only reports the system's faults and
never its own is not being honest about its reliability.

| What it claimed | What was true |
|---|---|
| CRITICAL: service-role key committed in `scripts/security-review.mjs` | The scanner matched its own regex definitions. The file literally contains the pattern `service_role[^\n]{0,40}eyJ`. Now skips itself. |
| HIGH: `execute_retention_run` and `go_live_register` build unsafe dynamic SQL | The regex matched the string literals `'execute'` — an audit action name, and an argument to `has_function_privilege`. String literals are now stripped before the search. |
| HIGH: four company-wide read permissions held by self-service roles | The helper's third column is *how many policies* treat the permission as company-wide sight. All four were `0`. Reporting the presence of a row rather than a non-zero count raised four false alarms. `policies.read` being held by every employee is correct. |

---

## 2. The eighteen areas

| # | Area | Result |
|---|---|---|
| 1 | Authentication | Passwords set on every account; no seeded accounts in a dangerous environment. Policy, MFA and session lifetime are **manual** — they live in the Supabase dashboard, not the database. |
| 2 | Authorisation model | Every permission reachable by some role. No low-trust role holds a permission any policy treats as company-wide sight. |
| 3 | RLS coverage | 285 tables, all with RLS **enabled and forced**. Every view is `security_invoker`. |
| 4 | Multi-company isolation | An employee sees employees in at most one company, verified by querying as them. |
| 5 | Anonymous surface | `anon` holds no table privilege in `public`. The 80 functions it can still execute are `citext` and `pg_trgm` extension operators. |
| 6 | Privilege escalation | Every `SECURITY DEFINER` function pins `search_path`, so none is hijackable by a crafted path. No job function is callable from a browser. |
| 7 | Secrets | No credential in the repository. `.env.local` is git-ignored. |
| 8 | Audit integrity | Every log, history and archive table carries an immutability trigger. |
| 9 | Storage | Both buckets private. No storage policy exposes objects to a client role; every byte moves through the application after its own check. Encryption at rest is **manual**. |
| 10 | Transport | Database endpoint is HTTPS. HSTS and TLS floor are **manual**, set at the hosting layer. |
| 11 | Injection | No function concatenates a parameter into executed SQL. Dynamic SQL, where present, builds identifiers with `quote_ident` or `format`. |
| 12 | Output encoding | CSV neutralises `= + - @` tab and CR while leaving genuine numbers alone. XLSX needs no escaping — a string cell is not evaluated. |
| 13 | Logs | The logger redacts national IDs, bank details, salary, medical, grievance, disciplinary, passwords, tokens and secrets. One `console.error` in the global error boundary logs a digest only. |
| 14 | Dependencies | **1 high, accepted — see below.** |
| 15 | Sessions | The proxy validates with `getUser`, not the unverified cookie payload. Cookie `Secure` flag is **manual**. |
| 16 | Brute force | Failed sign-ins are recorded. Edge rate limiting is **manual**. |
| 17 | Documents | Behind a SELECT policy, short-lived signed URLs, MIME and size restricted. |
| 18 | Jobs | Endpoint requires `x-cron-secret` and returns 401 without it. Every job function is reachable by the worker and by nobody else. |

---

## 3. The one open finding

**Three high advisories in the dependency tree: `next`, `postcss`, `sharp`.**

`npm audit` offers one remedy — downgrade Next.js to 9.3.3 — which is not a
remedy. All three are Next.js 16's own transitive dependencies.

Reachability was checked rather than assumed:

- **`sharp`** (libvips CVEs) is used by Next only for `next/image` optimisation.
  This application does not import `next/image` anywhere, has no `images`
  configuration, and renders no `<img>` tags. **The code path is never
  entered.**
- **`postcss`** runs at build time under Tailwind. It never processes untrusted
  input at runtime.
- **`brace-expansion`** had a real fix and it has been applied.

**Recommended disposition: accept until Next.js ships a patched release**, then
re-run. This is a decision, not a fact, and the go-live register requires a name
against it — `security_review_completed` stays `not_evidenced` until somebody
records that acceptance with their name and role.

---

## 4. What this review does not cover

- **Penetration testing.** Nothing here attacks the application. No fuzzing, no
  session fixation attempts, no CSRF exercise, no business-logic abuse. An
  automated review finds absent controls; it does not find controls that are
  present and wrong.
- **The application layer above the database.** Server actions are checked for
  their permission calls by inspection, not exhaustively.
- **The six manual items**, which need somebody with dashboard access.
- **AI assistant safety**, which has its own suite and its own report.

A green run of this script is a floor, not a ceiling. It says the known classes
of mistake are absent today.

---

## 5. Standing checks

Three defects in this project have all been the same shape: a grant that was
either never revoked or revoked too widely.

| Migration | What it was |
|---|---|
| 99 | Seven job functions unreachable by the worker; four callable by any signed-in user |
| 100 | Default privileges handing `anon` TRUNCATE on every new table |
| 106 | Twenty-nine `SECURITY DEFINER` functions callable by the public anon key |

Each now carries a self-check that fails the migration if it recurs, and this
script re-asserts all three on every run. The pattern to watch for in review:
**`revoke ... from public` removes the grant from every role, `revoke ... from
authenticated` removes nothing while PUBLIC still holds it.** Both halves of
that sentence have caused a defect here.
