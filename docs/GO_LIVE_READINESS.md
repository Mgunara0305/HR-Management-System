# Go-live readiness

Engineering completion is not readiness. This document explains the register
that keeps those two things apart, and records where the project actually
stands.

Ask the database rather than reading this file for the current position:

```bash
node scripts/run-sql.mjs supabase/checks/go-live.sql
```

---

## 1. Why a register rather than a checklist

A checklist has one failure mode that matters: an unfilled row looks like a
satisfied one. Under deadline pressure the empty rows get read as "probably
fine" and the document gets signed.

So a gate here is in one of three states, and the default is the unhelpful one.

| Status | Meaning |
|---|---|
| `pass` | Evidenced — either computed from the database or attested by a named person |
| `fail` | Computed, and the computation says no |
| `not_evidenced` | Nobody has shown anything. **Never** treated as a pass |
| `not_applicable` | The gate does not apply to this environment |

`go_live_verdict()` returns `NOT READY` unless every blocking gate is `pass` or
`not_applicable`. There is no partial credit and no percentage.

---

## 2. Computed and attested gates

**Computed** gates are decided by querying the database. They cannot be talked
into passing. `statutory_rates_commissioned` reads the rule sets; if a
placeholder is present the gate fails, regardless of what anybody says about
the plan to replace it.

**Attested** gates cover what the database cannot see — that a restore was
performed and the data checked afterwards, that monitoring alerts reach
somebody who is awake, that three different people signed the payroll
commissioning. These need:

- a named person and their role, not just a user id;
- a reference to where the evidence actually is;
- a date.

`attest_go_live_gate` **refuses to attest a computed gate**. A register that can
be overridden by assertion is a spreadsheet with extra steps.

Attestations are append-only. A wrong one is superseded, never edited, so the
register keeps what was believed and when it was believed.

```sql
select public.attest_go_live_gate(
  'backup_restore_drill',
  'Name Surname', 'Head of Infrastructure',
  'docs/BACKUP_RESTORE_DRILL.md, drill of 2026-08-04, RPO 11 min, RTO 38 min');
```

The evidence reference must be at least eight characters. A low bar that still
rejects the reflex answer of "yes".

---

## 3. Where the project stands

Last computed against the **development** database. Development is not
production and several gates read differently there — `no_test_data_in_production`
is `not_applicable` here precisely because this environment is supposed to be
full of fiction.

| | Count |
|---|---|
| Blocking gates | 20 |
| Passing | 6 |
| Failing | 1 |
| No evidence | 13 |
| **Verdict** | **NOT READY** |

Of the outstanding gates, **2 are engineering's** and **12 need people, access
or authority that no amount of code supplies**. That ratio is the single most
useful number in this document.

### Passing

| Gate | How |
|---|---|
| `rls_forced_everywhere` | Computed — 280 tables, all with RLS enabled *and* forced |
| `no_client_structural_privileges` | Computed — no TRUNCATE, TRIGGER or REFERENCES held by `anon` or `authenticated` |
| `jobs_reachable` | Computed — all 18 job functions executable by the worker, none by a browser |
| `no_public_buckets` | Computed — both buckets private |
| `statutory_rates_commissioned` | Computed — no non-test rule set carries a placeholder |
| `no_test_data_in_production` | Not applicable in development |

### Failing

| Gate | Why |
|---|---|
| `travel_rates_commissioned` | Per diem rates still carry placeholder sources. Correct: they have not been authorised, and the expense gate blocks on them |

### Outstanding, engineering

| Gate | What is needed |
|---|---|
| `schema_migrations_replay` | Evidence exists — all 101 migrations replay into an empty database with zero drift across nine inventories (`node scripts/rehearse-migrations.mjs`). Left unattested deliberately: attesting on somebody's behalf is the thing this register exists to prevent |
| `load_tested_at_target_volume` | Not done. Needs measurement at the volumes the group actually expects, with thresholds declared in advance so the result is capable of failing |

### Outstanding, everybody else

`parallel_payroll_reconciled`, `payroll_signed_off`, `staging_environment`,
`backup_restore_drill`, `monitoring_and_alerting`,
`secrets_rotated_for_production`, `uat_signed_off`,
`security_review_completed`, `data_protection_assessment`,
`retention_policy_agreed`, `support_and_escalation`.

None of these is a coding task. Several cannot even begin until a staging
project and production credentials exist.

---

## 4. The gate that is easiest to fake

`backup_restore_drill`, and it is worth naming why.

"Automated backups are enabled" is a configuration setting. It says nothing
about whether the backup can be restored, how long the restore takes, or
whether the restored data is intact. A backup nobody has ever restored is a
hypothesis, and the day it is tested for the first time is the worst possible
day to discover it was wrong.

The drill must record the restore point used, how long the restore took, and
what was checked afterwards. The timing is the number that matters: it is the
answer to "how long will payroll be down", and it is the only thing anybody
will ask.

---

## 5. Reading the register in the application

The register is readable by any signed-in user, deliberately. What is *not* yet
done is exactly the thing that should not be discoverable only by the person
who benefits from it being overlooked.

Attesting requires `settings.manage`.
