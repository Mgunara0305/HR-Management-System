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

## 5. Hosting is not provisioned

Logging in to an account is a person's action, not tooling's. The repository now
lives at `github.com/taranditdept-star/ihrms`, which is the account linked to
Vercel, so the import is available from the dashboard as well as the CLI.

`npm run build` passes locally against Next.js 16, so a build failure on Vercel
is an environment problem rather than a code one.

Once logged in with `npx vercel login`:

```bash
vercel link              # a NEW project, not a branch of production
vercel env add NEXT_PUBLIC_SUPABASE_URL       preview
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY  preview
vercel env add SUPABASE_SERVICE_ROLE_KEY      preview
vercel env add CRON_SECRET                    preview
vercel deploy
```

Values come from `.env.staging`. Note that `STAGING_DATABASE_URL` is **not** in
that list — it is read by the provisioning and verification scripts, never by
the application, and putting a direct database URL into a web host's environment
gives it a reach it has no use for.

**Two steps have to happen after the first deploy, because neither can be done
before the URL exists.**

**`NEXT_PUBLIC_APP_URL`.** It falls back to `http://localhost:3000`
(`src/lib/env.ts:10`). Left at the default, every absolute link the application
generates — password resets, invitations, notification links — points at the
recipient's own machine. Set it to the deployment URL and redeploy; the value is
baked in at build time, so setting it without rebuilding changes nothing.

The other three public variables have correct fallbacks — the application name,
`Africa/Harare` and `USD` — and can be left unset.

**The Supabase Auth redirect allow-list.** In the staging project, add the
deployment URL as the Site URL and to Redirect URLs. Until that is done, sign-in
completes and then bounces, because GoTrue refuses to redirect to an unlisted
origin. This is configured per project, so the development project's entries do
not carry across.

**Keep staging on its own Vercel project.** A preview deployment of the
production project inherits production environment variables by default, which
would point the staging application at production data — the exact failure this
whole separation exists to prevent.

**Deploy staging with `--prod`, to that separate project.** Cron fires against
a project's production deployment only, so a staging environment deployed as a
preview gets no scheduled jobs at all — no accrual, no absence detection, no
export processing. `vercel deploy --prod` against the staging project is not the
same thing as deploying to production, and is what staging needs in order to
rehearse anything involving a scheduled job. See
[SCHEDULED_JOBS.md](SCHEDULED_JOBS.md).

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
