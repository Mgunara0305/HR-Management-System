# Scheduled jobs

Fifteen background jobs, declared to the host in [vercel.json](../vercel.json)
and dispatched by [`/api/jobs/[job]`](../src/app/api/jobs/[job]/route.ts).

```bash
node scripts/verify-live-exports.mjs
```

Ten of that harness's checks cover this endpoint and its configuration.

---

## 1. Not one of these would have run

Three faults, found while preparing the first deployment. Each is sufficient on
its own to stop every scheduled job in the system, and none of them would have
shown up as a failure.

**There was no `vercel.json`.** Nothing was scheduled. The endpoint was correct,
tested and unreachable, because nobody had told the platform to call it.

**The route exported `POST` only.** Vercel Cron issues a **GET**, and that is not
configurable. Every invocation would have been answered `405`.

**The secret was read from the wrong header.** Vercel sends
`Authorization: Bearer $CRON_SECRET`; the route read `x-cron-secret`. Even with
the verb fixed, every call would have been refused.

This is the third time this system has failed in this direction, and the shape
is always the same: **the jobs work perfectly when called the way the tests call
them, and the scheduler cannot call them that way.** The earlier two were the
proxy answering `/api/jobs/` with a redirect, and seven job functions that
`service_role` had no `EXECUTE` on. All three were invisible to a test suite
that authenticated as the owner and used its own calling convention.

The checks now assert the platform's contract rather than the project's:
GET with a Bearer token must work, a wrong token must be refused, and refusal
must be a `401` rather than a redirect.

That last one matters more than it looks. **Vercel does not follow redirects and
treats a 3xx as a completed job.** A cron hitting a login redirect reports
success forever while doing nothing — which is exactly what the proxy fault
would have produced.

---

## 2. The contract

| | |
|---|---|
| Method | `GET` |
| Credential | `Authorization: Bearer $CRON_SECRET` |
| Target | the **production** deployment URL, never a preview |
| Retries | none — a failed invocation is simply lost |
| Redirects | not followed; a 3xx counts as success |
| Delivery | best effort — a run may be skipped, or delivered twice |
| Timezone | always UTC |

`POST` with `x-cron-secret` is still accepted, for the test harnesses and for
any external scheduler. The secret is compared in constant time.

Two consequences worth stating plainly:

**Cron fires against production only.** A staging project deployed as a preview
gets no cron invocations at all. Staging must be deployed with `--prod` — to its
own project, which is why [STAGING_ENVIRONMENT.md](STAGING_ENVIRONMENT.md)
insists on that separation.

**Delivery is unreliable by design**, so the `job_runs` ledger is load-bearing
rather than a nicety. Every job records an idempotency key per logical period
and a completed period short-circuits, so a duplicate delivery does not accrue
leave twice. The three drain jobs opt out of that deduplication deliberately —
a sweep that timed out halfway must be able to run again immediately.

---

## 3. The schedules

UTC, as the platform requires. Zimbabwe is UTC+2, so the local time is two hours
later. Overnight work runs before the working day; reminders land at the start
of it. They are staggered a few minutes apart so fifteen functions do not start
at once.

| Job | UTC | Harare | |
|---|---|---|---|
| `leave-accrual` | `0 1 1 * *` | 03:00, 1st | Previous calendar month |
| `carry-forward-expiry` | `10 1 * * *` | 03:10 | |
| `detect-absences` | `30 1 * * *` | 03:30 | Yesterday |
| `finalise-attendance` | `0 2 * * *` | 04:00 | Two days back |
| `expire-sanctions` | `20 2 * * *` | 04:20 | |
| `retention-sweep` | `40 2 * * *` | 04:40 | Approved runs only |
| `expire-exports` | `0 3 * * *` | 05:00 | Deletes expired bytes |
| `onboarding-reminders` | `0 5 * * *` | 07:00 | |
| `probation-reminders` | `10 5 * * *` | 07:10 | |
| `certificate-expiry` | `20 5 * * *` | 07:20 | |
| `performance-reminders` | `30 5 * * *` | 07:30 | |
| `safety-reminders` | `40 5 * * *` | 07:40 | |
| `relations-reminders` | `50 5 * * *` | 07:50 | |
| `report-schedules` | `0 6 * * *` | 08:00 | |
| `report-exports` | `15 6 * * *` | 08:15 | See below |

`retention-sweep` never decides what to delete. It carries out runs a second
person has already approved, and re-checks every exemption first, so a hold
placed after the approval still wins.

---

## 4. Every schedule is daily, and one of them should not be

**A Hobby account rejects any expression that would run more than once a day —
at deploy time, failing the whole deployment, not just the job.** Every schedule
above is therefore daily or monthly, so the configuration deploys on any plan.

For thirteen of them that is the right frequency anyway. For `report-exports` it
is not.

**Nothing processes an export except that cron.** There is no inline trigger: a
user clicks export, a row goes into `report_export_jobs`, and it sits there until
the worker runs. At one run a day, an export requested at 09:00 is delivered the
following morning.

That is a functional limitation, not a latency detail, and it is the reason to
put staging and production on **Pro**. On Pro, change the one line:

```json
{ "path": "/api/jobs/report-exports", "schedule": "*/10 * * * *" }
```

`expire-exports` is worth moving to hourly at the same time, so artefacts past
their expiry are not readable for most of a day. Both are drain jobs and are
safe to run often: `skip locked` stops two workers claiming the same job, and an
already-swept artefact is simply not selected again.

Hobby also has no timing precision — `0 1 * * *` fires anywhere in the 01:00
hour. Nothing here is sensitive to that.

---

## 5. Verifying it

The harness checks the platform's contract, not the project's convenience:

- a GET with a Bearer secret is accepted and returns a job result
- a wrong secret and no secret are both refused with `401`
- refusal is not a redirect
- an unknown job name is a `404`
- every path in `vercel.json` resolves to a job the route knows
- every job the route knows has a schedule
- no schedule would fail a Hobby deployment

The last three read `vercel.json` and the route source directly. **They do not
call the endpoints**, and that is deliberate: the first version of this check
called all fifteen with a valid secret to see which returned `404`, which does
not test routing — it runs the jobs. It accrued July's leave for fifty-one
employees against the development database and broke five assertions in the
accrual suite, which is how it was noticed.

A probe that mutates the database to answer a question about configuration is
asking the question in the wrong place.

After the first deployment, confirm from **Settings → Cron Jobs** that fifteen
are listed, and check one invocation's log. A `200` with a job result is
success; a `3xx` is the silent failure described above.
