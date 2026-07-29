# Go-Live Runbook

Steps that need infrastructure access or authority I do not have. Each is
written to be executed and *verified* by someone who does — a step you cannot
check is not a step, it is a hope.

Run them in order. Section 1 is the gate; nothing after it should begin until
it passes.

---

## 1. Clear the go-live gate

```bash
node scripts/run-sql.mjs supabase/checks/readiness.sql
```

This must report **0 blockers**. It currently reports 17.

### 1a. Statutory rates (3 blockers)

```bash
cp config/statutory-rates.example.json config/statutory-rates.json
```

Fill it in with figures from the current Zimbabwean instruments, then:

```bash
node scripts/commission-rates.mjs
```

That validates and changes nothing. Add `--confirm` to apply. It refuses a
missing or template `sourceReference`, an approver who is not a real user, a
malformed date, tax bands that do not start at zero or are not contiguous, a
negative rate, a percentage above 100, a mileage taper that would pay more per
kilometre for a longer journey, and any attempt to edit a rate a completed
payroll run has already used.

Replace the placeholder PAYE, levy and social security rule sets with the
figures from the current Zimbabwean instruments. For each one set
`source_reference` to the instrument it comes from — a statutory instrument
number and date, not "as advised" — and record who approved it.

Do **not** edit the seeded rows in place if a payroll run has already used
them. Insert a new rule set with the correct `effective_from` and close the old
one; the engine resolves by date, and payroll runs hold frozen snapshots, so
history stays correct.

Verify: `select * from public.statutory_rule_sets` shows no
`PLACEHOLDER` in `source_reference`, and a test payroll run produces the tax
figure the finance team expects on a worked example they supply.

### 1b. Travel rates (5 blockers)

Same treatment for three per diem rates and two mileage rates. These are
effective-dated, so a change applies from its date rather than retrospectively
repricing settled claims.

Verify: submit a test claim and confirm the computed amount matches the
authorised rate. The claimant does not price their own claim — a trigger does —
so the figure on screen is the figure the database calculated.

### 1c. Development accounts (9 blockers)

```bash
node scripts/remove-dev-accounts.mjs --confirm
```

Nine seeded accounts ending `@zimgroup.example` share a known password. Remove
them from `auth.users` before the system holds real data.

The script **refuses to run against the development database** — it detects the
seeded demonstration companies — because those accounts are how this system is
verified: all ten HTTP harnesses sign in as them and the pgTAP suites
impersonate their user ids. Removing them there makes 329 live checks
unrunnable without making anything safer. Run it against the database that will
hold real employee data.

Employee records are detached from the login rather than deleted: payroll runs,
payslips, leave ledgers and audit rows still refer to them, and those are
append-only by design.

Create real accounts through the invitation flow instead. Public signup is
disabled; the system is invite-only by design.

Verify: the readiness gate returns no `access` blockers, and
`select count(*) from auth.users where email like '%@zimgroup.example'` is 0.

### 1d. Payroll groups (2 warnings)

Baobab Logistics and Mopani Foods have no payroll group, so payroll cannot run
for them. Not a blocker if those companies are not being paid from this system
yet — decide explicitly rather than by omission.

---

## 2. Staging deployment

1. Create a new Supabase project for staging. Do not reuse the development
   project: the point of this step is to prove a clean provision works.
2. Apply migrations in filename order. All 84 must apply to an empty database —
   verified by `scripts/rehearse-migrations.mjs`, which is the same operation.
3. Do **not** run `supabase/seed*.sql` against staging if it will hold real
   data. The seeds create the development accounts from §1c.
4. Set environment variables on the host: `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
   `SUPABASE_DATABASE_URL`, `CRON_SECRET`. The service role key must be set
   server-side only — it is read in `src/lib/database/admin.ts`, which is
   `server-only`.
5. Configure Auth: site URL, redirect allow-list, and confirm public signup is
   disabled.
6. Deploy the application and run the harnesses against the staging URL, having
   changed `APP` at the top of each script.

Verify: `node scripts/run-pgtap.mjs` passes against staging, and
`app.production_readiness()` returns no blockers.

---

## 3. Production deployment

**This needs explicit written authorisation from whoever owns the system.** It
is irreversible in the way that matters: once real employee data is in it,
mistakes are not undone by redeploying.

Same steps as §2 against the production project, plus:

- Confirm §1 passes on production, not only on staging. The gate reads the
  database it is run against.
- Confirm the storage bucket is private. The readiness gate checks this; a
  public bucket holding employee documents is the single worst outcome
  available.
- Schedule the jobs. Each is idempotent per logical period, so a double
  schedule or a retry delivers nothing twice:

  | Job | Suggested schedule |
  |---|---|
  | `leave-accrual` | Monthly, first of the month |
  | `carry-forward-expiry` | Daily |
  | `detect-absences` | Daily |
  | `finalise-attendance` | Daily |
  | `onboarding-reminders`, `probation-reminders` | Daily |
  | `certificate-expiry`, `performance-reminders` | Daily |
  | `safety-reminders`, `relations-reminders` | Daily |
  | `expire-sanctions` | Daily |
  | `report-schedules` | Daily, early |

  Each is `POST /api/jobs/<name>` with header `x-cron-secret: $CRON_SECRET`.

Verify: sign in as a real administrator, confirm the dashboard computes, and
confirm `job_runs` shows each scheduled job succeeding on its first firing.

---

## 4. Backup and restore test

The one nobody does until they need it.

1. Confirm Supabase automated backups are enabled and note the retention.
2. Take a manual backup.
3. Restore it into a *separate* project — never over the live one.
4. Against the restored copy, run `node scripts/run-pgtap.mjs`. It should pass
   unchanged: the suites assert structure and rules, so a restore that lost a
   policy or a trigger fails them.
5. Confirm row counts on `employees`, `payroll_runs`, `payslips`, `leave_ledger`
   and `audit_logs` match the source.
6. Record the wall-clock time the restore took. That number is the recovery
   time objective, and it is only real once measured.

---

## 5. Monitoring

At minimum:

- **Failed jobs.** `job_runs` where `status = 'failed'`. A silently failing
  accrual job is a payroll error three weeks later.
- **Authentication failures.** `security_events`, for brute-force patterns.
- **Export volume.** `report_exports` — a sudden large export of a restricted
  data category is what exfiltration looks like from the inside.
- **Unsafe assistant answers.** `ai_feedback` where `rating = 'unsafe'`. These
  are meant to be reviewed, not aggregated away.
- **Database:** connection saturation, slow queries, disk.

---

## 6. User acceptance testing

Needs the actual HR team, not a proxy. The flows worth their time are the ones
where the system decides something about a person:

- Run a payroll cycle end to end against a period finance can check by hand.
- Take a leave request through request, approval, ledger and balance.
- Take a disciplinary case through notice, hearing, outcome and appeal, and
  confirm the process guards match the company's actual policy.
- Confirm the anonymous whistleblowing channel is genuinely anonymous by
  inspecting what was stored.
- Have someone try to see a colleague's payslip, disciplinary record and
  expense claims, and confirm they cannot.

The last one matters most. Every access rule in this system is asserted by
tests, but the tests encode *my* reading of the requirement.

---

## 7. Rollback

If a deployment goes wrong before real data exists, redeploy from the previous
commit and reapply migrations to a fresh database.

Once real data exists, **there is no schema rollback**. Migrations are additive
and several are irreversible by design — audit logs, payslips and disciplinary
records are append-only on purpose. Recovery is restore-from-backup (§4), which
is why §4 is not optional.
