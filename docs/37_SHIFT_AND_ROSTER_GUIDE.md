# Shift and Roster Guide

## Shift templates

Defined per company with a code and name, plus:

| Field | Purpose |
|---|---|
| `kind` | `fixed`, `rotating`, `night`, `split`, `weekend`, `on_call`, `standby` |
| `start_time`, `end_time` | Wall-clock times; when the end is not after the start the shift crosses midnight (`crosses_midnight` is derived automatically) |
| `break_minutes`, `paid_break` | Break deduction rules |
| `grace_in_minutes`, `grace_out_minutes` | Tolerance before late / early is recorded |
| `min_rest_hours` | Minimum rest between shifts |
| `overtime_after_minutes` | Threshold before worked time counts as overtime (null = none) |

Shift patterns (`shift_patterns` + `shift_pattern_days`) describe rotations
over a cycle of up to 42 days; a null template on a pattern day is a rest day.

## Building a roster

1. **Rosters & shifts → New roster**: name, optional department, period.
2. Open the editor. Rows are employees, columns are dates (14 at a time,
   paged with `?week=`).
3. Click a cell to assign a shift template or "Rest day".
4. **Publish** when ready.

Publication validates and refuses to proceed when:

- an assignment references an inactive or archived employee, or
- an assignment falls on a day of approved leave.

Double-booking is impossible: a partial unique index allows only one
`assigned` row per employee per date. Publishing again increments the
version and re-notifies affected employees (notifications are keyed per
version, so re-publishing does not spam).

## Shift swaps

1. The employee requests a swap with a colleague from **My attendance**.
2. The colleague **accepts** (only they can).
3. A manager or roster administrator **approves** — participants can never
   approve their own swap.

Approval is atomic: both original assignments become `swapped_out` and two
new `assigned` rows are created, after re-checking that the receiving
employee is not on approved leave that day. The requester may cancel while
the swap is still pending or accepted.

## Rest days and coverage

A day with no assignment (or a null template) is a rest day and derives an
attendance status of `rest_day` rather than an absence. Roster coverage and
shift allocation are reported under **Time reports**.
