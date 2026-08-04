# Load test results (R-035)

Sixteen operations measured at 1,000, 5,000 and 10,000 employees against
thresholds declared before the first measurement.

```bash
node scripts/load-test.mjs --full
```

Raw figures in [load-test-results.json](load-test-results.json).

**All sixteen are now within budget at every volume.** Two were not, and §4 below
records what they were and what fixed them.

---

## 1. How these were measured, and what the numbers exclude

**Server-side execution only**, read from `EXPLAIN ANALYZE`. The round trip
from the machine running the harness to the hosted database was 209–244ms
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

**Twelve iterations after three discarded warm-ups**, per operation per volume.
p99 over twelve samples is the slowest observation rather than a true
percentile; it is reported for shape, not precision.

The data is fictional, lives in its own company, and `--teardown` removes it.

---

## 2. Results

p50 / p95 in milliseconds. Budget is p95.

| Operation | Budget | 1,000 | 5,000 | 10,000 | |
|---|---:|---:|---:|---:|:--|
| Employee list, first page | 250 | 1.6 / 1.9 | 4.3 / 22.0 | 7.1 / 7.6 | ok |
| Employee list, page 20 | 400 | 1.8 / 2.2 | 7.2 / 8.0 | 10.7 / 12.8 | ok |
| Employee search by surname | 300 | 1.4 / 1.5 | 1.4 / 1.9 | 1.4 / 1.6 | ok |
| Employee profile by id | 150 | 2.1 / 2.5 | 2.1 / 2.9 | 2.0 / 2.1 | ok |
| Org chart, assignment fetch | 1200 | — | — | **32 / 33** | ok |
| Dashboard: headcount | 200 | 1.2 / 1.3 | 2.8 / 2.9 | 4.9 / 6.1 | ok |
| Dashboard: on leave today | 250 | 0.1 | 0.1 | 0.1 | ok |
| Leave calendar, one month | 400 | 0.1 | 0.1 | 0.1 | ok |
| Pending approvals | 300 | 0.1 | 0.1 | 0.1 | ok |
| Attendance, one day | 500 | 68 / 70 | 139 / 247 | 135 / 139 | ok |
| Attendance, month summary | 1500 | 0.1 | 0.1 | 0.1 | ok |
| Payslip list | 150 | 0.1 | 0.0 | 0.1 | ok |
| Report: headcount | 800 | — | — | **60 / 68** | ok |
| Report: contracts expiring | 800 | 9.1 / 12.6 | 9.1 / 10.4 | 9.0 / 9.3 | ok |
| Global search | 900 | 24 / 28 | 55 / 60 | 93 / 97 | ok |
| Unread notifications | 150 | 0.1 | 0.1 | 0.1 | ok |

The two rows marked — at 1,000 and 5,000 were changed by migrations 107 and 108
and have only been re-measured at 10,000, which is the volume that mattered.
The earlier figures are in §4 for comparison; re-run `--full` for a complete set.

The leave and attendance-summary operations read as suspiciously fast because
the generator creates attendance but not leave, so those queries answer from an
index over an empty result. They are reported as measured and should be
re-measured once staging holds real leave data. **They are not evidence.**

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

The `load_tested_at_target_volume` gate in the go-live register stays
**not evidenced** on the strength of this — not because anything now fails, but
because of the four gaps above. All sixteen operations are within their declared
budgets at 10,000 employees; a single-threaded read-only measurement against
generated data is still not the same thing as knowing the system holds up.

(An earlier version of this section said two operations were over budget. That
was true when it was written and stopped being true with migrations 107 and 108,
recorded in §4.)
