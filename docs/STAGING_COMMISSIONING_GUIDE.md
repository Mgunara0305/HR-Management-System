# Staging Commissioning Guide

How to stand up a separate Supabase project carrying the schema and **none of
the fiction**: no seeded users, no demonstration companies, no placeholder
rates, no test payroll runs.

Staging exists to rehearse commissioning against real figures without touching
anything that pays anybody. If it is a copy of development, it rehearses
nothing — the fictional rates are already there, the guards are already
satisfied by test records, and the first real surprise arrives in production.

**Do not clone the development project.** Build staging from migrations.

---

## 1. Why not a dump

A dump of development carries every problem the commissioning apparatus exists
to prevent:

- nine accounts sharing a documented password
- three fictional companies with 63 fictional employees
- placeholder PAYE, NSSA and AIDS levy rules
- a completed fictional payroll run
- fictional NEC rules created by the worked examples

Every one is marked `is_test` and fenced by triggers, so nothing could be
*commissioned* from it — but the register would report the fictional blockers
instead of the real ones, and the point of staging is to see the real list.

---

## 2. Provision

1. Create a new Supabase project. Note the region: latency to the database
   shows up in every timing you take afterwards, so match production.
2. Confirm the platform baseline exists — `auth`, `storage`, the `anon`,
   `authenticated` and `service_role` roles, and the `pgcrypto`, `citext` and
   `pg_trgm` extensions. Supabase provisions these; the migrations assume them
   and do not create them.

---

## 3. Apply migrations, and nothing else

In filename order, all of them:

```bash
# point SUPABASE_DATABASE_URL at staging first
node scripts/run-sql.mjs supabase/migrations/<each>.sql
```

`scripts/rehearse-migrations.mjs` performs exactly this operation against a
throwaway database and reconciles nine inventories, so a clean rehearsal is
evidence the same sequence will apply here.

**Do not run any seed.** Every `supabase/seed*.sql` file creates fictional data:

| File | Creates |
|---|---|
| `seed.sql` | The nine accounts, three companies, employees |
| `seed_phase5.sql` … `seed_phase8.sql` | Fictional recruitment, relations, operations, report schedules |

There is no "seed without the users" variant, deliberately. A flag to seed
partially would be used wrongly under time pressure.

---

## 4. Declare the environment

```sql
insert into public.system_settings (category, key, value)
values ('system', 'environment', '"staging"'::jsonb);
```

`remove-dev-accounts.mjs` requires `production` before it will delete anything,
so on staging it stays refused — which is correct. There should be nothing to
delete.

---

## 5. Load the real organisation

Companies, branches, departments, grades, positions and employees, from the HR
records rather than from the seed. Import through the application's own import
screens so the same validation applies, or through SQL if the volume demands
it — but not by copying rows out of development.

Verify no fiction arrived:

```sql
select count(*) from auth.users where email like '%@zimgroup.example';
select count(*) from public.companies
  where name in ('Acacia Retail','Baobab Logistics','Mopani Foods');
select count(*) from public.statutory_rule_sets where is_test;
select count(*) from public.payroll_runs where is_test;
```

All four must return zero. If any does not, the project was cloned rather than
built, and starting again is quicker than unpicking it.

---

## 6. Confirm the register shows the real blockers

```bash
node scripts/generate-intake.mjs
node scripts/run-sql.mjs supabase/checks/readiness.sql
```

On a correctly built staging project the register reports **no account
blockers** — there are no seeded accounts to report — and the statutory and
travel blockers reflect whatever has actually been commissioned there. That
difference from development is the signal that staging is genuinely separate.

---

## 7. Commission against real figures

Follow `docs/PAYROLL_COMMISSIONING_CHECKLIST.md` exactly as it will be followed
in production, including the three-person rule. Staging is where you find out
that the person who has to verify is on leave, or that the instrument on file is
last year's — not production.

Then the evidence pass:

```bash
node scripts/verify-paye-bands.mjs        --evidence
node scripts/verify-aids-levy-base.mjs    --evidence
node scripts/verify-nssa-ceiling.mjs      --evidence
node scripts/verify-zimdef-wage-bill.mjs  --evidence
node scripts/verify-nec-company-scope.mjs --evidence
```

Each refuses while anything is uncommissioned. Passing them on staging is the
first genuine evidence the engine behaves correctly on real rates, because
until then every figure it has processed has been fictional.

---

## 8. Parallel run on staging

Do it here, not in production. The preparer works from the instruments and the
incumbent payroll; the comparison runs against staging.

```bash
node scripts/parallel-payroll.mjs --load expected.csv --run <uuid> \
  --name "Staging cycle 1" --prepared-by "..." --prepared-role "..." \
  --source "..."
node scripts/parallel-payroll.mjs --compare <id>
node scripts/parallel-payroll.mjs --report  <id>
```

Two cycles, reconciled by different people. Record them in
`docs/PARALLEL_PAYROLL_RESULTS.md`.

---

## 9. What staging must never have

- A payroll run marked paid. Staging can approve and lock once commissioned —
  that is the point — but a bank file generated there must never be sent, and a
  statutory return generated there must never be submitted.
- Real bank account numbers, unless staging is secured to the same standard as
  production. It holds real salaries either way; treat it as production data
  under a different name.
- Any route back into development. A staging connection string in a developer's
  `.env.local` is how real salary data ends up on a laptop.

---

## 10. Promoting to production

Production is built the same way — from migrations, no seeds — and commissioned
again from the same instruments by the same three people. **Configuration is not
promoted from staging.** A rule set carries the environment it was commissioned
in, and copying rows between projects would carry an approval that was granted
somewhere else.

The work is repeated on purpose. Approving a rate for production is a separate
act from approving it for a rehearsal.
