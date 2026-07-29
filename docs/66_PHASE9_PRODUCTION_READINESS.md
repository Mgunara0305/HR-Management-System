# Phase 9 — Production Readiness Report

**Status:** engineering complete; **not cleared for production** — 17 blockers
remain, all of them configuration and none of them code
**Date:** 29 July 2026
**Migrations:** `20260728000082` – `20260728000084`
**Tests:** 634 pgTAP assertions (28 suites), 110 unit tests, 329 live HTTP
checks, 84/84 migration replay, 13/13 accessibility checks

---

## 1. The finding that mattered most

**The migrations did not replay from nothing.**

Every phase up to this one was verified against the development database — a
database built incrementally over nine phases, with corrective migrations
applied on top of state that already existed. Nothing had ever answered the
question a first deployment asks: *can this schema be built from an empty
database?*

It could not. Replaying all 81 migrations into a fresh database produced **11
failures**, all cascading from one root cause: migration 40 creates `skills`
and `employee_skills`, which migration 14 had already created with a simpler
shape. During Phase 5 those Phase 2 tables were dropped by hand before
migration 40 ran, so it worked on the development database and would have
failed on the first real deployment.

The cascade is the part worth stating plainly. Migration 40 also creates the
training, succession and role-requirement tables, so its failure took down ten
later migrations — including **migration 79, which revokes `assets.read` from
every role**. A fresh deployment would therefore have produced a database that
was simultaneously broken (20 tables missing, 134 policies missing, 12
permissions missing) *and less secure than the one every test had passed
against*.

Fixed in migration 40 by dropping the superseded Phase 2 tables explicitly,
guarded on the Phase 2 `proficiency` column so it can only ever remove the old
shape. `scripts/rehearse-migrations.mjs` now replays all 84 migrations into a
throwaway database and reconciles nine inventories against development:

| Inventory | Result |
|---|---|
| Tables | identical (263) |
| Columns | identical (3,501) |
| Policies | identical (522) |
| Functions | identical (194) |
| Triggers | identical (227) |
| RLS-enabled tables | identical (263) |
| Permissions | identical (114) |
| Roles | identical (20) |
| Role-permission grants | identical (666) |

A useful side effect: the rehearsal database reaches the same 263 RLS-enabled
tables **without Supabase's `rls_auto_enable` platform function existing at
all**, which proves our own migrations enable row level security rather than a
platform safety net quietly covering for them.

---

## 2. Security audit

pgTAP suite 28 asks whole-database questions rather than feature questions, and
is written so a table added later is covered automatically.

Two systemic findings, fixed in migration 82:

**`anon` and `authenticated` held TRUNCATE, TRIGGER and REFERENCES on 133
tables.** Supabase grants these by default; migrations that revoked and
re-granted DML closed the read and write paths and left these behind. TRUNCATE
is the one that matters, because **row level security does not restrict
TRUNCATE** — every policy in this system could be perfect and a role holding it
could still empty the table. Not reachable through PostgREST today, which is
why nothing had gone wrong, but "not currently reachable" is not a control.

**132 tables had row level security enabled but not FORCED**, so the table
owner was exempt from every policy. `postgres` holds BYPASSRLS here so it was
exempt regardless — which is exactly why the gap was invisible — but half the
schema was stating a weaker guarantee than the other half.

Confirmed clean, and now asserted:

- `anon` holds **no** table privilege anywhere, and can execute nothing beyond
  the two anonymous whistleblowing entry points (which by definition serve
  somebody who is not signed in).
- Every `SECURITY DEFINER` function pins its `search_path` — the classic
  PostgreSQL privilege-escalation route.
- No AI tool and no report function is `SECURITY DEFINER`.
- The single view is `security_invoker`, so it reads as the caller rather than
  reading past every policy beneath it. Migration 82 makes that a rule.
- Nothing is granted to `PUBLIC`; no plaintext password, secret or token column
  exists; the whistleblowing access code is stored hashed.
- No secrets are committed: the three files matching secret patterns contain
  environment variable *names*, not values, and `.env*` is ignored.

---

## 3. Performance

The audit asks about indexes rather than raw speed, because timings on a
61-employee database predict nothing. Two classes of gap:

**Row level security predicates — 180 with no leading index.** This is the
expensive one in a system built this way: a policy is evaluated against every
row a query considers, so an unindexed `company_id` in a policy is paid on
every query against that table, by every user, forever — and the cost appears
in no query anybody wrote. Now zero.

**Foreign keys — 666 single-column FKs with no supporting index.** Migration 83
adds 393 of them. The other **273 are deliberately left alone**: they are actor
columns (`created_by`, `approved_by`, `decided_by`), written once and
essentially never used as a filter or join key. An index on each would be paid
on every insert and update across the whole schema to speed up a query nobody
runs. Indexing everything an audit tool lists is how a database ends up slower
than it started.

Measured timings sit at 220–400 ms, but that figure is dominated by the network
round trip to the hosted database, not by query work. It is recorded for
completeness, not offered as evidence of scale behaviour. **Load testing at
realistic data volumes has not been done** and is listed as outstanding.

---

## 4. Accessibility

13/13 document-level checks and all 12 audited routes clean, after two fixes:
`/policies` skipped from `h1` to `h3`, and the audit tool itself was wrong
twice — it read only literal markup, so it reported a missing heading on any
page whose body arrived through React's streaming payload.

Every input is labelled, every button has an accessible name, tables use `<th>`,
the document declares a language, and there is one `<h1>` and a labelled
navigation landmark per page.

**Colour contrast is now checked** by `scripts/contrast-audit.mjs`, added after
the Phase 9 restyle introduced a brand palette. It converts the oklch source
values to sRGB and computes WCAG 2.1 ratios for the pairs a user actually
reads, in both themes. All pass AA; three light-theme pairs were passing by
hundredths and have been given real margin.

Worth recording that the audit's first version was wrong in the direction that
matters: it applied WCAG's 3:1 non-text rule to background surfaces, and
reported four failures against a design that was fine. That rule governs the
boundary of a UI component, not whether a card is a slightly different grey
from the page. Surface separation is now reported as a figure rather than
asserted as a threshold.

**Still not checked, and not claimed:** focus order, focus
visibility, keyboard traps, live-region announcements, and anything that only
exists after hydration. Those need a real browser, and the in-app browser could
not hydrate any page in this environment. Claiming a WCAG pass on the strength
of HTML inspection would be worse than not checking, because it would let a
real problem through under a green tick.

---

## 5. Go-live gate

`app.production_readiness()` computes the list of things that must be true
before anyone is paid by this system. It lives in the database rather than in a
document, because documents are read once, at the wrong time, by somebody who
is not the person deploying.

**It currently returns 17 blockers and 2 warnings.**

| Severity | Area | Finding |
|---|---|---|
| Blocker × 3 | Payroll | PAYE, levy and social security rule sets carry `PLACEHOLDER` sources |
| Blocker × 5 | Expenses | Three per diem and two mileage rates carry `PLACEHOLDER` sources |
| Blocker × 9 | Access | Nine seeded development accounts sharing a known password |
| Warning × 2 | Payroll | Baobab Logistics and Mopani Foods have no payroll group |

The nine development accounts were not on my list before the gate found them —
which is the argument for computing the list rather than writing it.

One warning I wrote was wrong and has been corrected: I flagged statutory rule
sets as "not assigned to any company", implying they would not apply. The
engine treats an unassigned rule set as *applying to everyone in scope*, which
is the normal case for a statutory rate. The check now flags what actually
prevents a rule applying — inactivity or an expired effective window.

---

## 6. What I could not do

Four Phase 9 items need infrastructure access or authorisation I do not have,
and one of them I should not do on my own initiative regardless.

| Item | Why not | Where it is covered |
|---|---|---|
| Backup restore test | Needs Supabase project backup access and a restore target | Runbook §4 |
| User acceptance testing | Needs the actual HR team | Runbook §6 |
| Staging deployment | Needs staging credentials | Runbook §2 |
| Production deployment | Outward-facing and irreversible; needs explicit authorisation, not inference | Runbook §3 |
| Monitoring and alerting | Needs the hosting and alerting accounts | Runbook §5 |

`docs/67_GO_LIVE_RUNBOOK.md` sets out each of these as steps someone with the
access can execute and verify.

---

## 7. Verification totals

| Layer | Result |
|---|---|
| pgTAP, 28 suites | 634/634 |
| Unit tests | 110/110 |
| Live HTTP checks, 10 harnesses | 329/329 |
| Migration replay from empty | 84/84 applied, 0 drift across 9 inventories |
| Accessibility | 13/13 checks, 12/12 routes |
| Typecheck, lint, production build | clean |

Suites 1–27 were re-run after migrations 82–84, which changed privileges on
every table in the database. Nothing regressed.

---

## 8. Outstanding

- **17 go-live blockers** above. All configuration; none require code.
- **Load testing at realistic volumes** has not been done. The index coverage
  is now right, but that is a prediction, not a measurement.
- **R-030**: the assistant console's client-side interaction remains unverified
  in a real browser.
- Report scheduling computes and notifies but does not attach a rendered file;
  Excel and PDF export are declared per report but only CSV is implemented.
- Role dashboards do not yet show metric definitions (carried from Phase 8).
