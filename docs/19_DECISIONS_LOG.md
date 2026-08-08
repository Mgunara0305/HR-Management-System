# Architecture and Product Decisions Log

## ADR-001 — Immutable leave ledger

- **Status:** Accepted
- **Decision:** Leave balances derive from append-only transactions. A cached balance may be used only with reconciliation.
- **Reason:** Supports traceability, reversal, concurrency safety, and historical explanation.
- **Consequences:** Posting logic requires transactions, idempotency, and reconciliation tests.

## ADR-002 — Effective-dated rules

- **Status:** Accepted
- **Decision:** Payroll, statutory, leave, benefit, currency, compensation, assignment, and policy rules use effective dates.
- **Reason:** Historical results must remain reproducible after rules change.
- **Consequences:** Payroll and other calculations store the rule version used.

## ADR-003 — Controlled AI tools

- **Status:** Accepted
- **Decision:** The AI assistant cannot run unrestricted SQL. It calls approved permission-aware domain tools.
- **Reason:** Protects confidentiality, consistency, and auditability.
- **Consequences:** New question categories may require new reviewed tools.

## ADR-004 — Private document storage

- **Status:** Accepted
- **Decision:** Employee and case files use private storage and short-lived permission-checked signed URLs.
- **Reason:** File paths alone are not authorisation.
- **Consequences:** Viewing and downloading require server actions and access audit.

## ADR-005 — Access helpers as SECURITY DEFINER functions in an `app` schema

- **Status:** Accepted
- **Date:** 2026-07-24
- **Context:** RLS policies and server code both need one authoritative access decision (permission × company scope × active user).
- **Decision:** All access checks live in `app.has_permission`, `app.has_permission_in_company`, `app.in_company_scope`, and `app.is_active_user` (SECURITY DEFINER, STABLE, pinned `search_path`). RLS policies wrap calls in `(select …)` so the planner caches them per statement. PostgREST exposes only thin `public.*` wrappers.
- **Alternatives considered:** Inline policy subqueries (duplicated logic, drift risk); JWT custom claims (stale on role change).
- **Consequences:** Role/permission changes apply immediately; helper functions are the single point to audit for access logic.

## ADR-006 — Hand-maintained Database types until a live project is linked

- **Status:** Accepted
- **Date:** 2026-07-24
- **Context:** `supabase gen types` requires a running database; none is linked yet (no credentials, no Docker).
- **Decision:** `src/lib/database/types.ts` is hand-written with `type` aliases (interfaces break supabase-js inference) and `Insert/Update = Partial<Row>`; zod schemas enforce required fields at every boundary. Regenerate with `npm run db:types` once linked.
- **Consequences:** Field drift between SQL and TS is possible until generation replaces the file; migrations remain the source of truth.

## ADR-007 — Company context via validated cookie

- **Status:** Accepted
- **Date:** 2026-07-24
- **Context:** Users with multi-company access need an active-company selector that server components can read.
- **Decision:** The active company id is stored in an httpOnly cookie and re-validated against the caller's visible companies on every request (`getActiveCompany`); an invalid cookie silently falls back to the first visible company. The cookie is a UI convenience only — RLS and `requirePermissionInCompany` remain the enforcement.
- **Consequences:** No client-side trust in the cookie value; switching companies revalidates the whole layout.

## ADR-008 — Kit documents copied to repository root

- **Status:** Accepted
- **Date:** 2026-07-24
- **Context:** `CLAUDE.md` references `docs/…`, `prompts/…`, `checklists/…` relative to the repository root, but the kit shipped them inside `HRMS_Claude_Code_Execution_Kit/`.
- **Decision:** `docs/`, `prompts/`, `checklists/`, `database/`, `api/`, `templates/`, and `.env.example` are copied to the root as the working copies; the kit folder is preserved as the pristine original. Root copies are authoritative.
- **Consequences:** Status/traceability updates happen in the root copies only.

## ADR-009 — Explicit, deny-by-default database privileges

- **Status:** Accepted
- **Date:** 2026-07-25
- **Context:** Live verification showed the hosted project grants no table
  privileges to API roles by default, and PostgreSQL grants EXECUTE on
  functions to PUBLIC — two opposite failure modes (everything broken vs.
  anon-callable functions).
- **Decision:** Privileges are explicit in migrations: `authenticated` gets
  select/insert/update/delete on tables (RLS filters rows; TRUNCATE never
  granted), `service_role` gets all, `anon` gets nothing; all function
  EXECUTE is revoked from PUBLIC/anon and re-granted per function. Default
  privileges make future tables/functions inherit these rules.
- **Consequences:** New tables/functions in later phases are covered
  automatically; suite 04 guards the anon boundary.

## ADR-010 — uuid validation matches PostgreSQL, not RFC-4122

- **Status:** Accepted
- **Date:** 2026-07-25
- **Context:** zod v4's `z.uuid()` enforces RFC-4122 version/variant bits and
  rejected the development seed's synthetic ids (e.g. `22222222-…`), breaking
  every form referencing seeded rows.
- **Decision:** `uuidSchema` uses `z.guid()` — any 8-4-4-4-12 hex string —
  matching what the PostgreSQL `uuid` type accepts. Regression unit test in
  `tests/unit/validation.test.ts`.
- **Consequences:** Application ids (gen_random_uuid) are unaffected; seed
  and imported historical ids validate consistently with the database.

## ADR-011 — No INSERT…RETURNING on tables with self-referential SELECT policies

- **Status:** Accepted
- **Date:** 2026-07-27
- **Context:** RLS SELECT policies on `employees` and `documents` resolve
  through STABLE SECURITY DEFINER functions that query the same table. Under
  READ COMMITTED, those functions evaluate against the statement snapshot,
  which cannot include the row being inserted — so `INSERT … RETURNING` is
  always denied (42501) even for fully authorised writers. Found live three
  times (documents, wizard drafts, import commits).
- **Decision:** For any table whose SELECT policy self-queries, application
  code pre-generates the UUID (`crypto.randomUUID()`) and inserts WITHOUT
  RETURNING. Verified by scripts/verify-live4.mjs and the documents E2E.
- **Consequences:** Later phases (leave, payroll) must follow the pattern for
  ledger/case tables with hierarchy- or ownership-based visibility.

## ADR-012 — Leave and time logic lives in SECURITY DEFINER SQL functions

- **Status:** Accepted
- **Date:** 2026-07-27
- **Context:** Leave submission, approval, cancellation, accrual, attendance
  derivation, roster publication, and overtime approval each mutate several
  tables and must be atomic and retry-safe. Implementing them in server
  actions would make partial writes and double-posting possible under
  retries, and would let a future AI tool or job bypass the rules.
- **Decision:** These operations are `SECURITY DEFINER` PL/pgSQL functions
  with permission checks inside. Server actions authenticate, validate with
  zod, call the function, and map SQL errors to stable codes.
- **Consequences:** One implementation serves UI, cron, and future tooling;
  transactions are genuinely atomic; tests target the functions directly.

## ADR-013 — Immutable ledger with rebuildable projections

- **Status:** Accepted
- **Date:** 2026-07-27
- **Context:** A single mutable balance column cannot explain itself, cannot
  be audited, and corrupts silently under concurrency.
- **Decision:** `leave_ledger` (and `time_off_in_lieu_ledger`) are
  append-only with UNIQUE idempotency keys; corrections are reversal
  transactions. `leave_balance_projections` is a cache maintained
  incrementally, rebuildable from the ledger, with
  `reconcile_leave_balances()` reporting divergence.
- **Consequences:** Balances are explainable transaction by transaction; a
  retried job is a no-op; reconciliation is a routine operation, not a
  rescue.

## ADR-014 — Attendance exceptions never trigger automatic consequences

- **Status:** Accepted
- **Date:** 2026-07-27
- **Context:** Attendance systems that auto-deduct pay or auto-raise
  discipline cause unfair outcomes from missing punches and device faults.
- **Decision:** A missing punch becomes an exception status, never an
  invented time. `payroll_impact` and `disciplinary_flag` are HR-only
  decisions recorded after human review, and both are audited. Phase 4 reads
  the flag; it never sets it.
- **Consequences:** Every financial or disciplinary consequence traces to a
  named person and a recorded reason.

## Decision template

### ADR-XXX — Title

- **Status:** Proposed / Accepted / Superseded / Rejected
- **Date:**
- **Context:**
- **Decision:**
- **Alternatives considered:**
- **Reason:**
- **Consequences:**
- **Related requirements:**

## ADR-015 — Statutory rates are data, never code

**Context.** Tax bands, contribution rates and ceilings change by law, often
mid-year, and differ by jurisdiction. Any figure compiled into the
application becomes a deployment to change and an invisible assumption.

**Decision.** All statutory parameters live in `statutory_rule_sets` and
`tax_bands` as effective-dated rows. Each version carries `source_reference`
(where the figures came from) and `approved_by`/`approved_at`. The engine
resolves rules by period end date. No rate, band, ceiling or threshold
appears in SQL function bodies or TypeScript.

**Consequences.** A rate change is a configuration action with provenance, not
a release. Historical runs keep their rules. The system ships with no legal
rates at all, so a deployment cannot accidentally pay someone using
developer placeholders — the seed is explicit that its figures are fictional.

---

## ADR-016 — Payroll results are frozen snapshots, not live joins

**Context.** A payslip must still be explainable years later, after the
employee has changed grade, bank, department and name.

**Decision.** `payroll_employee_snapshots` copies the employee facts that
affect or explain pay at calculation time — name, employee number, grade,
department, cost centre, masked bank account, tax number, basic salary,
proration — and stores the resolved statutory rule versions and their results
in a `rule_versions` JSON column. Payslips render from the snapshot, never
from a join to current master data.

**Consequences.** Storage cost per run is higher. In exchange, reprinting a
payslip cannot produce a different document than the one originally issued,
and an auditor can see which rule version produced each figure without
reconstructing history.

---

## ADR-017 — Separation of duties enforced in the database

**Context.** "The preparer cannot approve" is a control that must hold
regardless of entry point — UI, API, direct SQL, or a future integration.

**Decision.** `transition_payroll_run` compares the approving user against
`submitted_by` and raises `42501` when they match, and `decide_employee_loan`
does the same against the requester. Permission checks alone are not
sufficient, because one person can legitimately hold both `payroll.process`
and `payroll.approve`.

**Consequences.** A single-person payroll team cannot complete a run without a
second authorised person. This is intentional; the alternative is a control
that exists only in the interface.

---

## ADR-018 — Locking consumes sources; reopening releases only what is safe

**Context.** Overtime and loan instalments must be paid exactly once, but a
run may legitimately need reopening.

**Decision.** Locking marks overtime `locked_by_payroll` and loan schedule
rows `paid`, writing `loan_repayments` with an idempotency key. Reopening
releases overtime (it has not left the business) but leaves loan repayments
posted (they have reduced a real balance). Reversing a repayment is a
deliberate correction, not a side effect of reopening.

**Consequences.** Reopen-and-recalculate is safe for the common case
(a late allowance, a wrong salary) without silently unwinding financial
postings.

## ADR-019 — Every performance score decomposes into its inputs

**Context.** PRF-002 requires that every score and ranking be explainable.
A stored number with no working is unchallengeable by the person it describes.

**Decision.** Scores are never typed in and never computed in the application.
`explain_performance_review` derives, from the stored rating lines, one row per
component carrying its weight, its share of the score, the rating, the
normalised percentage, the evidence count and the resulting contribution — and
those contributions sum to the score. `calculate_review_score` uses the same
function and stores the decomposition beside the figure it produced.

**Consequences.** The explanation cannot drift from the score, because they are
computed from the same rows by the same code. The employee's own view renders
the identical table once the review is shared. A second implementation in
`tests/unit/performance-math.test.ts` checks the arithmetic independently.

---

## ADR-020 — Rating scales, weights and criteria are data

**Context.** A 1-to-5 scale compiled into the schema would make every
organisation's judgement look like ours, and would make a change a deployment.

**Decision.** `rating_scales` and `rating_scale_points` define the scale, each
point carrying a label and an evidence expectation. Cycles declare their own
goal/competency weighting. Interview criteria carry their own weights and
maxima. No numeric scale appears in SQL or TypeScript.

**Consequences.** Scores are always normalised against the configured maximum
rather than an assumed one. Suites 13, 14 and 17 exercise scales other than
1-to-5 to prove nothing assumes five points.

---

## ADR-021 — Retention risk is recorded, never inferred

**Context.** Flight-risk scoring is a standard HR analytics feature and an
obvious candidate for computation from tenure, pay and performance.

**Decision.** `retention_assessments` stores a risk level with **mandatory
reasoning** written by a named person. Nothing computes it.

**Consequences.** A label that affects someone's prospects always has an author
and a stated basis, can be challenged, and cannot silently encode bias present
in the inputs. The cost is that the assessment must be maintained by hand,
which is the right trade for a judgement of this kind.

---

## ADR-022 — Column-level rules need triggers, not policies

**Context.** Row level security decides whether a row may be written, not which
columns. The performance policies must let an employee record their own
self-assessment, which meant the same policy also let them write the manager
score on their own review.

**Decision.** Where authorship differs by column, a `BEFORE` trigger enforces
it: self fields belong to the employee, manager fields to the reviewer or HR,
and scores to neither. The same pattern guards frozen offer terms, locked
payroll totals and priced statutory rules.

**Consequences.** RLS stays simple and readable; the column rules live next to
the data they protect and hold for every entry point. Found by pgTAP suite 15,
which caught an employee raising their own manager rating.

---

## ADR-023 — One skills catalogue, not one per phase

**Context.** Phase 2 shipped a small `skills` catalogue for the employee talent
tab. Phase 5 needed a richer one for training, gaps and certification.

**Decision.** Migration 43 reconciled them into a single model rather than
letting two tables named after the same concept diverge. `current_level` on a
configurable scale supersedes the fixed 1-to-5 `proficiency`; the Phase 2
columns that were still used (`years_experience`) were restored, and
`company_id` is filled from the employee when a caller omits it so the older
call sites keep working.

**Consequences.** One place records what someone can do. The Phase 2 UI keeps
its user-facing vocabulary while writing to the unified column.

## ADR-024 — Anonymity is structural, not a display setting

**Context.** A whistleblowing scheme is only used if people believe it. A
"hide my name" checkbox that still stores the reporter id is worse than no
scheme: it invites disclosure while implying protection.

**Decision.** An anonymous report stores no reporter id, no contact and no
`created_by`. A trigger refuses reporter details on an anonymous report and
refuses de-anonymisation afterwards. Follow-up is by reference plus a one-time
access code, of which only a bcrypt hash is stored; a wrong code and an
unknown reference return the same message.

**Consequences.** No administrator, database export or legal order can resolve
an anonymous report back to a person, because the information is not there.
The reporter cannot log in and see their own report either — the system does
not know it is theirs. That trade is stated plainly at the point the code is
issued, because it is the cost of the guarantee rather than a limitation to be
hidden.

---

## ADR-025 — Natural justice belongs in the database

**Context.** "The employee was told before the hearing" and "the investigator
did not judge their own case" are the facts an outcome stands or falls on.
Enforced in the interface, they hold only for the path someone remembered to
guard.

**Decision.** Notice before hearing, hearing before sanction, separation of
investigator from decision-maker, separation of appeal from the original
decision, and written justification for proceeding in absence are all triggers
and function checks. Held minutes, determined allegations and collected
evidence are immutable.

**Consequences.** A case assembled by a script or an integration is subject to
the same procedure as one assembled through the UI. Where a control blocks
something, the database supplies the sentence explaining why, and the
interface shows it unchanged.

---

## ADR-026 — A manager's hierarchy does not reach relations records

**Context.** The reporting hierarchy grants managers visibility of leave,
attendance and performance for their reports. Extending it to disciplinary
cases and grievances would be the natural next step.

**Decision.** It stops. A disciplinary case is visible to the employee, the
people running it and HR; a grievance to whoever raised it, the handler and
HR. Neither is visible to the line manager by virtue of being their manager.

**Consequences.** The manager is frequently a party to the matter — the person
who reported the conduct, or the person complained about. A procedure whose
other side can read the file is not one anyone should rely on. Managers who
genuinely need access are granted a discipline or grievance permission
explicitly, which is auditable, rather than acquiring it by org chart.

---

## ADR-027 — Statistics carry their caveats as data

**Context.** A lost-time injury frequency rate computed over a small number of
hours is arithmetically correct and practically meaningless, and it will be
compared against an industry benchmark built on millions of hours.

**Decision.** `hse_statistics` returns a `note` column alongside each measure,
and the interface renders it. The near-miss count carries a note saying a high
figure usually indicates good reporting; the frequency rate carries one saying
it is indicative only when numbers are small.

**Consequences.** The caveat travels with the number into every screen, export
and report, rather than living in a footnote somebody removes. It also stops
the near-miss count reading as bad news, which is how reporting gets quietly
discouraged.

## ADR-028 — The claimant does not price their own claim

**Context.** Per diem and mileage are the two expense lines where the amount
follows mechanically from a policy rate. Letting a claimant type the amount
invites both honest error and quiet inconsistency, and makes a rate change
impossible to apply evenly.

**Decision.** Rates are effective-dated rows carrying a source reference and
an approver. For `per_diem` and `mileage` lines the claimant supplies days or
kilometres, and a `before insert` trigger resolves the rate in force on the
line's date and computes the amount, overwriting whatever the caller sent.

**Consequences.** A rate correction applies consistently to everything priced
after it, and never retrospectively to a claim already incurred. Only receipt
lines carry a typed amount — and those are the ones a receipt is required
for. The same reasoning as ADR-015 for statutory rates.

---

## ADR-029 — Small groups are suppressed in the database

**Context.** An anonymous survey that can be filtered by department leaks in
a small department. Leaving suppression to whoever writes the report means it
holds for the dashboard and not the CSV export.

**Decision.** `survey_results` applies the threshold itself and returns no
average **and no response count** for a group below it. A survey declares
which attributes it will report on, and anything else is stripped from the
response at insert time. Grouping by an undeclared attribute raises rather
than returning an empty split. Raw response rows are restricted to engagement
managers.

**Consequences.** Every consumer inherits the protection. Suppressing the
count as well as the average matters: "3 responses, withheld" in a team of
four identifies who did not answer.

---

## ADR-030 — A clearance list is evidence, not a checklist

**Context.** Offboarding checklists are typically typed once and ticked. The
items that get missed are the ones nobody remembered to add — a laptop, an
unrepaid advance.

**Decision.** `generate_clearance_list` builds the list from what the asset,
loan, advance and leave records actually show outstanding, tagging each item
with its `source`. It can be regenerated as things settle without
duplicating, and final pay cannot be approved while a mandatory item is open.

**Consequences.** The list reflects the system's own state rather than
somebody's memory, and the person clearing an item can see where it came
from. An item still has to be actioned by a human; the system only ensures
nobody has to remember it exists.

---

## ADR-031 — A figure is not reportable without its definition

**Context.** "23 absences" is meaningless until you know whether it counts
days or occurrences, whether authorised absence is included, and over what
period. Dashboards routinely show numbers whose derivation nobody can state,
and those numbers get repeated in meetings and decisions.

**Decision.** A metric is a catalogue row carrying `definition`, `method` and
where relevant a `caveat`, and every surface that shows the number shows those
too. Reports name a **function** rather than storing SQL, so a definition
cannot be edited into an arbitrary query, and migration 78 refuses to apply if
any catalogue row names a function or permission that does not exist.

**Consequences.** Adding a metric means writing down what it counts, which is
friction on purpose. Turnover rate has to admit that it mixes resignations
with the end of fixed-term contracts; incident count has to admit that a rise
may mean better reporting rather than worse safety.

---

## ADR-032 — The assistant is safe because of what it cannot reach, not what it is told

**Context.** A conversational interface over HR data is the most dangerous
surface in the system. Its safety cannot rest on instructions, because an
instruction is a request and an attacker's input is also a request.

**Decision.** The assistant is a router over a fixed set of database
functions. Every tool is `SECURITY INVOKER`, so row level security evaluates
as the signed-in user. Pay, medical, disciplinary, grievance and
whistleblowing categories are marked `ai_accessible = false`, so no tool is
registered against them and none appears in any tool list — they are *absent*
rather than filtered. No tool takes an employee identifier, and none returns a
ranking, a score or a recommendation about a person. A stored refusal-pattern
check is the backstop, not the control.

**Consequences.** A payroll officer holding `payroll.read` is still offered no
payroll tool, which will look like a bug until the reasoning is read. A
language model may be placed in front of this layer without weakening any of
it, because the model would only ever be choosing between the same tools. The
cost is that the assistant answers a narrow set of questions well rather than
any question plausibly.

---

## ADR-033 — Some notifications cannot be switched off, and must say why

**Context.** `notification_preferences` existed from Phase 1 and the profile
screen wrote to it, but nothing read it. Honouring it raised the question the
original design skipped: a person must not be able to opt out of being told
about their own disciplinary hearing, a policy they are required to
acknowledge, or a safety alert.

**Decision.** A notification category declares `is_mandatory`, and a mandatory
category must carry `mandatory_reason` — enforced by a check constraint.
Preferences are consulted only for categories that are not mandatory.
Mandatory means the recipient cannot switch the category off; it does not mean
every channel is used, so the category's own defaults still decide what suits
it. The rule lives on the category rather than in the calling code, because
the calling code is where somebody will one day add an exception.

**Consequences.** The in-app record is always written, so there is a trail of
what the system tried to tell somebody, and a channel the recipient switched
off is recorded as `skipped` with the reason rather than silently dropped.

---

## ADR-034 — A migration rehearsal is the only proof the schema can be built

**Context.** Nine phases were verified against a development database built
incrementally, with corrective migrations applied on top of state that already
existed. That answers "does the schema work?" It never answers "can it be
built from nothing?", which is the only question a first deployment asks.

**Decision.** `scripts/rehearse-migrations.mjs` creates a throwaway database,
gives it the objects Supabase provisions before any project migration runs,
replays every migration in order, and reconciles nine inventories — tables,
columns, policies, functions, triggers, RLS, permissions, roles and grants —
against the development database.

The platform baseline is deliberately faithful rather than convenient: `auth`,
`storage`, the roles and the extensions are created, and nothing else, because
making the rehearsal easier than the real thing defeats it.

**Consequences.** It immediately found 11 failures from one root cause, in code
that had passed 605 assertions. It must stay in CI; the value is entirely in
running it every time, since the failure mode is a migration written today that
happens to work on a database shaped by yesterday.

---

## ADR-035 — Whole-database invariants, not per-feature checks

**Context.** Security tests written per feature verify the feature. They cannot
catch a property that is wrong across the schema, because nobody writes a test
for a table they did not think about.

**Decision.** pgTAP suite 28 asks questions of the entire database and is
written so that a table or function added later is covered automatically:
every table forces RLS, every `SECURITY DEFINER` function pins its
`search_path`, no view reads as its owner, `anon` holds nothing, nothing is
granted to `PUBLIC`.

**Consequences.** It found two systemic gaps that eight phases of feature tests
had not — TRUNCATE granted on 133 tables outside every policy, and 132 tables
where RLS was enabled but not forced. A test that must be updated when someone
adds a table is a test that will not be updated, so none of these enumerate.

---

## ADR-036 — The go-live gate is computed, not written down

**Context.** The software was finished before the configuration was. Statutory
rates, travel rates and seeded accounts all still carried development values,
and every one of them decides what a real person is paid or who can sign in.

**Decision.** `app.production_readiness()` computes the list of things that
must be true before anyone is paid by this system, and
`supabase/checks/readiness.sql` exits non-zero while any blocker remains.

**Consequences.** Documents are read once, at the wrong time, by somebody who
is not the person deploying. A computed gate cannot fall out of date, and it
found something that was not on the hand-written list: nine seeded accounts
sharing a known password. It is deliberately not a failing test — the
placeholders are correct during development — it is a gate a deployment
consults.

---

## ADR-037 — Statutory rules are distinct types with declared calculation bases

**Context.** The model had five generic `kind` values and the engine ordered
them with a hardcoded CASE. That was wrong in substance, not just in shape: the
AIDS levy was charged on PAYE *before credits* — because credits did not exist
— which overstates it for everybody entitled to one. ZIMDEF could not be
expressed at all, because it is employer-only and charged on the company's
wage bill rather than on any individual. NEC had nowhere to say that it varies
by industry and by company.

**Decision.** `statutory_rule_types` and `statutory_calculation_bases` are
catalogues. Each type declares its calculation sequence, its base, whether it
has employee and employer components, and whether it is charged per employee or
per run. The engine reads all of it. PAYE credits are modelled, versioned with
the tax table they belong to, and itemised on the payslip.

**Consequences.** Adding a statutory rule is a row, not a code change. The
AIDS levy is charged on tax after credits. ZIMDEF produces an employer cost and
no employee deduction. A payslip shows each levy under its own name rather than
"levy". The cost is a larger schema and a migration that renamed `SSEC` and
`LEVY` to what they actually are.

---

## ADR-038 — A rate becomes usable only when three people have handled it

**Context.** The first commissioning tool validated format and applied figures.
That is not commissioning: it means one person who can type can change what
every employee is paid, and format validation cannot tell a correct tax rate
from a plausible one.

**Decision.** A statutory or travel rate carries `status` (draft → verified →
approved → superseded), `entered_by`, `verified_by` and `approved_by`, and the
database refuses any two of those being the same person. Verification requires
a real source reference, the source document and its publication date. The
figures are digested into a checksum which is **sealed on approval**, so an
edit afterwards is detectable rather than being silently absorbed.

**Consequences.** Importing rates creates drafts and nothing else. The first
version of the checksum was worse than useless — a trigger recomputed it when a
band changed, so tampering updated the very value meant to detect it. Sealing
it on approval was the fix, found by the test that was supposed to prove the
feature worked.

---

## ADR-039 — Uncommissioned rates block payment, not calculation

**Context.** A payroll calculated on placeholder rates is a test result. The
danger is not that it exists; it is that it looks exactly like a real one.

**Decision.** Calculation stays open, because previewing a configuration is how
anybody checks it. Everything downstream is closed by trigger: approval,
locking, payment, payslip publication, bank file generation, accounting
journals and statutory returns. Each refusal names the offending rules and why.
Any run in that state carries `TEST PAYROLL — NOT FOR PAYMENT OR STATUTORY
SUBMISSION` wherever it is displayed.

**Consequences.** The Phase 4 lifecycle test had to commission rules before it
could approve a run — which is the correct shape for that test, and now proves
the gate lets a properly commissioned run through as well as blocking one that
is not. Travel rates gate expense payment separately, because they are company
policy rather than statute and are fixed by different people.

## ADR-040 — Status tones are declared per domain, not looked up globally

**Context.** Twenty-one `format.ts` modules styled their badges with literal
Tailwind palette classes — `bg-emerald-600 text-white dark:bg-emerald-700` and
around 280 others. Fixed palette values ignore the theme, so the navy reskin
landed on the shell and slid straight off every badge, and none of them had
been contrast-checked.

The obvious fix was to route them all through the shared `toneOf`, which keys
on the status word.

**Decision.** Rejected. `toneOf` covers 15 of the 89 domain statuses; the other
74 would have fallen back to neutral, collapsing three-quarters of the
vocabulary into one grey pill. Worse, the words are not portable: `not_upheld`
means the employee was **cleared** in discipline and the complaint was
**rejected** in grievances, and `upheld` flips inside a single module — a
finding upheld is critical, an appeal upheld is a good outcome for the same
person. `active` is good in the shared map and a live sanction in discipline.

Each map therefore declares its own tones. `BadgeStyle` became
`{ status, label, tone }` — exactly `StatusBadge`'s prop set — so a call site is
`<StatusBadge {...style} />` and cannot pair one status with another's label.

**Consequences.** A per-domain layer to maintain, in exchange for badges that
mean what the domain means. The shared map still owns the statuses that are
genuinely shared, and the icon overrides live there. `upheld` deliberately has
no shared icon override, because it would be wrong half the time.

## ADR-041 — `Callout` is not built on `Alert`

**Context.** Forty-seven standing notices were written out longhand at their
call sites, in twenty-eight distinct class strings for one design intent.
shadcn's `Alert` already existed in the tree.

**Decision.** A new `Callout` primitive rather than adopting `Alert`. `Alert`
hardcodes `role="alert"` — an assertive live region. That is correct for
something appearing in response to an action and wrong for a banner present at
page load, where it either announces nothing useful or interrupts. Eleven of
the replaced banners carried `role="alert"` on server-rendered load-time
content.

`Callout` has no role by default and takes `live` for the six cases that
genuinely appear later. Its icon cannot be removed: colour alone must not carry
the difference between "this went well" and "this needs attention".

**Consequences.** Two banner components in the tree. `Alert` retains two
callers and is not worth a migration; new work uses `Callout`.

## ADR-042 — `DataTable` renders both layouts from one column list

**Context.** Seven list pages carried a hand-written mobile-card block beside
their desktop table. They had drifted — different column order, different
wording, and on `/assets` a different overdue treatment.

**Decision.** One column list produces the table above `sm` and stacked cards
below it. A fifteen-column HR table forced into a 375px viewport is unusable
whether it scrolls sideways or not, so cards are the right answer; writing them
twice is what made them wrong.

Sorting and paging are links rather than click handlers, so a list page stays a
server component and does not ship its rows to the browser twice.

**Consequences.** `hideOnMobile` drops a column from the table but keeps it in
the card, which is the useful asymmetry. `rowHref` must never be set when a
column already renders a link — an anchor inside an anchor is invalid HTML and
breaks hydration, which it did once on `/employees`. Detail-page sub-tables
stay on the raw primitives: paging and search are dead weight on a five-row
list inside a card.
