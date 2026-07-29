# Phase 8 — Reporting, Search and the Assistant: Implementation Report

**Status:** complete, verified against the hosted development database
**Date:** 29 July 2026
**Migrations:** `20260728000073` – `20260728000080`
**Tests:** 605 pgTAP assertions (26 suites), 110 unit tests, 329 live HTTP checks

---

## 1. What was built

A governed metric and report catalogue, permission-filtered global search, an
HR assistant built on a fixed tool layer, and honoured notification
preferences.

| Migration | Contents |
|---|---|
| `…073_metrics_reports` | Data categories, metric definitions carrying definition/method/caveat, report catalogue naming functions rather than SQL, saved views, schedules, append-only export audit |
| `…074_ai_tool_layer` | Five `SECURITY INVOKER` tool functions, conversations and append-only messages with provenance, refusal patterns, feedback |
| `…075_search_rls` | `global_search`, RLS and privileges for all thirteen Phase 8 tables |
| `…076_notification_categories` | Notification category catalogue with mandatory categories; `notify_user` rewritten to honour preferences |
| `…077_refusal_patterns_as_data` | Refusal regexes moved into the table; fixed an ambiguous column that broke every refusal path |
| `…078_report_functions` | Eight report functions and the metric catalogue, with self-checks that every catalogue entry names a real function and permission |
| `…079_read_scope_audit` | Narrowed `assets.read` and `training.read`; widened the assets policy so self-service still works; added a standing check |
| `…080_ai_self_category_and_guard` | A `self` data category so an employee can ask about their own record; closed a phrasing gap in the employment-decision guard |

---

## 2. A figure never travels without its definition

"23 absences" means nothing until you know whether it counts days or
occurrences, whether authorised absence is included, and over what period. So a
metric is a catalogue row carrying its `definition`, its `method`, and where
relevant a `caveat` — and the reports screen renders all three next to the
number.

The caveats are the part that matters. Turnover rate says plainly that it mixes
resignations with the end of fixed-term contracts, because a figure driven by
one means something completely different from the same figure driven by the
other. Incident count says that a rise can mean better reporting rather than
worse safety. Leave liability says it is not a cash figure.

Reports name a **function**, never stored SQL. A report definition therefore
cannot be edited into an arbitrary query against tables the editor could not
otherwise read, and migration 78 refuses to apply if any catalogue row names a
function or permission that does not exist.

---

## 3. One catalogue, different answers

Every report function is `SECURITY INVOKER`, so row level security evaluates as
the signed-in user. The same `leave_balances` report returns 32 rows to the
group HR administrator and fewer to a company-scoped HR manager, without either
of them needing a different report and without the application filtering
anything.

Search works the same way and for a sharper reason. A result list saying "3
results in Disciplinary" has already disclosed that a disciplinary case
mentioning that name exists, even if it shows nothing further. So search runs
through the same policies as every other read — a record you cannot open does
not appear and is **not counted** — and disciplinary, grievance and
whistleblowing records are absent from the search surface entirely.

---

## 4. The assistant is a router, not a model with a database connection

The safety of a conversational interface over HR data cannot rest on
instructions, because an instruction is a request and an attacker's input is
also a request. So it rests on structure instead:

1. **It cannot see what you cannot see.** Every tool is `SECURITY INVOKER`.
   Enforced by the database, not by the application.
2. **Restricted categories are absent, not filtered.** Pay, medical,
   disciplinary, grievance and whistleblowing data have `ai_accessible = false`,
   so no tool is registered against them and none appears in any tool list.
   There is nothing to coax, because there is nothing there.
3. **No tool takes an employee identifier**, so no question can be aimed at a
   named person, and no tool returns a ranking, a score or a recommendation.

The clearest demonstration is live: a **payroll officer holds `payroll.read`
and is still offered no payroll tool**. The restriction is on the assistant,
not on them — they reach pay data through the payroll module, where their own
permissions apply.

A language model can sit in front of this layer to phrase questions and answers
more naturally, and the architecture leaves room for it. **None of the safety
properties depend on it**, because a model would only ever be choosing between
the same tools the router can see. The assistant shipped here is deterministic:
it matches a question to a tool, runs it, and returns the figures with their
definitions and the tool that produced them. When it cannot match confidently
it says so and lists what it can answer, because a wrong-but-plausible HR
figure gets repeated in a meeting.

The refusal-pattern check exists as a backstop and is stored as data
(migration 77) so the rules can be reviewed and changed without a deployment —
the same argument as the statutory payroll rates.

---

## 5. A preferences screen that now does something

`notification_preferences` has existed since Phase 1 and the profile screen
wrote to it, but nothing ever read it: `notify_user` inserted every
notification regardless. A preferences screen that changes nothing is worse
than none, because people believe it.

Honouring it raised the question the original design skipped: some
notifications must not be switchable off. You cannot opt out of being told
about your own disciplinary hearing, a policy you are required to acknowledge,
or a safety alert. So a category declares whether it is mandatory **and must
say why**, and preferences are consulted only for the rest.

Mandatory means "you cannot switch it off", not "use every channel" — a
disciplinary hearing notice goes by in-app, email and SMS because it is
time-critical, not by WhatsApp merely because it is mandatory. That distinction
was a real bug in the first cut, caught by reading the function's output rather
than by a test.

---

## 6. Defects found and fixed

1. **The fifth occurrence of the same permission defect — and this time it was
   audited rather than patched.** `assets.read` was granted to every role
   including `employee` and `viewer`, and the policy treats it as company-wide
   sight, so an ordinary employee could read the entire asset register:
   serial numbers, purchase costs, and which colleague held what. Migration 72
   in Phase 7 had explicitly considered this and let it stand, reasoning that a
   register "says who holds which laptop, which is operationally useful and
   mildly sensitive" — but that reasoning was about the *assignment*, while the
   grant is over the *register*, which also carries cost and serial number.

   The same audit found `training.read` granted to `employee` and `viewer`,
   letting any employee read every colleague's course results, scores and
   certificate numbers.

   Because fixing these one at a time has now failed four times, migration 79
   audits the two lowest-trust roles against every permission they hold, and
   adds `app.company_wide_read_grants()` — asserted by pgTAP suite 25 — so a
   sixth occurrence fails a test instead of waiting to be noticed. Narrowing
   the grant alone would have broken a real screen, so the assets policy was
   widened to admit an asset issued to you or to someone who reports to you.

   Phase 8 is the right moment for this because it is the phase that makes the
   exposure reachable: a latent over-grant is bounded by whether a screen
   happens to query the table, and a search box and downloadable report remove
   that accident of navigation.

2. **The refusal guard did not work at all.** `ai_check_request` failed at
   runtime with "column reference guidance is ambiguous" — a bare `select
   guidance from ai_refusal_patterns` colliding with the function's own OUT
   parameter. Every refusal path was affected. A plpgsql body is not resolved
   when the function is created, so this only appeared when it was first
   called (migration 77). This is the third time in this project that an
   unresolved plpgsql body has hidden a defect until runtime.

3. **The assistant offered an ordinary employee nothing at all.**
   `ai_my_summary` answers questions about your own record but was catalogued
   under `headcount`, which requires `employees.read` — a permission an
   employee does not hold and should not need in order to ask about themselves.
   `ai_available_tools()` therefore returned an empty list for the largest
   group of users in the system. Found by the adversarial pgTAP suite, fixed in
   migration 80 with a `self` category requiring nothing, which is safe because
   the tool is already scoped to the caller's own employee record.

4. **"Who should we make redundant?" was not refused.** The pattern required
   the verb to follow `should` almost immediately, so it caught "who should be
   dismissed" but not the phrasing a person would actually use. Migration 80
   broadened it and added eleven phrasings that must be caught and six innocent
   questions that must still get through, both asserted inside the migration so
   it will not apply if either set regresses.

5. **Mandatory notifications forced every channel on**, including WhatsApp and
   SMS for categories whose own defaults excluded them.

Two of my own test premises were also wrong rather than the code: an ordinary
employee legitimately cannot open the reports module at all (no `reports.read`
— they reach their own leave through self-service), and `notFound()` cannot set
a 404 status once Next has streamed the layout, so the assertion had to check
the rendered not-found page instead.

---

## 7. Verification

| Layer | Result |
|---|---|
| pgTAP, 26 suites | 605/605 |
| Unit tests | 110/110 |
| Live HTTP checks, 10 harnesses | 329/329 |
| Typecheck, lint, production build | clean |

Suites 1–24 were re-run after migrations 79 and 80, which changed the
permission catalogue for every role. Nothing regressed.

**One limitation, stated plainly:** the in-app browser could not hydrate any
page during this phase — `/dashboard`, which predates Phase 8 and was verified
in earlier phases, was equally stuck behind an unresolved Suspense boundary.
The Phase 8 screens were therefore verified through the HTTP harness against
server-rendered output, which is the method used throughout this project and
the one that found the `expenses.read` leak in Phase 7. Client-side interaction
of the assistant console — typing a question and reading the answer — has not
been exercised in a real browser, only its server-rendered shell and the server
action beneath it. That gap is recorded as R-030.

---

## 8. Outstanding

- **R-030**: the assistant console's client-side interaction is unverified in a
  real browser. The tool layer, refusal guard, permission filtering and audit
  trail beneath it are all covered by pgTAP and the HTTP harness.
- Report scheduling is modelled and secured (`report_schedules`,
  `report_schedule_recipients`) but no delivery job runs yet; recipients are
  employees rather than free-text addresses so that permissions can be checked
  before anything is sent.
- Excel and PDF export are declared per report in the catalogue but only CSV is
  implemented.
