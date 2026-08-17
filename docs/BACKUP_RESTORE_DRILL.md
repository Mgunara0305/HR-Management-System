# Backup and restore drill

**Do not claim backup readiness because automated backups are enabled.**

Backups being switched on is a configuration setting. It says nothing about
whether the backup can be restored, how long that takes, or whether the restored
data is intact. A backup nobody has ever restored is a hypothesis, and the first
day you test it will be the worst possible day to find out you were wrong.

This document is the procedure and the record. The
`backup_restore_drill` gate in the go-live register stays `not_evidenced` until
the record at the bottom is filled in and attested.

---

## 1. The number that matters

Not "do we have backups". **How long until payroll is running again.**

That is the question that will be asked, by someone senior, at the worst
possible moment. Two figures answer it:

| | |
|---|---|
| **RPO** — recovery point objective | How much data you lose. The gap between the last recoverable moment and the failure. |
| **RTO** — recovery time objective | How long you are down. From the decision to restore to the system being usable. |

Both must be **measured in the drill**, not estimated. An estimate of RTO is
always shorter than the real thing, because it omits the twenty minutes spent
finding who has the credentials.

Agree the targets before drilling, so the result can fail:

| Target | Value | Agreed by | Date |
|---|---|---|---|
| Maximum acceptable RPO | | | |
| Maximum acceptable RTO | | | |

### What the current configuration gives you, whether or not a target is agreed

Measured 2026-08-17 by `node scripts/check-backups.mjs`, against the Supabase
Management API. Two of its six checks fail.

| | |
|---|---|
| Point-in-time recovery | **Disabled** |
| Physical backups | Daily, ~05:55–06:00 UTC, WAL-G |
| Retention | 7 days (oldest 7.4 days back) |
| Newest backup | 8.5h old — within cadence |
| All backups completed | Yes, 7 of 7 |
| **Widest gap in the series** | **48h** — no backup on 2026-08-11 |

Two separate problems, and they compound.

**PITR is off, so the recovery point is structural.** Whatever the cadence, the
best achievable recovery point is the last nightly backup. An RPO under 24
hours is not something better operations can reach from here; it needs the
setting turned on.

**And the cadence is not guaranteed.** Seven backups in a seven-day window
looks like seven days of coverage. It is not, if two of them are 48 hours
apart. **The measured worst case is 48 hours, not the 24 the schedule
implies** — and nothing detected the miss. A person found it by reading the
list by hand while investigating something else.

### What 24 to 48 hours of loss actually is

Not an abstraction. Per lost day, at production scale:

- **One attendance record per active employee per working day.** This is the
  one that hurts. Attendance feeds payroll, nobody can reconstruct it from
  memory, and the clock-in data has already left the biometric device.
- Every leave request raised, approved or rejected that day — including
  approvals people have already acted on and gone home for.
- Expense claims, helpdesk tickets, disciplinary and grievance case notes,
  document uploads, and the audit trail of all of it.

The audit log is worth separating out. Losing a day of `audit_logs` does not
just lose records; it loses the *evidence* of who changed what, which is the
thing a labour officer or an auditor asks for. It cannot be reconstructed at
all, because reconstructing it is precisely what it exists to prevent.

### The decision this needs

Enabling PITR is a paid-tier setting on the Supabase project, not an
engineering change, so it is not something this repository can do:

| Option | RPO | Who decides |
|---|---|---|
| Leave as is | Up to 48h measured | — |
| Fix the cadence gap only | Up to 24h | Supabase support / operations |
| Enable PITR | Minutes | **Requires a plan change and a budget owner** |

Recommendation: **enable PITR before production payroll runs.** A payroll cycle
is the point at which "we lost a day" stops being an inconvenience and starts
being a group of people not paid the right amount. But the cost sits with the
business, and no RPO target has been agreed to weigh it against — which is why
the two rows above this section are still empty. They are the first thing to
fill in.

---

## 2. What must be restored

A database restore alone does not bring this system back. All four:

1. **The database** — schema, data, roles, RLS policies, functions.
2. **Storage** — the `employee-documents` bucket. Payslips, contracts, medical
   certificates and disciplinary evidence live there, and a database restore
   without them leaves rows pointing at files that no longer exist.
3. **Auth** — `auth.users`. Without it nobody can sign in to a perfectly
   restored database.
4. **Secrets and configuration** — environment variables, the cron secret, the
   service-role key. These are not in the backup by design; they must be
   recoverable from wherever they are held.

A drill that restores only the first is not a drill.

---

## 3. Procedure

Run against a **scratch project**, never against production and never against
staging while staging is in use for anything else.

### Before

- [ ] Note the restore point you intend to use, and why.
- [ ] Record the wall-clock time you begin. This is when RTO starts.
- [ ] Have the credentials to hand — or deliberately do not, to measure how
      long finding them takes. The second is more honest.

### Restore

- [ ] Provision a new Supabase project.
- [ ] Restore the database from the chosen point.
- [ ] Restore the storage bucket contents.
- [ ] Restore or recreate `auth.users`.
- [ ] Apply the environment configuration.

### Verify — the part that is usually skipped

A restore that completes is not a restore that worked.

- [ ] Row counts on the ten largest tables match the source within the expected
      RPO window.
- [ ] `node scripts/rehearse-migrations.mjs` reconciles: tables, columns,
      policies, functions, triggers, RLS, permissions, roles, role permissions.
      Nine inventories, zero drift.
- [ ] `node scripts/run-pgtap.mjs supabase/tests` passes. This is the strongest
      single check — it exercises RLS across every role, and a restore that
      dropped policies would pass a row count and fail here.
- [ ] `node scripts/security-review.mjs` reports no critical or high finding.
      **A restore can silently reset grants**, which is precisely the class of
      defect this project found three times.
- [ ] Sign in as a seeded user of each of: employee, line manager, HR, payroll.
- [ ] Open one document from storage and confirm the bytes are there, not just
      the row.
- [ ] Open a payslip and confirm the figures match the source.
- [ ] Confirm `select public.go_live_verdict()` runs.

### After

- [ ] Record the wall-clock time the system was usable. RTO ends here.
- [ ] Compute the actual RPO from the restore point.
- [ ] **Destroy the scratch project.** It holds a full copy of everything.
- [ ] Confirm destruction, and record who confirmed it.

---

## 4. Drill record

Complete one of these per drill. Keep the old ones; a drill that got slower is
information.

| Field | Value |
|---|---|
| Drill date | |
| Performed by (name, role) | |
| Observed by | |
| Source project | |
| Restore point used | |
| **RTO measured** | |
| **RPO measured** | |
| Database restored | Yes / No |
| Storage restored | Yes / No |
| Auth restored | Yes / No |
| Secrets recovered | Yes / No — and from where |
| pgTAP result | passed / failed |
| Migration reconciliation | drifted / identical |
| Security review | criticals / highs |
| Scratch project destroyed on | by |

### What went wrong

The most valuable section. A drill where nothing went wrong was probably not
measured honestly.

| Problem | Time lost | Fix |
|---|---|---|
| | | |

### Verdict

- [ ] RTO within the agreed target
- [ ] RPO within the agreed target
- [ ] All four components restored
- [ ] All verification steps passed

```sql
select public.attest_go_live_gate(
  'backup_restore_drill',
  '<name>', '<role>',
  'docs/BACKUP_RESTORE_DRILL.md drill of <date>, RPO <n>, RTO <n>');
```

---

## 5. How often

Before go-live, and then **every quarter**, and after any change to the backup
configuration. A restore procedure decays: people leave, credentials rotate,
the storage layout changes. The drill is how you find that out on a Tuesday
rather than during an outage.

---

## 6. Drill of 2026-08-17 — logical restore path

Run with `node scripts/backup-restore-drill.mjs` against the development
project (`IHRMS Development`, eu-west-1, PostgreSQL 17.6.1).

**This is half the drill.** It measures whether the data is restorable and
complete, and exercises the fallback route — rebuild from migrations, reload
the data — if Supabase's own restore is unavailable. It does **not** restore a
Supabase physical backup into a fresh project, which is the half that measures
true RTO because it includes the human steps. See §7.

### Backup configuration, as found

Read from the Supabase Management API, not from the dashboard by eye.

| | |
|---|---|
| Point-in-time recovery | **Disabled** |
| Physical backups (WAL-G) | Enabled |
| Retention window | 7 days |
| Backups held | 7, all `COMPLETED` |
| Newest at time of reading | 4.2 hours old |
| Observed cadence | 24h — **except one 48h gap** |

**Worst-case RPO is therefore about 24 hours, and was 48 hours at least once.**
With PITR disabled there is no finer recovery point than the last nightly
backup. For a system holding leave requests, attendance and approvals, that is
up to a day of HR transactions lost, and the gap shows the schedule is not
guaranteed. Enabling PITR is the single highest-value change available here and
it is a paid-tier setting, not an engineering task.

### Measured

| Phase | Elapsed |
|---|---|
| Export all application data | 15.6s |
| Rebuild empty database, replay 110 migrations | 42.4s |
| Load the data back | 156.5s |
| Reconcile against source | 10.4s |
| **Total** | **224.9s (3m 45s)** |

Scale: 285 tables, 181 populated, 3,617 rows. This is development data. The
load phase is row-volume dependent and will grow; the other three are roughly
fixed. Re-measure at production volume before quoting an RTO to anybody.

### Verified

- Row counts match the source on **all 181 populated tables**
- 285 tables restored against 285 in source
- **916 row-level-security policies** restored against 916
- 243 functions restored against 243 — *after the fix below; 242 on the first run*
- 1 event trigger restored against 1 — *a check added because of that finding*
- Row level security is on for **every** restored table

That last one is not a formality. A restore that brings the rows back without
the policies is a data breach rather than a recovery.

### What went wrong, and what it teaches

Recorded because a drill where nothing went wrong was not measured honestly.
Every one of these would have derailed a real restore attempted under pressure.

| Problem | Why | Fix |
|---|---|---|
| Duplicate keys on catalogue tables | Migrations *seed* reference data, so a freshly migrated database is not empty. Loading on top produced doubles — `role_permissions` reached 1,332 against a source of 666 | Truncate every target before loading |
| A third of tables ended empty | Truncating table-by-table with `CASCADE` follows foreign keys and wiped rows already loaded | One `TRUNCATE` naming all tables, before any load |
| `shift_templates` rejected every row | It has a generated column; offering a value is an error, not a no-op | Skip generated and identity-always columns |
| `system_settings` rejected every row | A `json` column holding the scalar `"USD"` was sent as raw `USD`, which is not valid json | Encode every non-null json value, scalars included |
| One failure looked like two hundred | The first bad insert aborted the transaction; everything after it failed with 25P02 | A savepoint per table |
| Connection dropped mid-run, twice | The connection string points at Supabase's **session pooler**, which drops long sessions. 285 sequential queries did not survive it | Batch the reads and the counts; reconnect and retry on reset. Export went from 77s to 15.6s as a side effect |

### The one finding that is not about the harness — R-040

**`public.rls_auto_enable` exists in the live database and in no migration.**

It is a `SECURITY DEFINER` event-trigger function, bound to an enabled event
trigger named `ensure_rls` on `ddl_command_end`, which automatically enables
row level security on any table created in `public`.

A database rebuilt from this repository does not have it. R-033 was closed on
the basis that migration 82 forces RLS on all *existing* tables; this trigger
is the standing guard for *future* ones. Rebuild from migrations and the guard
is silently absent — the next table created without an explicit
`enable row level security` would be readable by anyone.

This is exactly the class of thing a restore drill exists to surface, and it
was invisible to every other check in the project because every other check
runs against the live database, where the trigger is present.

Tracked as **R-040**, and **fixed the same day** in migration 111 once the
decision was taken — it is a change to RLS infrastructure, so it was not
applied unasked.

Three things about the fix are deliberate:

- **The body is reproduced byte for byte**, not improved. A better version here
  would leave the rebuilt database still differing from the running one, only
  in a way nobody had written down.
- **It is numbered 111, not 001.** Creating the trigger before the other
  migrations would enable RLS at `create table` time rather than where each of
  a hundred migrations says to — a silent rewrite of the whole set to patch a
  drift. At 111 it guards every table created from here on, which is the job.
- **The trigger creation is guarded** by an existence check, because it has to
  apply cleanly to the development database, which already has it.

Verified three ways, because "the migration ran" is not evidence that the guard
works:

| | |
|---|---|
| The drill | 243/243 functions, 1/1 event triggers |
| pgTAP suite 31 | 11 assertions — and the last one creates a table *without* asking for RLS and checks that something else did |
| A rebuilt database | `relrowsecurity = true` on a new public table, where the identical probe returned `false` before |

### The drill did not check event triggers at all

Worth separating from the finding itself. This was caught only because the
*function* was missing too. Event triggers are database-scoped and belong to no
schema, so the inventory — which counted tables, policies and functions by
schema — could not see them. **Had the function existed and the trigger not,
this drill would have reported a clean restore of a database with no RLS guard
on new tables.**

The inventory now counts event triggers, excluding Supabase's own
`supabase_admin`-owned platform triggers, and names any that are missing.

### Verdict

- [ ] RTO within the agreed target — *no target has been agreed; see §1*
- [ ] RPO within the agreed target — *no target agreed. Measured worst case is
      ~24h, observed 48h once*
- [x] Data restorable and complete by the logical path
- [ ] All four components restored — *database only; see §7*

The `backup_restore_drill` gate stays `not_evidenced`. This drill is real
evidence for one half of it and must not be read as more than that.

---

## 7. What still needs a person

None of this is blocked by engineering.

1. **Agree the RPO and RTO targets**, so a drill can fail. §1 has been empty
   since this document was written.
2. **Decide on PITR.** Disabled today; worst-case RPO is a day of HR data.
3. **Restore a physical backup into a scratch project**, with the clock
   running from the decision to restore. This is the RTO measurement, and it
   needs the Supabase dashboard, a spare project and somebody's authority — a
   script must not overwrite a live project to find out.
4. **Restore the other three components** — storage objects, auth users and
   environment configuration. This drill covers the database only.
5. **Attest the gate** once 1–4 are done.
