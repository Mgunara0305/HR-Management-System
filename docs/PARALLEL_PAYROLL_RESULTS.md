# Parallel Payroll Results

**Status:** no parallel run has been performed. It cannot be, because no
statutory rate is commissioned — every figure the system would produce is
calculated from a placeholder.

This document is the shape the results take, and the record of what a run has to
demonstrate before anybody is paid.

---

## Why a parallel run and not more tests

Every other check in this repository compares the engine against arithmetic
written by the same person who wrote the engine. That catches implementation
slips. It cannot catch a wrong model: a misunderstanding of how a levy works
gets encoded identically in the code and in the worked example, and the two
agree enthusiastically.

A parallel run is the only check that escapes this, because the expected figures
come from somebody working independently — from the instruments and the
incumbent payroll, not from this system. **The system is not correct because it
matches its own scripts.**

---

## Procedure

```bash
# 1. The preparer takes the template and fills it in from their own working
node scripts/parallel-payroll.mjs --template > expected.csv

# 2. Load it, with provenance. All three provenance flags are mandatory
node scripts/parallel-payroll.mjs --load expected.csv \
  --run <payroll-run-uuid> --name "June 2026 cycle 1" \
  --prepared-by "..." --prepared-role "..." \
  --source "Incumbent payroll and SI ___ of 2026, worked by hand"

# 3. Run the system and diff
node scripts/parallel-payroll.mjs --compare <comparison-id>

# 4. Variance report; exits non-zero while anything is unexplained
node scripts/parallel-payroll.mjs --report <comparison-id>
```

The preparer must not be shown the system's output before submitting. A figure
copied back from the thing under test is not independent, and the whole exercise
collapses quietly if that happens.

---

## Measures compared

Seventeen per employee.

| | |
|---|---|
| Earnings | basic salary, taxable earnings, non-taxable earnings, gross pay |
| Statutory | PAYE, AIDS levy, NSSA employee, NSSA employer, NEC employee, NEC employer, ZIMDEF |
| Other | other deductions, net pay, employer cost |
| Year to date | YTD gross, YTD tax, YTD net |

**ZIMDEF is reported as zero per employee, deliberately.** It is charged on the
run rather than on any person, and apportioning a share of it to an individual
would invent a figure that appears on nobody's payslip. It reconciles at run
level: compare the single employer-contribution row against the preparer's own
wage-bill calculation.

---

## Variance thresholds

From `public.variance_thresholds`. A tolerance decides only whether a difference
is flagged automatically — it never excuses one from being explained.

| Measure | Absolute | Rationale |
|---|---:|---|
| PAYE, AIDS levy, NSSA (both), NEC (both), ZIMDEF | 0.00 | Statutory or contractual. A difference is remitted wrongly. |
| Net pay | 0.00 | What lands in somebody's account. |
| Gross pay, basic salary | 0.00 | Contractual, and drives everything downstream. |
| YTD gross, YTD tax, YTD net | 0.00 | Feeds statutory returns. |
| Taxable / non-taxable earnings, other deductions, employer cost | 0.01 | A cent may differ from rounding order between two implementations; more than that is a modelling difference. |

**Zero unexplained variance is the bar for sign-off.** A difference inside
tolerance still needs a reason, a resolution, a reviewer and an approver — the
tolerance only stops it being flagged as an anomaly.

---

## Results

*(none yet)*

### Run 1 — not performed

| Field | Value |
|---|---|
| Period | |
| Payroll run | |
| Employees compared | |
| Prepared by | |
| Prepared role | |
| Prepared on | |
| Independent of the system | |
| Lines compared | |
| Lines differing | |
| Unexplained at sign-off | must be 0 |
| Signed off by | |
| Signed off at | |

### Variance detail

| Employee | Measure | Expected | Actual | Difference | Reason | Resolution | Reviewed by | Approved by |
|---|---|---:|---:|---:|---|---|---|---|
| | | | | | | | | |

### Run 2 — not performed

At least two full cycles are required, and the second should be reconciled by
somebody who did not reconcile the first. One cycle can agree by coincidence of
a particular month's data — a bonus month, a leaver, a mid-period pay change and
somebody crossing the NSSA ceiling are the cases that expose a modelling error,
and they do not all occur in one period.

---

## What a run must demonstrate

Beyond the totals agreeing, the following must each be visible in at least one
employee's figures. If the sample does not contain one, extend the sample.

- [ ] An employee below the tax threshold, paying no PAYE
- [ ] An employee in a middle band, taxed only on the excess above the threshold
- [ ] An employee in the top band
- [ ] An employee either side of a band boundary, with net pay rising across it
- [ ] An employee above the NSSA ceiling, and one below it
- [ ] Two employees far apart above the ceiling, contributing identically
- [ ] An employee entitled to a tax credit, with the AIDS levy charged on tax
      **after** that credit
- [ ] An employee on a tax directive
- [ ] ZIMDEF present as an employer cost and absent from every payslip
- [ ] An employee in a company with an NEC contribution
- [ ] An employee in a company with none
- [ ] A mid-period joiner and a mid-period leaver, prorated
- [ ] Year-to-date figures continuing correctly from the prior period

---

## Sign-off

To be signed only when unexplained variance is zero across both cycles.

> I prepared the expected figures for the runs recorded above independently of
> this system, from the statutory instruments and the incumbent payroll. Every
> difference between my figures and the system's has been investigated to root
> cause, explained, and resolved.

| | Name | Position | Date | Signature |
|---|---|---|---|---|
| Preparer | | | | |
| Reviewer (cycle 1) | | | | |
| Reviewer (cycle 2) | | | | |
| Payroll manager | | | | |
| Finance | | | | |

**Not signed. No parallel run has been performed.**
