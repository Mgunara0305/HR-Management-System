# Monitoring and alerting

Fifteen signals. For each: what it means, what threshold should fire, and — the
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
