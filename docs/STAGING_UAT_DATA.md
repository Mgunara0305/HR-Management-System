# Staging UAT data

Fictional throughout. **No real salary, medical, bank, disciplinary or
grievance data is in staging**, and none may be loaded until the data
protection assessment is signed.

```bash
node scripts/load-uat-data.mjs --status
node scripts/provision-staging.mjs verify
```

**14 verification checks, 0 failures.**

---

## 1. Staging has two states, not one

This is the part worth getting right, because getting it wrong quietly is how a
commissioning rehearsal ends up proving nothing.

| Mode | Contains | Register reports | Used for |
|---|---|---|---|
| `clean` | Nothing but schema | The **real** blockers | Commissioning rehearsal, parallel payroll |
| `uat_fiction` | A fictional organisation | **Fictional** blockers | User acceptance testing |

`STAGING_COMMISSIONING_GUIDE.md` says staging must contain no fiction. That is
correct — for commissioning. But UAT needs people to click on, leave to
approve, a disciplinary case to be refused access to, and payroll gates that
can be seen firing. Testers cannot test an empty database.

So these are two phases of staging's life. **Staging must be rebuilt between
them.** A commissioning rehearsal run against leftover UAT fiction proves
nothing: the gates would be satisfied by placeholder rates nobody authorised.

`provision-staging.mjs verify` reads the mode and asserts accordingly.
Asserting "no fiction" in both would fail UAT for doing exactly what it was set
up to do; asserting nothing would let leftover rates pass a rehearsal.

---

## 2. What is loaded

| | |
|---|---|
| Accounts | 20 — **one per role**, all 20 roles covered |
| Companies | 3 fictional |
| Employees | 52 |
| Disciplinary cases | 1 (for UAT-R08) |
| Grievances | 1 (for UAT-R08) |
| Candidates | 3 (for UAT-R07 retention) |
| Statutory rules | 3 placeholders, **all fenced as `is_test`** |
| Payroll runs marked paid | 0 |

The seeds cover nine roles. The other eleven were created here, because
`UAT_ROLE_MATRIX.md` spreads 440 tests across all twenty and a role with no
account cannot be tested at all — and the missing ones were exactly the narrow
roles whose refusals matter most.

### Passwords

The seeds hard-code one documented password across every account. That is
survivable in development and not in staging, which holds real salary data the
moment commissioning rehearsal begins.

Every account was rotated to a single generated password, written to
`.env.staging.uat` (git-ignored) and **never printed**. Verified: 0 accounts
remain on the development password.

---

## 3. Three stale seeds, found by loading them

The seeds had not been run against a fresh database since several migrations
changed the schema underneath them. Development accepted them only because its
rows were loaded *before* those migrations, and nobody had re-run them since.

**Every one of these would have stopped anybody standing up a new environment.**

| Seed | Failure | Cause |
|---|---|---|
| `seed_phase2` | `42P10` on `on conflict (name)` for `skills` | Migration 40 replaced the table; the unique index is now `(coalesce(company_id,…), lower(name))` and there is nothing for a bare `(name)` to infer from |
| `seed_phase2` | `column "proficiency" does not exist` | Same migration renamed it to `current_level` |
| `seed_phase4` | `null value in column "rule_type"` | Migration 85's statutory model made `rule_type` and `calculation_base` required; the seed predates it |

All three are fixed. `seed_phase4` now also sets `is_test` explicitly rather
than relying on a later backfill — the commissioning guards should fence
invented figures from the moment they exist, not from whenever a migration gets
round to marking them.

This is the same class of problem the migration rehearsal was built to catch,
one layer up: **migrations replay cleanly, seeds did not.** Worth adding to CI.

---

## 4. What the verification asserts in UAT mode

Fiction is allowed here, but it must be *fenced*:

- Every placeholder statutory rate is marked `is_test`, so the commissioning
  gates block it rather than accept it.
- No test payroll run is marked paid.
- **No employee carries a real email domain** — the tripwire for real data
  arriving before it is allowed to.

Plus the separation checks that apply in both modes: the database URL, Supabase
URL, service-role key, anon key and cron secret all differ from development.

---

## 5. Before commissioning rehearsal

Rebuild. It takes about two minutes and is provably clean:

1. Delete the staging project in the Supabase dashboard
2. `node scripts/provision-staging.mjs create --org=<slug> --confirm`
3. `node scripts/provision-staging.mjs apply`
4. `node scripts/provision-staging.mjs verify` — mode `clean`, zero fiction

`load-uat-data.mjs --reset` deliberately **refuses** to truncate in place.
Emptying 285 tables in dependency order and then restoring the reference data
the migrations insert is exactly the kind of half-cleanup that leaves one
fictional rate behind for commissioning to trip over.

---

## 6. Limits

- Leave requests are not seeded. UAT-R03 has testers submit their own, which is
  the more useful test anyway.
- The fictional organisation is small. It exercises the screens, not scale —
  `LOAD_TEST_RESULTS.md` covers volume separately.
- No documents are in storage. Document-security scenarios need a file
  uploading first.
