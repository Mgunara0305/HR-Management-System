# Onboarding and Probation Guide

## Templates

An onboarding template is a reusable checklist. Each task carries an owner
role (HR, line manager, IT, facilities, finance, the employee), a **due
offset in days from the start date** rather than a fixed date, whether it is
mandatory, whether it requires evidence, and optionally a dependency on
another task in the same template.

Dependencies are validated: a task cannot depend on itself, on a task in
another template, or in a way that forms a loop.

## Plans

`create_onboarding_plan(employee, template, start_date, application)` builds
the plan and its tasks in one transaction. Due dates are computed from the
template offsets against the employee's start date, dependencies are carried
across, and any task with a predecessor starts `blocked` rather than
pretending to be ready.

An employee may have only one live plan.

## Task rules

These are enforced in the database, so they hold from any screen or script:

- A task that requires evidence cannot be completed without an evidence
  document attached.
- A task cannot be completed while the task it depends on is still
  outstanding.
- Waiving a task requires a written reason.
- Settling a task (completing or waiving it) **releases the tasks waiting on
  it** from `blocked` to `pending`, and reopening it blocks them again — so
  the plan never claims a later task is ready on the strength of work that was
  undone.
- The plan's own status follows its tasks: it becomes `in_progress` on the
  first completion and `completed` when nothing is outstanding.

A task's owner may complete their own task; HR manages the plan as a whole.

## Probation

A probation period records its start and end, and every extension keeps the
original end date so the history is visible. Objectives carry a measure and a
weight; check-ins record what was discussed, what the employee said, and what
support was agreed.

`decide_probation(probation, action, note, new_end)` confirms, extends or
fails a probation. It requires:

- **every objective assessed** — no objective may still be `open`;
- **reasoning of at least ten characters**;
- for an extension, a new end date later than the current one.

Confirming moves the employee from `probation` to `active`.

**Failing probation does not end employment.** The record captures the
outcome; dismissal is a separate process with its own approvals, and the
system deliberately does not chain one to the other. The interface says so
plainly at the point of decision.

## Who can do what

| Action | Permission |
|---|---|
| View plans, tasks and probation records | `onboarding.read` |
| Manage templates, plans, tasks and probation decisions | `onboarding.manage` |

The employee and their line manager can see the plan and its progress. A task
owner can complete the task assigned to them without holding
`onboarding.manage`.
