# Monitoring and alerting

Sixteen signals — fifteen specified up front, and signal 16 added on
2026-08-17 after a missed backup went unnoticed. For each: what it means, what threshold should fire, and — the
part usually left out — **who is woken up and what they can actually do**.

An alert with no named recipient is not monitoring. An alert routed to an
address nobody reads is worse, because it produces a record that the system
warned somebody.

The `monitoring_and_alerting` gate in the go-live register stays
`not_evidenced` until somebody attests that these are configured *and* that a
test alert was received and acknowledged.

---

## 1. What must never appear in a log

Before any signal: the logger in `src/lib/logging.ts` redacts by key pattern —
national IDs, bank details, salary and compensation, medical, grievance,
disciplinary, passwords, tokens and secrets. The security review asserts this
on every run.

Anything shipped to a third-party monitoring service inherits that obligation.
Before enabling a log drain, confirm:

- No payroll figure, bank account or national ID reaches it.
- No grievance, disciplinary or whistleblowing content reaches it — including
  in an error message that happened to interpolate a row.
- Query text is not logged verbatim where it may carry parameters.
- The retention period on the monitoring service is shorter than, or equal to,
  the retention agreed for the data it might contain.

A monitoring service is a copy of your data in somebody else's building.

---

## 2. The signals

### Availability

| # | Signal | Fires when | Woken | They can |
|---|---|---|---|---|
| 1 | Application health | The app returns non-2xx to a health probe for 2 consecutive minutes | On-call engineer | Roll back the deployment |
| 2 | Database reachability | Connection failures for 60 seconds | On-call engineer | Check Supabase status, fail over |
| 3 | Connection pool saturation | Pooler at >85% for 5 minutes | On-call engineer | Raise the cap, find the leak |

### Correctness — the ones specific to this system

| # | Signal | Fires when | Woken | They can |
|---|---|---|---|---|
| 4 | **A scheduled job has not run** | Any job in the ledger has no successful run within its expected interval | On-call engineer | Re-trigger; check the secret and the grants |
| 5 | **A scheduled job failed** | `job_runs.status = 'failed'` | On-call engineer | Read `job_runs.error` |
| 6 | Export jobs stuck | Any `report_export_jobs` row queued >30 minutes | On-call engineer | Drain the queue manually |
| 7 | Export artefacts not sweeping | Any succeeded job past `expires_at` for >2 hours | On-call engineer | Run the sweep; the alternative is personal data outliving its window |
| 8 | Payroll run stalled | A run in `calculating` for >30 minutes | Payroll manager + engineer | Investigate before the pay date, not after |
| 9 | **Retention run skipped records** | `skipped_at_execution > 0` | HR administrator | Nothing urgent — but each one is a deletion that would have been wrong, and the pattern is worth reading |

Signal 4 deserves emphasis. Both halves of the job system were broken in this
project — the proxy answered the scheduler with a redirect, and seven functions
were not executable by the worker — and **nothing would have noticed**. A cron
runner treats a 307 as success. The only reliable detector is the ledger
itself: "when did this job last succeed."

### Security

| # | Signal | Fires when | Woken | They can |
|---|---|---|---|---|
| 10 | Repeated sign-in failure | >10 failures for one account in 15 minutes | IT administrator | Lock the account, contact the person |
| 11 | Permission-denied spike | 42501 errors rise sharply above baseline | IT administrator + engineer | Somebody is probing, or a release broke a grant |
| 12 | Role assignment changed | Any insert into `user_roles` for a role holding `roles.manage`, `payroll.approve` or `users.manage` | Group HR director | Confirm it was intended |
| 13 | Sensitive export taken | A `report_exports` row whose data category is payroll, medical or disciplinary | HR director | Confirm it was expected |

### Recoverability

| # | Signal | Fires when | Woken | They can |
|---|---|---|---|---|
| 16 | **A nightly backup was missed** | Any gap wider than 30h in the backup series, or the newest backup older than 30h | On-call engineer + operations | Raise it with Supabase; know the real recovery point before anyone needs it |

Signal 16 was added after the fact. The series had a 48-hour gap and a person
found it by hand. A count of seven backups in a seven-day window reads as seven
days of coverage right up until you need the day that is missing.

### Capacity

| # | Signal | Fires when | Woken | They can |
|---|---|---|---|---|
| 14 | Slow queries | p95 for the tracked operations exceeds the budgets in `LOAD_TEST_RESULTS.md` | Engineer | Compare against the load-test baseline |
| 15 | Storage growth | The exports bucket grows without the sweep reducing it | Engineer | Signal 7 has probably been firing and been ignored |

---

## 3. Alert hygiene

**Every alert must be actionable by the person it wakes.** Signal 8 pages the
payroll manager because they can decide whether to delay the run; paging an
engineer who cannot make that call wastes the escalation.

**Route by consequence, not by component.** Signal 12 goes to the HR director,
not to engineering, because "someone was granted payroll approval" is a
governance question.

**Silence is a state, not a success.** Signals 1–5 should have a heartbeat so
that an alerting pipeline which has itself stopped is detectable. Otherwise the
quietest week is indistinguishable from a broken monitor.

---

## 4. Configuration record

To be completed and attested before go-live.

| Field | Value |
|---|---|
| Monitoring service | |
| Log drain destination | |
| Log retention on that service | |
| Confirmed no sensitive category reaches it | Yes / No, by whom, on what date |
| Alert routing (out of hours) | |
| Escalation if the first recipient does not acknowledge | |
| Test alert sent on | |
| Test alert acknowledged by | |

```sql
select public.attest_go_live_gate(
  'monitoring_and_alerting',
  '<name>', '<role>',
  'docs/MONITORING.md configuration record completed <date>; test alert acknowledged');
```

---

## 5. What now exists in code (2026-08-17)

### The health probe — signals 1 and 2

`GET /api/health` and `GET /api/health?deep=1`.

Signals 1 and 2 were specified against a health endpoint and there was not one.
A monitor pointed at `/login` would have reported the system healthy while
every query failed, because that page renders without touching the database.

| | Liveness | Readiness |
|---|---|---|
| Path | `/api/health` | `/api/health?deep=1` |
| Proves | the process is answering | the database is answering too |
| Measured, local | 86ms | ~1.5s against the hosted dev database |
| Measured, deployed | 2.40s cold, then <100ms | 0.98s total, 461ms in the database |
| On failure | — | **HTTP 503**, not 200 with a sad body |

Deliberately thin and unauthenticated: it reports whether the system is
answering and nothing about what is in it. No counts, no versions, no
configuration. An availability probe that leaks is worse than no probe. It is
also `no-store` and `force-dynamic` — a cached health check reports the past.

The 503 matters. Most monitors alert on status code alone and will never parse
the body, so a readiness failure that returned 200 would be silent.

It is exempted from the auth proxy for the same reason the job routes are: a
monitor has no session, and answering it with a redirect to the sign-in page
would report the system as healthy no matter what state it was in. That exact
mistake had already broken every scheduled job in this project once.

### Recommended probe configuration

| | |
|---|---|
| Liveness | `/api/health` every 60s, alert after 2 consecutive failures |
| Readiness | `/api/health?deep=1` every 5 minutes |
| Timeout | 5s — the endpoint gives up on the database at 3s and says so |

Poll readiness less often than liveness. It costs a database round trip, and at
monitoring frequency the probe becomes a load source.

**Do not set the timeout below 5 seconds.** The first request to a cold
serverless function took 2.40s on the deployment, against under 100ms warm.
A 2s timeout would page somebody every time the function had been idle, and
alerts that fire for a non-problem stop being read.

### The signals check — 4–9, 12, 13, and partly 3 and 15

```bash
node scripts/check-signals.mjs          # human-readable
node scripts/check-signals.mjs --json   # for a monitor
```

Exit 0 when nothing is firing, 1 when something is, so a scheduler can run it
directly.

Fifteen signals were specified in prose above and none had an implementation.
There was no way to tell whether a threshold was computable, let alone whether
it was currently breached. Nine now are:

| # | Source | Threshold as implemented |
|---|---|---|
| 3 | `pg_stat_activity` | >85% of `max_connections` |
| 4 | `job_runs` × `vercel.json` | no success within the cron period + 25% grace |
| 5 | `job_runs` | any `failed` row |
| 6 | `report_export_jobs` | queued or running >30 min |
| 7 | `report_export_jobs` | `succeeded` with a path, >2h past `expires_at` |
| 8 | `payroll_runs` | `calculating`, `updated_at` >30 min old |
| 9 | `retention_runs` | `skipped_at_execution > 0` |
| 12 | `user_roles` × `role_permissions` | privileged role granted in 24h |
| 13 | `report_exports` | payroll, medical or disciplinary export in 24h |
| 15 | `storage.objects` | any object in the bucket past its expiry |

Three notes on how these are derived, because each was initially wrong:

**Signal 4 reads `vercel.json`, not the database.** The threshold is "within its
expected interval" and the expected interval is not stored: `scheduled_jobs`
exists, is read by the settings page, and is empty. The deployment manifest is
also the more honest source — a row saying a job runs daily would not make it
run daily. The cron parser handles only the five shapes this project uses and
**refuses anything it does not recognise**, reporting the gap as its own line
rather than guessing; a wrong period here would manufacture a false alert.

**Signal 12 resolves roles through `role_permissions`.** Not a hardcoded list
of role names. The signal is about who can approve payroll or grant roles, and
which named role carries that permission is configuration.

**Signal 15 reads `storage.objects`, not `report_export_jobs.storage_path`.**
`expire_export_artefacts` sets `status = 'expired'` and *returns* the path for
the caller to delete from Storage; it does not null the column. Counting rows
with a path reported 88 objects when the bucket held 8 — the other 80 named
objects that had already been swept. Reading the bucket makes signal 15 agree
with signal 7, which is the check that they are measuring the same thing.

Nothing in the output is row content: counts, job keys, role keys and a data
category, never a name, an amount or an employee. §1 applies to this script as
much as to a log drain, so its output is safe to ship to a monitoring service.

Not computable here: 1 and 2 (the health probe above), 10 and 11 (Supabase auth
and PostgREST logs, not the database), 14 (needs `pg_stat_statements` compared
against the budgets in `LOAD_TEST_RESULTS.md`), 16 (separate script, below).

### The backup check — signal 16

```bash
node scripts/check-backups.mjs          # human-readable
node scripts/check-backups.mjs --json   # for a monitor
```

Six checks against the Supabase Management API: backups exist, PITR state, the
newest backup is within cadence, all backups completed, no gap in the series,
retention depth. Exit 1 on any failure. The project reference is redacted, so
the output is safe to paste into a ticket.

**It is a separate script on purpose, and should stay one.** It needs
`SUPABASE_ACCESS_TOKEN`, a personal access token for the **whole Supabase
account** — it can read and change every project on it. Folding that into the
signals check would put an account-wide credential wherever that gets
scheduled, to run a check that needs to run once a day. If you do schedule it,
schedule it somewhere you would be willing to keep an account credential.

Only the gap check has ever fired against real data. The other five are
exercised by `tests/unit/backup-posture.test.ts` against synthetic series — a
stalled schedule, a merely-late backup that must *not* fire, a `FAILED` backup
occupying a slot, a shrunken retention window, and an empty series. A check
whose alarm nobody has heard is the thing §3 warns about; these have at least
been heard in a test.

#### Reading against the development database, 2026-08-17

Six ok, three firing — and the three are the environment, not defects:

- **4 — all 15 jobs stale.** Vercel crons only fire against a deployed project.
  This database was last driven by the job harness on 2026-08-04 and 08-06, so
  every job is between 268 and 316 hours past its budget. The check is
  behaving correctly; it is telling the truth about a database nothing is
  scheduling against. It will be meaningful the first time it runs against a
  deployment with the crons live.
- **7 and 15 — 8 artefacts, 0.04MB, past expiry.** A direct consequence of 4:
  `reports.expire_exports` has not run since 08-06. The two agree exactly,
  which is the point of computing them from different sources.

That the other six report `ok` is what makes the three credible — the check
discriminates rather than firing at everything.

---

## 6. Still needs a person

The signals that can be computed from this system are specified above. What
cannot be done from the codebase:

1. **Choose the monitoring service**, point it at the probe, and schedule
   `check-signals.mjs` against production. The script computes the thresholds;
   nothing currently runs it or routes its output anywhere.
2. **Name a recipient per signal.** §2 lists who *should* be woken; those are
   roles, not people. An alert routed to an address nobody reads is worse than
   no alert, because it produces a record that the system warned somebody.
3. **Send a test alert and have somebody acknowledge it.** Until that has
   happened, the pipeline is a hypothesis.
4. **Configure the heartbeat** for signals 1–5, so a stopped alerting pipeline
   is distinguishable from a quiet week.
5. **Confirm the log-drain redaction** in §1 before enabling any drain.

The `monitoring_and_alerting` gate stays `not_evidenced` until 1–5 are done.
The health endpoint and the signals check are prerequisites that were missing,
not the gate itself. A threshold that can be computed but is not scheduled, and
whose output reaches nobody, does not monitor anything.
