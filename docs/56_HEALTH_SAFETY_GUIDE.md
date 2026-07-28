# Health and Safety Guide

## Reporting comes first

A near miss is a warning that cost nothing. Anything that discourages
reporting one makes the workplace less safe, so the reporting form is short,
can be submitted anonymously, and never asks who was at fault.

An anonymously reported incident carries no reporter — the database refuses to
store one. The near-miss count is reported alongside a note saying that a high
figure relative to incidents usually indicates *good* reporting, because
otherwise the number reads as bad news and quietly teaches people to stop.

## Injuries are medical data

Injury detail lives in `hse_injuries`, behind `employees.read_medical`, and
not on the incident record. A safety officer sees that someone was injured,
how serious it was, and what has been done. They do not see the diagnosis.

The injured person can always see their own record.

## Root cause, not fault

`hse_investigations` records the immediate cause, the root cause, contributing
factors and **system failures**. Blaming a person is usually where an analysis
stops too early: "the employee was careless" explains nothing and prevents
nothing. The seeded example makes the point — a cut hand whose root cause was
that safety knives were never provided after a layout change.

## The hierarchy of control

`hse_actions.control_level` runs:

```
elimination → substitution → engineering → administrative → PPE
```

in descending order of effectiveness. Recording it makes visible that "remind
staff to be careful" (administrative) and "issue gloves" (PPE) are the weakest
answers available, not the default ones.

**An incident cannot be closed while a corrective action is outstanding.** The
database refuses, because closing it is exactly how actions get lost.

## PPE

`ppe_types` carries a replacement interval; issues default their replacement
date from it. The scheduled job notifies employees 30 days ahead. Fit testing
is recorded where the type requires it.

## Inspections

Inspections carry a score against a maximum, findings with a risk rating, and
a next-due date. A finding can be turned directly into a corrective action, so
an inspection produces work rather than a document.

## Statistics, with their caveats

`hse_statistics(company, from, to)` returns incidents, near misses, injuries,
lost-time injuries, days lost, hours worked, the lost-time injury frequency
rate, and open and overdue actions.

Hours worked come from recorded attendance, so the frequency rate rests on
measured time rather than an assumed headcount. Each measure carries a `note`,
and the interface renders it: the frequency rate is flagged as indicative only
when injuries or hours are few. One injury in a small branch produces a rate
of several hundred per million hours against an industry benchmark in single
digits — a figure that is arithmetically correct and practically meaningless,
and which will be quoted at someone if it is presented without that caveat.

## Return to work

`return_to_work` records the absence, the interview, whether the employee is
fit for full duties, any restrictions and the adjustments agreed. It is
visible to the employee, their manager (who has to make the adjustments) and
medical-permission holders.

## Permissions

| Action | Permission |
|---|---|
| View incidents, actions, inspections | `safety.read` (and company scope) |
| Report an incident or near miss | `safety.report` — held by every employee role |
| Investigate, complete and verify actions | `safety.investigate` |
| Carry out inspections | `safety.inspect` |
| Configure PPE types and manage the module | `safety.manage` |
| See injury detail | `employees.read_medical` |
