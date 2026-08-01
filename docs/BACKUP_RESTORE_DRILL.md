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
