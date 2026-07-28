# Performance Management Guide

> Every score this system produces can be taken apart and explained to the
> person it is about. That is requirement PRF-002, and it shapes the whole
> design: nothing here computes a number the employee cannot see the working
> for.

## Nothing is hardcoded

There is no 1-to-5 anywhere in the schema. Rating scales are rows in
`rating_scales` and `rating_scale_points`, each point carrying a label, a
description and an **evidence expectation** — what a rater should be able to
show before choosing it. A cycle names the scale it uses, and a rating outside
that scale is refused by the database.

The same applies to weighting. A cycle declares `goal_weight_percent` and
`competency_weight_percent` (which must sum to 100), and each goal and
competency carries its own weight within its section.

## How a score is produced

```
contribution = (component weight ÷ total weight in its section)
             × the section's percentage of the score
             × (rating ÷ top of the rating scale)

score = sum of every component's contribution
```

`explain_performance_review(review_id)` returns one row per rated component
with its weight, its share of the score, the rating, the normalised
percentage, the evidence count and the resulting contribution. **The
contribution column sums to the score.** The review workspace renders exactly
that table, and so does the employee's own view once the review is shared.

`calculate_review_score(review_id)` computes the score from the same rows and
stores the decomposition in `score_breakdown` alongside it, so a historical
review can still be explained even if weights change later.

A worked example, from the development seed:

| Component | Weight | Share | Rating | Contribution |
|---|---:|---:|---:|---:|
| Till accuracy | 3 | 35.00 | 4/5 | 28.0000 |
| Customer service score | 2 | 23.33 | 5/5 | 23.3333 |
| Stock handling training | 1 | 11.67 | 4/5 | 9.3333 |
| Customer focus | 2 | 10.00 | 4/5 | 8.0000 |
| Teamwork | 1.5 | 7.50 | 3/5 | 4.5000 |
| Accountability | 1.5 | 7.50 | 4/5 | 6.0000 |
| Safety and compliance | 1 | 5.00 | 3/5 | 3.0000 |
| **Total** | | **100.00** | | **82.1666** |

## The fairness controls

An unfair ranking is the main risk this module carries (R-011). Five controls
address it, all enforced in the database rather than the interface:

1. **Every goal must be rated** before a review can be finalised. A score
   computed from a partial set is not a fair account of the year.
2. **Top ratings need evidence.** When a cycle sets
   `require_evidence_for_top_ratings`, a rating at the top of the scale with
   fewer than `min_evidence_items` pieces of evidence blocks finalisation.
   The explanation flags every component with no evidence, whatever its score.
3. **Calibration where the cycle requires it.** A calibration session records
   its `comparison_basis` — the ground on which this group of people was
   compared — because comparing people in materially different roles is where
   unfairness usually enters.
4. **Every adjustment carries a reason** of at least ten characters, and the
   originally calculated score is never overwritten. `calculated_score` and
   `calibrated_score` sit side by side, so the difference between what the
   ratings produced and what the panel decided stays visible for good.
5. **Self and manager assessments belong to their authors.** Row level
   security cannot see columns, so a trigger enforces that an employee writes
   only their own self-assessment and an employee can never write their own
   manager score.

## The cycle

```
draft → goal_setting → self_assessment → manager_review
      → calibration → finalised → closed
```

Reviews move `not_started → self_assessment → manager_review →
awaiting_calibration → calibrated → shared → acknowledged → finalised`.

**Sharing is what makes a review visible to the employee.** Before that, row
level security hides it entirely — an in-progress draft is not yet a statement
about someone. Once finalised, scores and ratings are immutable.

## Improvement plans

A plan records the concerns, the support offered, measurable objectives, and
check-ins. Closing one requires all objectives assessed, **at least one
recorded check-in**, and a written outcome — a plan cannot be closed against
someone without evidence that support was actually given.

## Who can do what

| Action | Permission |
|---|---|
| View performance across the company | `performance.read` |
| Run cycles, ratings, finalisation, improvement plans | `performance.manage` |
| Run calibration and adjust ratings | `performance.calibrate` |
| See own goals, reviews and development | `performance.read_own` |
| Export performance data | `performance.export` |

A line manager reaches their own reports through the reporting hierarchy, not
through a company-wide permission — deliberately, so that being a manager does
not mean seeing everybody's reviews (migration 44).
