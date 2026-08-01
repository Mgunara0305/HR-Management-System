# Load test results (R-035)

Sixteen operations measured at 1,000, 5,000 and 10,000 employees against
thresholds declared before the first measurement.

```bash
node scripts/load-test.mjs --full
```

Raw figures in [load-test-results.json](load-test-results.json). Fourteen of
the sixteen are within budget at every volume. Two are not, at any volume, and
that is stated here rather than averaged away.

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
| **Org chart, reporting tree** | 1200 | 2152 / 2201 | 5292 / 7295 | **10497 / 12322** | **over** |
| Dashboard: headcount | 200 | 1.2 / 1.3 | 2.8 / 2.9 | 4.9 / 6.1 | ok |
| Dashboard: on leave today | 250 | 0.1 | 0.1 | 0.1 | ok |
| Leave calendar, one month | 400 | 0.1 | 0.1 | 0.1 | ok |
| Pending approvals | 300 | 0.1 | 0.1 | 0.1 | ok |
| Attendance, one day | 500 | 68 / 70 | 139 / 247 | 135 / 139 | ok |
| Attendance, month summary | 1500 | 0.1 | 0.1 | 0.1 | ok |
| Payslip list | 150 | 0.1 | 0.0 | 0.1 | ok |
| **Report: headcount** | 800 | 1022 / 1087 | 5144 / 6002 | **10214 / 14559** | **over** |
| Report: contracts expiring | 800 | 9.1 / 12.6 | 9.1 / 10.4 | 9.0 / 9.3 | ok |
| Global search | 900 | 24 / 28 | 55 / 60 | 93 / 97 | ok |
| Unread notifications | 150 | 0.1 | 0.1 | 0.1 | ok |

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

## 4. The two that are still over budget

Both scale at roughly one millisecond per employee, and both have the same
cause, which is *not* the policy.

**`report_headcount`** joins each employee to their current assignment with a
lateral subquery:

```sql
left join lateral (select * from public.employee_assignments a
                   where a.employee_id = e.id ...
                   order by a.effective_from desc limit 1) asg on true
```

Ten thousand employees, ten thousand lateral subqueries. **The org chart** is a
recursive walk of the same table with the same per-row shape.

Migration 105 applied the hoisting pattern to the `employee_assignments` policy
as well, on the assumption that it was the policy again. **It was not** — the
timings did not move. The migration is correct and its equivalence check passes,
but it should be understood as consistency rather than as the fix for these two.
The remaining cost is the lateral join itself.

The fix, not attempted here, is to replace the per-employee lateral with a
single pass — a window function partitioned by employee, or a maintained
"current assignment" view. That is a change to reporting logic rather than to
security, so it wants its own testing and did not belong at the end of this
workstream.

Until then:

- **The org chart** is opened deliberately by an administrator, not on every
  page load, and at 1,000 employees it is 2.2 seconds. For a company of that
  size it is usable. For the whole group at 10,000 it is not.
- **The headcount report** is over budget at every volume, including 1,000.
  It should be run as a background export rather than rendered on screen —
  which the export queue built in this same workstream already supports.

---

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
**not evidenced** on the strength of this. Two operations fail their declared
budget, and a load test whose failures are waved through is not evidence of
anything.
