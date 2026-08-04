# Project status

Last updated at the end of the Release Candidate Hardening workstream.

**Engineering: complete. Production readiness: not established.**

Those are different sentences and the gap between them is the whole of this
document.

---

## Where it actually stands

```bash
node scripts/run-sql.mjs supabase/checks/go-live.sql
```

**NOT READY.** 20 blocking gates: 6 pass, 1 fails, 13 have no evidence. Of the
outstanding, **2 are engineering's and 12 need people, access or authority that
no amount of code supplies.**

That ratio is the most useful number here. The code is not what is holding this
up.

---

## What exists

| | |
|---|---|
| Migrations | 110, replaying into an empty database with zero drift across nine inventories |
| Tables | 285, all with RLS enabled **and forced** |
| Policies | 556 |
| Roles / permissions | 20 roles, 114 permissions, 666 grants |
| pgTAP | 709 assertions across 30 suites |
| Unit tests | 124 |
| Live harnesses | 11, 399 checks over HTTP, plus 148 browser hydration checks |
| Dependencies | 0 advisories at any severity |

Nine development phases, then a payroll commissioning apparatus, then this
release-candidate workstream.

---

## The nine phases

All complete and regression-tested: foundation and identity; core HR; leave and
attendance; payroll; talent; employee relations; supporting operations;
intelligence and analytics; production readiness.

## Payroll commissioning

Complete as apparatus, **operationally blocked** as intended. The engine is
finished; it will not finalise a run against an uncommissioned statutory rate,
and that is enforced by triggers rather than by policy. Seventeen blockers
remain, all of them requiring authorised figures, official documents, real
approvers and an independent parallel run.

Nothing here should be interpreted as payroll being ready. It is deliberately
not.

## Release candidate workstream

| Section | State |
|---|---|
| 1 — Report exports | Done |
| 2 — Scheduled delivery | Done |
| 3 — Candidate retention | Done |
| 4 — R-030 browser hydration | Done — 148 checks, 8 roles, real Chromium |
| 5 — Load testing (R-035) | Done — 16 of 16 within budget at 10,000 employees |
| 6 — Staging environment | **Done** — deployed at ihrms-staging.vercel.app, 13/13 database and 14/14 deployment checks, 15 crons registered |
| 7 — Staging UAT data | Done — 20 accounts across all 20 roles, fiction fenced |
| 8 — Backup restore drill | **Blocked** — runbook written, drill not performed |
| 9 — Monitoring | **Blocked** — signals specified, nothing configured |
| 10 — UAT scripts | Done — 20 roles, 440 generated denial tests |
| 11 — Security review | Done — 18 areas, one open finding |
| 12 — Go-live register | Done |
| 13 — Release candidate tag | Done — v1.0.0-rc.1, register verdict in the annotation |
| 14 — Documents | Done |

---

## What was found

Twelve defects during the release-candidate work, nine of them pre-existing
and all of them would have reached production. Full account in
[RELEASE_NOTES.md](docs/RELEASE_NOTES.md); the two that matter most:

**No scheduled job in this system could ever have run** — five independent
faults, each sufficient alone, and every test suite passed throughout because
they all called the functions as the owner, over the project's own calling
convention rather than the platform's.

**Twenty-nine `SECURITY DEFINER` functions were callable with the public
browser key**, including payroll calculation and salary changes.

Both were the same underlying mistake in different directions: `revoke ... from
public` removes the grant from every role, and `revoke ... from authenticated`
removes nothing while PUBLIC still holds it. Each now has a migration
self-check and an assertion in the security review.

---

## What is not done

**Engineering, 1 item**

- Attest the migration replay. Evidence exists and is reproducible; left
  unattested because attesting on somebody's behalf is what the register exists
  to prevent.

No code work remains. Every `for all` write policy is off the read path, and
all sixteen load-tested operations are within budget at 10,000 employees.

**Everybody else, 12 items**

Parallel payroll reconciliation, payroll sign-off, staging, backup drill,
monitoring, secret rotation, UAT, security review acceptance, data protection
assessment, retention schedule, support and escalation, training.

Several cannot begin until a staging project and production credentials exist.

---

## Reading this repository

| Start here | For |
|---|---|
| [GO_LIVE_READINESS.md](docs/GO_LIVE_READINESS.md) | Whether it can ship |
| [RELEASE_NOTES.md](docs/RELEASE_NOTES.md) | What changed and what broke |
| [SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) | 18 areas, computed |
| [LOAD_TEST_RESULTS.md](docs/LOAD_TEST_RESULTS.md) | Performance at 1k/5k/10k |
| [UAT_SCRIPTS.md](docs/UAT_SCRIPTS.md) | Acceptance testing |
| [PAYROLL_COMMISSIONING_CHECKLIST.md](docs/PAYROLL_COMMISSIONING_CHECKLIST.md) | Why payroll is blocked |
| [STAGING_COMMISSIONING_GUIDE.md](docs/STAGING_COMMISSIONING_GUIDE.md) | Standing up staging |
| [SCHEDULED_JOBS.md](docs/SCHEDULED_JOBS.md) | The fifteen crons, and why none of them ran |
| [SUPPORT_AND_ESCALATION.md](docs/SUPPORT_AND_ESCALATION.md) | Who is called at 03:00 |

---

## The honest summary

The software is built, tested and hardened. It has never run against real
statutory rates, real employees, a staging environment, a restored backup or a
monitoring system, and nobody has yet accepted it.

Engineering completion is one gate out of twenty, and it is not the one that
pays people correctly.
