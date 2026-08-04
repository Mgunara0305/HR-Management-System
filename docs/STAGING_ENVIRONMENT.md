# Staging environment

Provisioned 2026-07-30. Built from migrations, not cloned.

```bash
node scripts/provision-staging.mjs verify
```

**13 checks, 0 failures.**

---

## 1. What exists

| | |
|---|---|
| Supabase project | `rccitpumkhvmutbfywou` |
| Organisation | HR Ensgin |
| Region | eu-west-1 — same as development, so latency figures stay comparable |
| Tables | 285, matching the migration set exactly |
| Environment marker | `staging` |
| Credentials | `.env.staging`, git-ignored, every value distinct from development |
| Hosting | **Not provisioned** — see §5 |

Nothing was copied from development: no rows, no secrets, no configuration.

---

## 2. Why it was built rather than cloned

A dump of development carries everything the commissioning apparatus exists to
keep out — nine accounts sharing a documented password, three fictional
companies with 63 fictional employees, placeholder PAYE and NSSA rules, and a
completed fictional payroll run.

Every one of those is marked `is_test` and fenced by triggers, so nothing could
be *commissioned* from them. But the register would then report the fictional
blockers instead of the real ones, and seeing the real list is the entire point
of having a staging environment.

**The evidence that it worked** is the difference in the register:

| | Development | Staging |
|---|---|---|
| Blocking gates passing | 6 / 20 | **7 / 20** |
| Failing | 1 | **0** |

Development fails `travel_rates_commissioned` because the seed put placeholder
per diem rates in it. Staging has no such row, so the gate passes. That one-gate
difference is the signal that the two environments are genuinely separate — an
identical register would have meant a clone.

---

## 3. Verification

| Check | Result |
|---|---|
| Database URL differs from development | ✅ |
| Supabase URL differs | ✅ |
| Service-role key differs | ✅ |
| Anon key differs | ✅ |
| Cron secret differs | ✅ |
| No seeded `@zimgroup.example` accounts | ✅ 0 |
| No fictional companies | ✅ 0 |
| No test statutory rule sets | ✅ 0 |
| No test payroll runs | ✅ 0 |
| Environment declared as staging | ✅ |
| Table count matches the migration set | ✅ 285 |
| RLS forced on every table | ✅ |
| **Types from staging match the committed types** | ✅ **zero drift** |

The last one is the strongest. Types generated from the staging project are
byte-identical to the committed types across 21,833 lines, with one exception:
`PostgrestVersion` reads `14.15` against staging and `14.5` against
development. That is the platform's own build number — a newer project runs a
newer PostgREST — and says nothing about the schema. The check normalises it
and compares everything else exactly.

---

## 4. Two defects found while provisioning

Both in the provisioning script rather than the application, and both worth
recording because they are the kind that recur.

**A generated password was printed by a crash.** On Windows `npx` is a `.cmd`
shim that `execFileSync` cannot spawn, so the first run failed — and Node's
spawn error carries the full argv, which included the freshly generated
database password. Writing it straight to a git-ignored file had been precisely
the point. The wrapper now runs with `shell: true` and re-throws with the
arguments stripped. That project was never created, so the leaked password
opened nothing, and a new one is generated per run.

**`system_settings` has no unique key on (category, key).** The script used
`on conflict (category, key) do update`, which fails with "no unique or
exclusion constraint matching the ON CONFLICT specification". That is correct
behaviour: settings are effective-dated and several rows per setting is the
normal case. Replaced with a guarded insert.

---

## 5. Hosting

**Deployed and verified.** `https://ihrms-staging.vercel.app`

```bash
node scripts/verify-staging-deploy.mjs
```

Fourteen checks against the deployed instance: it answers, an unauthenticated
dashboard redirects, a UAT account signs in and reaches a rendered dashboard,
the job endpoint refuses unauthenticated callers with a `401` rather than a
redirect, and — the one that matters most — it is reading the staging project
and not development.

| | |
|---|---|
| Vercel project | `ihrms-staging`, scope `tarands-projects` |
| Repository | `github.com/taranditdept-star/ihrms` |
| Supabase | `rccitpumkhvmutbfywou` (staging) |
| Crons | 15 registered |

### Which database it reads, asserted rather than assumed

A staging application quietly reading production is the single failure this
whole separation exists to prevent, so the harness proves it two ways.

The decisive one is the session cookie. `@supabase/ssr` names it
`sb-<project-ref>-auth-token`, so an instance configured for a different project
looks for a differently-named cookie, finds nothing and redirects to login. The
deployment accepted a cookie named for the staging ref and rendered a dashboard,
which it could only do reading staging.

The second covers the browser. `NEXT_PUBLIC_*` reaches the client only on routes
that use it, and exactly one component here creates a browser Supabase client —
`attendance/absence-forms.tsx`. Everything else talks to the database from the
server. So the login page's bundles name no project at all, and the scan has to
be done on `/attendance`: 18 chunks, staging ref present, development ref
absent. Scanning the login page for a project ref can only ever fail, which is
worth knowing before someone writes that check again.

### How it was set up

```bash
vercel link --project ihrms-staging          # a NEW project, not a branch
vercel env add NEXT_PUBLIC_SUPABASE_URL       production
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY  production
vercel env add SUPABASE_SERVICE_ROLE_KEY      production
vercel env add CRON_SECRET                    production
vercel deploy --prod
```

**Production, not Preview**, and that is deliberate. Cron fires against a
project's production deployment only, so a staging environment deployed as a
preview gets no scheduled jobs at all — no accrual, no absence detection, no
export processing. `--prod` against the *staging* project is not the same thing
as deploying to production. See [SCHEDULED_JOBS.md](SCHEDULED_JOBS.md).

**Keep staging on its own Vercel project.** A preview deployment of the
production project inherits production environment variables by default, which
would point the staging application at production data.

Values come from `.env.staging`. `STAGING_DATABASE_URL` is deliberately **not**
among them — it is read by the provisioning and verification scripts, never by
the application, and putting a direct database URL into a web host's environment
gives it a reach it has no use for.

### The two that could only be done after the URL existed

**`NEXT_PUBLIC_APP_URL`** falls back to `http://localhost:3000`
(`src/lib/env.ts:10`). Left at the default, every absolute link the application
generates — password resets, invitations, notification links — points at the
recipient's own machine. Set to the deployment URL and **redeployed**, because
the value is baked in at build time and setting it alone changes nothing.

The other three public variables have correct fallbacks — the application name,
`Africa/Harare` and `USD` — and are left unset.

**The Supabase Auth redirect allow-list** was `http://localhost:3000` with an
empty allow-list; sign-in would have completed and bounced, because GoTrue
refuses to redirect to an unlisted origin. Site URL is now the deployment and
the allow-list carries `/**` and `/auth/callback`. Configured per project, so
the development project's entries do not carry across — and development's were
left alone.

### Sign-in accounts

```bash
node scripts/create-staging-user.mjs --list
node scripts/create-staging-user.mjs \
  --email hr@ensignholdings.co.zw --name "HR Administrator" --role group_hr_admin
```

| Account | Role | Scope |
|---|---|---|
| `admin@ensignholdings.co.zw` | `super_admin` | group-wide |
| `hr@ensignholdings.co.zw` | `group_hr_admin` | group-wide |
| `it@ensignholdings.co.zw` | `it_admin` | group-wide |

Passwords are generated by the script and appended to **`.env.staging.accounts`**,
which is git-ignored. They are not printed to the terminal and are not written
into any document, this one included: a password echoed to a screen is in the
scrollback, the CI log and the recording.

The application's own invitation flow is the right way to add people, and it is
not usable here — it emails a link and staging has no email provider, so an
invited account can never complete. The script uses the Supabase admin API to
create an already-confirmed account and then writes the same three rows the
invite action writes: `profiles`, `user_roles` and optionally
`user_company_scopes`. The result is indistinguishable from an invited account.

`--company <code>` scopes the role to one company; leaving it off is group-wide.
The three above are group-wide because all three are administrative. Ordinary
staff accounts should be scoped.

### Known issue: the vercel.app hostname is intermittently unreachable

`ihrms-staging.vercel.app` resolves to a rotating pool of Vercel edge addresses,
and **some members of that pool accept no TCP connection** — from Harare or from
the machine this was built on. It is not the code, the deployment or the
configuration, and the deployment reports Ready throughout.

Measured, four attempts each:

| Address | |
|---|---|
| `64.29.17.67`, `216.198.79.67` | hang at connect |
| `64.29.17.3`, `216.198.79.3` | hang at connect |
| `64.29.17.131`, `216.198.79.131` | **200, 4/4** |
| `64.29.17.195`, `216.198.79.195` | **200, 4/4** |

Pinned to a live address the alias serves the current build in about a second,
which is what proves the application is fine and only the name is dark.

Three things were tried and did not help. A second alias (`ihrms-uat`) drew the
same dead address, and manually-created aliases sit behind Vercel's SSO anyway,
so they are useless as a public URL. Renaming the project to
`ensign-hr-staging` drew the dead address too — every new `vercel.app` hostname
lands in the same pool, so renaming is a lottery rather than a fix. The name was
put back, because changing it invalidates `NEXT_PUBLIC_APP_URL` and the Supabase
redirect allow-list for nothing.

**The fix is a custom domain**, and the evidence says it will work: the addresses
on that path — `66.33.60.66` behind `cname.vercel-dns.com`, and Vercel's apex
`76.76.21.21` — all connect in under 70ms from the same network that cannot
reach `.67`. One `CNAME` from `staging.ensignholdings.co.zw` is the whole change.
It waits on DNS access to that zone.

Until then, a workstation can pin the name locally by adding this to
`C:\Windows\System32\drivers\etc\hosts` (needs an administrator editor, and
should be removed once the domain is in place):

```
216.198.79.131  ihrms-staging.vercel.app
```

### It is a public URL

There is no deployment protection on it. The gate is the login page, and the
data behind it is fictional: `load-uat-data.mjs` rotates every seeded password
to a generated value written to the git-ignored `.env.staging.uat`, so the
documented development password does not work here. That is adequate for
fictional UAT data and would not be adequate for real employee records —
password protection or SSO should go on before anything real is loaded.

---

## 6. What staging is for, and what it must never do

It exists to rehearse commissioning against real figures without touching
anything that pays anybody:

- Load the real organisation through the import screens, not by copying rows.
- Commission statutory rates following `PAYROLL_COMMISSIONING_CHECKLIST.md`
  exactly as production will, including the three-person rule. Staging is where
  you discover the verifier is on leave, not production.
- Run the evidence pass — the five `verify-*.mjs` scripts, which refuse while
  anything is uncommissioned.
- Run two parallel payroll cycles and reconcile them.

It must never:

- Hold a payroll run marked paid. Approving and locking once commissioned is
  the point; a bank file generated there must never be sent, and a statutory
  return generated there must never be submitted.
- Hold real bank details unless secured to the production standard. Once it has
  real salaries it *is* production data under a different name.
- Have a route back into development. A staging connection string in somebody's
  `.env.local` is how real salary data ends up on a laptop.

---

## 7. Attestation

The `staging_environment` gate is **not attested**. The evidence above is
objective and reproducible, but attesting on somebody's behalf is the thing the
register exists to prevent.

```sql
select public.attest_go_live_gate(
  'staging_environment',
  '<name>', '<role>',
  'Project rccitpumkhvmutbfywou; provision-staging.mjs verify, 13/13 on <date>');
```
