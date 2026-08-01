# Incident response

For the incidents this system can actually have. Generic advice is available
elsewhere; this is about payroll, personal data and a small team.

Severity and contacts live in [SUPPORT_AND_ESCALATION.md](SUPPORT_AND_ESCALATION.md).

---

## 1. First five minutes

1. **Contain**, but do not destroy. Revoke the access, take the export down,
   disable the account. Do not delete rows, do not truncate a log, do not
   "clean up" — the audit trail is append-only precisely so that it survives
   somebody's instinct to tidy.
2. **Write down the time.** Everything afterwards is measured from it.
3. **Say it out loud to one other person.** Almost every incident made worse
   was made worse by somebody working alone at speed.
4. **Do not fix and forget.** A fix with no record happens again.

---

## 2. Personal data exposed

The one with a legal clock on it.

### Establish scope from the system, not from memory

```sql
-- What left, and who took it.
select exported_by, report_code, data_category, row_count, exported_at
from public.report_exports
where exported_at > '<when>'
order by exported_at desc;

-- What was read.
select * from public.audit_entries
where created_at > '<when>' and action in ('read','export','download')
order by created_at desc;
```

### Then

1. Notify the data protection contact **within one hour**. Zimbabwe's Data
   Protection Act has notification obligations and the clock is not generous.
2. Establish the categories involved. Medical and whistleblowing are special
   category and change the obligation.
3. Decide notifiability — the data protection contact decides, not engineering.
4. If a whistleblower may be identifiable, treat it as the most serious version
   of this incident. The whole channel depends on that not happening.

---

## 3. Payroll incorrect

| When it is found | What to do |
|---|---|
| Before approval | Recalculate. Nothing has left the system. |
| Approved, not paid | Payroll authority decides: correct and re-approve, or pay and adjust. |
| Paid | Adjustment in the next period. Tell the affected people **before they notice** — a wrong payslip discovered by the employee costs far more trust than one explained first. |

Then find out how it happened. In this system the likely causes are a
statutory rate commissioned wrongly, a source import that was incomplete, or a
rounding rule that differs from the incumbent — the parallel-run apparatus
exists to catch all three before go-live, so a payroll incident is also a
question about why it did not.

**Never** bypass a commissioning gate to fix a payroll incident. That converts
one wrong payslip into a systemic liability.

---

## 4. Scheduled jobs stopped

Given the history in this project, this deserves its own section.

Both halves of the job system were broken at once and **nothing noticed** —
the proxy answered the scheduler with a redirect, which cron treats as success,
and seven functions were not executable by the worker.

```sql
-- When did each job last succeed?
select job_key, max(started_at) filter (where status = 'succeeded') as last_ok,
       max(started_at) as last_attempt
from public.job_runs group by job_key order by last_ok nulls first;
```

A `last_ok` that is null or old is the signal. Check, in order:

1. Does the endpoint return 401 without the secret and 200 with it?
2. Is `/api/jobs/` still a public path in `src/proxy.ts`?
3. Can `service_role` execute the function? `node scripts/security-review.mjs`
   asserts this.
4. Is the scheduler actually calling it?

---

## 5. Someone has more access than they should

1. Establish what they hold and since when — `user_roles` records the grant.
2. Establish what they did with it — the audit log.
3. Revoke.
4. Ask how it was granted. In this project the answer has three times been "a
   default nobody revoked" rather than "somebody granted it", so check the
   security review before assuming a person made a mistake.

---

## 6. The database is down or corrupted

[BACKUP_RESTORE_DRILL.md](BACKUP_RESTORE_DRILL.md) is the procedure. Two things
people get wrong under pressure:

- **A restore is not just the database.** Storage, auth and secrets are separate
  and a database-only restore leaves rows pointing at files that do not exist
  and nobody able to sign in.
- **Verify before declaring recovery.** Run the pgTAP suite. A restore can
  silently lose policies, and row counts will look perfect.

---

## 7. Afterwards

Within a week, written down, no blame:

| | |
|---|---|
| What happened | |
| When it started, when it was noticed | The gap is usually the real finding |
| Who was affected | |
| What we did | |
| What would have caught it earlier | |
| What we changed so it cannot recur | |

The fifth row is the only one that matters. In this project the answers have
become migration self-checks and assertions in the security review — a control
that runs is worth more than a lesson that is remembered.
