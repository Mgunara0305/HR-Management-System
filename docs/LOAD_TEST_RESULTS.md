# Load test results (R-035)

Sixteen operations measured at 1,000, 5,000 and 10,000 employees against
thresholds declared before the first measurement.

```bash
node scripts/load-test.mjs --full
```

Raw figures in [load-test-results.json](load-test-results.json).

**All sixteen are within budget at every volume**, measured 2026-08-20 at 30
iterations per operation. Two were over budget in the first round and §4
records what fixed them.

> **The figures below replace those of 2026-08-04.** That round is not
> superseded because anything got slower — it is superseded because **four of
> the sixteen operations were measuring queries the application does not run**,
> and **five were reading tables the generator never populated**. §7 is the
> account of that. Read it before quoting any number here as reassurance,
> because the earlier version of this document was reassuring and partly
> meaningless.

---

## 1. How these were measured, and what the numbers exclude

**Server-side execution only**, read from `EXPLAIN ANALYZE`. The round trip
from the machine running the harness to the hosted database was 223–260ms
across the three runs — larger than most of the budgets below. The first
version of this harness measured wall-clock and reported fourteen of sixteen
operations over budget; almost all of that was network. The application will
not run from a developer laptop in Harare, so the network component is measured
and reported but excluded from the verdict.

Add your own network latency to every figure to get what a user experiences.

**As a signed-in user, not as the owner.** The role is dropped to
`authenticated` with the user's JWT claims set, so every row level security
policy applies. This matters more than it sounds: RLS turned out to be the
dominant cost in this system, and timings taken as `postgres` would have missed
all of it.

**Thirty iterations after three discarded warm-ups**, per operation per volume.

It was twelve, and twelve was not enough to report what this document claimed
to report. At n=12, `ceil(0.95 × 12) = 12` and `ceil(0.99 × 12) = 12`: p95 and
p99 were **the same number, and that number was simply the slowest of the
twelve**. Three columns, two of them identical, presenting less information
than they appeared to. At n=30 they land on the 29th and 30th observations and
are distinct in all 48 measurements below.

It is still not a true p99 — that needs 100+ samples. Read the p99 column as
"worst of thirty", which is what it is.

The data is fictional, lives in its own company, and `--teardown` removes it.
The teardown is verified rather than assumed: after the run of 2026-08-20 the
load-test company, its 10,000 employees, 220,000 attendance records, 10,000
leave requests, 60,000 payslips and 60,000 payroll snapshots were all confirmed
gone.

---

## 2. Results

**p50 / p95 / p99 in milliseconds**, 30 iterations per operation per volume.
The budget is p95. Measured 2026-08-20.

| Operation | Budget | 1,000 | 5,000 | 10,000 | |
|---|---:|---:|---:|---:|:--|
| Employee list, first page of 50 | 250 | 1.6 / 1.7 / 1.9 | 4.0 / 4.2 / 4.2 | 7.0 / 7.4 / 11.1 | ok |
| Employee list, page 20 (offset 1000) | 400 | 2.0 / 3.2 / 3.3 | 7.0 / 7.2 / 7.2 | 10.6 / 11.2 / 11.4 | ok |
| Employee search by surname | 300 | 2.2 / 2.6 / 3.7 | 1.5 / 1.6 / 1.7 | 1.5 / 1.6 / 1.7 | ok |
| One employee profile with current assignment | 150 | 4.9 / 15.8 / 24.9 | 15.7 / 16.8 / 18.1 | 29.7 / 124 / 127 | ok |
| Org chart, the assignment fetch it actually does | 1200 | 4.5 / 6.0 / 6.3 | 17.2 / 92.5 / 146 | 32.5 / 37.0 / 37.0 | ok |
| Dashboard tile: active headcount | 200 | 1.3 / 1.5 / 2.2 | 2.8 / 3.1 / 3.1 | 4.7 / 7.3 / 8.9 | ok |
| Dashboard tile: on leave today | 250 | 2.8 / 3.1 / 3.6 | 8.1 / 13.4 / 13.4 | 8.2 / 9.6 / 9.7 | ok |
| Leave calendar for a month | 400 | 6.9 / 7.3 / 8.4 | 30.8 / 32.1 / 36.8 | 61.3 / 63.4 / 63.6 | ok |
| Pending leave approvals | 300 | 3.0 / 3.3 / 3.3 | 8.9 / 9.6 / 13.1 | 16.2 / 19.1 / 19.1 | ok |
| Attendance for one day, whole company | 500 | 101 / 283 / 283 | 200 / 344 / 402 | 207 / 409 / 609 | ok |
| Attendance for one employee, one month | 250 | 2.9 / 3.6 / 4.7 | 2.9 / 3.1 / 3.1 | 2.8 / 3.4 / 3.4 | ok |
| Payslip list for one employee | 150 | 0.1 / 0.1 / 0.2 | 0.1 / 0.1 / 0.1 | 0.1 / 0.1 / 0.1 | ok |
| Report: headcount by department | 800 | 11.4 / 12.7 / 13.1 | 32.7 / 33.4 / 34.7 | 60.4 / 61.9 / 62.4 | ok |
| Report: contracts expiring | 800 | 8.1 / 8.5 / 8.7 | 8.2 / 8.6 / 10.8 | 8.1 / 8.5 / 8.8 | ok |
| Global search across entities | 900 | 24.9 / 26.7 / 33.8 | 56.0 / 61.0 / 66.9 | 103 / 227 / 386 | ok |
| Own unread notifications | 150 | 0.1 / 0.2 / 0.3 | 0.1 / 0.1 / 0.1 | 0.1 / 0.2 / 0.2 | ok |

Network round trip to the database over the three runs: 228ms, 223ms, 260ms.
Every figure above is server-side execution only; add your own latency to get
what a person experiences.

### Two things in that table that are not a clean pass

**`Attendance for one day` has a p99 of 609ms against a p95 budget of 500.**
It passes on the stated measure — p95 is 409ms — but the slowest of thirty
observations is over the budget, and this is the operation an attendance
administrator hits every morning for the whole company. The budget is a p95
budget and it is met; the tail is worth watching rather than declaring fine.

**`Payslip list` and `Own unread notifications` are 0.1ms for different
reasons.** Notifications is genuinely that fast: 587 unread rows were visible
to the measuring user under row level security, and an indexed `limit 20` over
them costs almost nothing. Payslips is 0.1ms because it **correctly returns
nothing** — `/my/payslips` filters `published = true`, publication calls
`app.assert_run_commissioned`, and that is one of the 17 payroll commissioning
blockers, so no published payslip can exist yet. The generator loads 60,000
unpublished payslips so the scan runs against a populated table through a real
index rather than an empty one, but **this operation cannot be fully evidenced
until payroll is commissioned.** It is the one row here that is still a
partial measurement, and it is partial by design rather than by neglect.

---

## 3. What was wrong, and what fixed it

The first run at 1,000 employees had the employee list taking a full second in
the database. The plan said why:

```
Index Scan using idx_employees_company on employees e
  Filter: ((record_status <> 'archived') AND (SubPlan 1))
  Buffers: shared hit=38027
  SubPlan 1
    ->  Result (actual time=1.005..1.005 rows=1 loops=1000)
```

`loops=1000`. The policy called `app.can_view_employee(employees.id)` once per
row, and that function opens by selecting the very row being scanned — a fresh
index lookup, inside a `SECURITY DEFINER` function whose `search_path` is saved
and restored on every call. Thirty-eight buffers and a millisecond per row, for
information the scan already had.

Linear cost, so it was invisible against sixty-four seeded employees. At ten
thousand it would have been ten seconds, and it would have been found in the
second month of production rather than before go-live.

Two migrations fixed it, neither of them weakening a policy:

**Migration 103** inlined the predicate. The policy is evaluated against a row
of `employees`, so every column the function looked up was already in hand. The
self-lookup disappeared. Disjuncts were reordered cheapest-first, which `OR`
short-circuiting makes free.

**Migration 104** hoisted the permission test out of the row loop. Whether
somebody may read employees in a company depends on the company, not the row,
so `has_permission_in_company(perm, company_id)` — which takes a column and
therefore runs per row — was rewritten as
`company_id in (select app.companies_with_permission(perm))`. The argument is
now constant, so the planner evaluates it once as an InitPlan and hashes the
result. Each row becomes a hash probe instead of three joins.

| At 5,000 employees | Before | After 103 | After 104 |
|---|---:|---:|---:|
| Employee list, first page | 999 | 339 | **4.3** |
| Dashboard headcount | 1003 | 335 | **2.8** |
| Employee search | 490 | 36 | **1.4** |
| Global search | 1182 | 398 | **55** |

Both migrations carry a self-check that compares the new policy against
`app.can_view_employee` for every seeded user and **fails the migration on any
difference**. The 709 pgTAP assertions — which test employee visibility across
self, manager, HR, other-company and draft records — pass unchanged. Nobody
gained access to a single row.

---

## 4. The two that were over budget, and what actually fixed them

At 10,000 employees the org chart fetch was 10,082ms and the headcount report
10,212ms. Both are now 32ms and 60ms. Two separate causes, and the first
correction was to the harness rather than the code.

### The org chart query was not real

It walked the reporting line with a recursive CTE. **The org chart page does no
such thing.** `fetchOrgForest` issues four flat selects and builds the tree in
JavaScript. The harness was measuring a query no screen executes, and reporting
it as a failure. It now measures the largest of the four that actually run.

### A write policy was being evaluated on every read

Migrations 103, 104 and 105 made the employee policies fast, and the assignment
read still took eleven seconds. The plan showed why:

```
Filter: (... AND ((SubPlan 1) OR (ANY (employee_id = (hashed SubPlan 2)))))
SubPlan 1 -> Result (actual time=1.124..1.124 rows=1 loops=10000)
SubPlan 2 -> ProjectSet (never executed)
```

SubPlan 2 is the fast hashed policy from migration 105. **It never executed.**
Permissive policies combine with OR; `assignments_write` was declared `for all`,
which includes SELECT; and short-circuiting meant the fast path behind it was
unreachable.

Migration 108 splits the write policy to insert/update/delete only. Narrowing it
outright would have changed who can read — `can_manage_employee` is not a subset
of `visible_employee_ids` — so the union of both sets is preserved explicitly in
the select policy, with each half hashed. The equivalence check confirms
visibility is unchanged for every seeded user.

Migration 107 separately replaced the headcount report's per-employee lateral
join with `distinct on`, resolving the current assignment in one pass. Its
self-check compares the rewrite against the original formulation row for row.

| At 10,000 employees | Before | After 107 + 108 |
|---|---:|---:|
| Org chart assignment fetch | 10,082 | **32** |
| Report: headcount | 10,212 | **60** |

### The same shape was on 179 other tables — 175 of them are now fixed

Migration 109 narrowed every write policy that could be narrowed safely.

"Safely" was measured rather than judged. `scripts/analyse-write-policies.mjs`
counts, for every table and every seeded user, the rows the write predicate
admits that the **union of the read policies** does not. Zero everywhere means
taking the write policy off the read path changes nothing.

The union is the part that took two attempts. Comparing against each SELECT
policy separately put `applications` in the safe list and the unsafe list at
the same time, and wrongly condemned `user_roles` and `user_company_scopes`.
Permissive policies are OR'd; the read predicate is all of them together.

**175 narrowed. Four kept**, because their write predicate genuinely admits
rows the read predicate does not:

| Table | Rows the write policy admits that reads do not |
|---|---:|
| `expense_claims` | 1 |
| `review_competency_ratings` | 4 |
| `review_goal_ratings` | 3 |
| `travel_requests` | 1 |

Each of those needs its read policy widened to match before it can be narrowed,
which is a decision about who should see what rather than a performance change.
Migration 109 asserts the count, so a fifth cannot appear unnoticed.

The migration is generated by `scripts/gen-migration-109.mjs` from the analysis
output, not transcribed. The first attempt was hand-written and 64 of its 178
entries named policies that do not exist — a list of 175 table names is not
something to type.

Verification: 709 pgTAP assertions, 378 live checks across ten harnesses, and
the migration's own check that no table lost a readable row for any seeded user.

## 5. Thresholds

Declared in `scripts/load-test.mjs` before the first measurement, and unchanged
since. They are database-only budgets sized against a page budget of roughly
800ms end to end on an office connection, leaving room for network, rendering
and everything else.

A threshold decided after seeing the number is not a threshold; it is a
description. If any of these are wrong, change them deliberately and say so
here — do not adjust them to make a run pass.

---

## 6. What this does not tell you

- **Concurrency.** Every measurement is one query at a time. Fifty people
  running the payroll report simultaneously is a different question and is not
  answered here.
- **Write throughput.** Reads only. Payroll calculation, the import pipeline
  and attendance capture are unmeasured.
- **Real data shape.** Ten thousand employees in one company with one
  department is not what the group looks like. Skew across companies, deep
  department trees and long employment histories will each move these numbers.
- **The application layer.** These are database timings. Server rendering,
  serialisation and the network are all on top.

- **Anything the harness does not ask about.** §7 is the reason this bullet is
  here rather than implied. For six weeks this document reported sixteen green
  operations, four of which were queries no screen runs and five of which read
  empty tables. A load test measures the queries you give it, and says nothing
  whatever about the ones you did not.

The `load_tested_at_target_volume` gate in the go-live register stays
**not evidenced** on the strength of this — not because anything now fails, but
because of the five gaps above. All sixteen operations are within their declared
budgets at 10,000 employees; a single-threaded read-only measurement against
generated data is still not the same thing as knowing the system holds up.

(An earlier version of this section said two operations were over budget. That
was true when it was written and stopped being true with migrations 107 and 108,
recorded in §4.)

---

## 7. What the earlier round was actually measuring

Added 2026-08-20. The run of 2026-08-04 reported sixteen operations within
budget. That statement was true about the queries it ran and misleading about
the system, and the gap between those two things is the most useful thing in
this document.

### Four operations ran a query the application does not

Each was written from an idea of what a screen does rather than from the screen.

| Operation | Measured | What the application runs |
|---|---|---|
| `pending_approvals` | `status = 'submitted'` | `.in("status", ["pending","pending_hr"]).limit(200)` |
| `employee_payslips` | every payslip in a company | one employee, `published = true`, ordered by `published_at` |
| `on_leave_today_tile` | `count(distinct employee_id)` | `select id, employee_id … limit 500` |
| `attendance_month_summary` | a company's month, `group by employee_id` | **nothing** |

**`pending_approvals` is the one to dwell on.** `'submitted'` is not a value the
table's own CHECK constraint permits — the allowed set is pending, pending_hr,
returned, approved, rejected, cancel_pending, cancelled. It could not have
matched a row at any volume, against any quantity of data, ever. It returned in
0.1ms and was recorded as a pass, three times, at three volumes.

**`attendance_month_summary` had no counterpart at all.** `/attendance` scopes
to one employee and a month; `/attendance/admin` scopes to the whole company and
one day; none of the eight `report_*` functions touches `attendance_records`.
It has been replaced by the query `/attendance` runs, with a **250ms budget
declared before that query was first measured** — a new threshold for a new
operation, not an adjusted one for an old.

### And the aggregate that nothing runs is the expensive one

Worth keeping rather than deleting, because it is a warning for whoever builds a
company-wide attendance report:

| Volume | p95 | Budget |
|---|---:|---:|
| 1,000 | 2782ms | 1500 |
| 5,000 | 2726ms | 1500 |
| 10,000 | **4440ms** | 1500 |

The plan explains it, and it is the same shape as §4:

```
Filter: ((SubPlan 1) OR (SubPlan 2) OR (SubPlan 3))
  Index Scan … rows=13000 loops=1
  Buffers: shared hit=252439
  SubPlan 3 -> Result (actual time=0.068..0.068 rows=1 loops=13000)
```

Three row-level-security subqueries, each evaluated **once per row**, 13,000
times, for 252,439 buffer hits on a 13,000-row scan. The policy already uses the
`(select …)` hoisting pattern from migration 104, but all three predicates take a
column — `is_own_employee(employee_id)`, `is_manager_of(employee_id)`,
`has_permission_in_company('attendance.read', company_id)` — so they are
correlated and cannot be hoisted. The last of the three is a `STABLE SECURITY
DEFINER` four-way join, and it sits last in the `OR` chain, so for an
administrator (the case where it is the term that returns true) all three run for
every row.

**Not fixed.** It changes a row-level-security policy, and no screen is waiting
on it. Reordering the `OR` cheapest-first would help and is semantics-preserving,
but it is a security change and belongs to a decision rather than to a load test.

### Five operations read tables the generator never filled

`leave_requests`, `notifications` and `payslips` were never generated, so on
leave today, the leave calendar, pending approvals, the payslip list and unread
notifications all answered from empty tables in about 0.1ms. The previous version
of this document said so — *"They are not evidence"* — and then reported them in
the results table beside the real ones, with the same `ok`.

The generator now builds all three. At 10,000 employees: 10,000 leave requests
across a 90-day window with a realistic status mix, 500 unread notifications,
and 60,000 payslips over six monthly periods.

The payslips needed care. `/my/payslips` filters `published = true`; publication
calls `app.assert_run_commissioned`, one of the 17 commissioning blockers. So the
generator creates **draft, test-flagged runs carrying unpublished payslips**.
`trg_payroll_runs_commissioning` fires on the move to approved, locked or paid;
`trg_payslips_commissioning` on publication. **Neither is approached and neither
is weakened** — the generator works inside them, which is the only correct way to
work around a guard.

### The measurement that hid the aggregate for six weeks

`attendance_month_summary` was first measured on **2026-08-04**, when the
generator's 30-day window had put only three days of attendance inside the
current month. Re-measured on the 20th, the same query aggregates six times as
many rows. It reported 0.1ms then and 4440ms now, and **nothing about the system
changed in between**.

Any operation filtered by `date_trunc('month', current_date)` costs a different
amount on the 4th than on the 28th. Measuring one near the start of a month
measures its best case.

### What this round changed, in one list

1. Four operations rewritten to the query the application issues.
2. Five tables generated so five operations measure something.
3. `attendance_month_summary` replaced; its figures kept above as a warning.
4. Iterations 12 → 30, so p95 and p99 stop being the same number (§1).
5. Teardown extended to the new tables and verified empty afterwards.
6. Teardown stopped reporting "company removed" when it had removed nothing.
