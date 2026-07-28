# Recruitment Guide

## The chain

```
workforce request → approved headcount → vacancy → posting
   → applications → screening → interviews → checks → offer
   → accepted → employee record + onboarding plan
```

Each step depends on the one before it, and the database enforces that rather
than trusting the interface.

## Workforce requests

A vacancy cannot exist without approved headcount. A request records the role,
the number of people, whether it is budgeted, the justification and the date
it is needed by.

`decide_workforce_request(request, action, note)` approves or rejects.
**Nobody may approve headcount they requested themselves**, whatever
permissions they hold — the check compares the approver against
`requested_by`. Rejecting your own request is allowed; that is just
withdrawing it. A rejection must record a reason.

Approval sits with `recruitment.approve`, which by default is a group HR
grant. Company HR raises requests and runs the pipeline but does not grant
its own headcount.

## Vacancies

A vacancy opens against an approved request, and the vacancies against a
request cannot exceed the headcount that was approved. Both rules are
triggers, so a script or an integration cannot bypass them.

Salary ranges are hidden unless `salary_visible` is set, so a range can be
recorded internally without publishing it.

## Candidates

Candidates are people who do not work here and may never do. Their records
are confidential: only `recruitment.read` holders see them, and **line
managers do not get candidate data through the reporting hierarchy** the way
they get their reports' leave. Each record carries consent, a retention date,
and an optional do-not-hire marker with its reason.

An internal applicant is linked to their employee record through
`candidates.employee_id` rather than duplicated, so the pipeline respects the
employee visibility rules already in place.

## Pipeline and scoring

Stages are configuration (`recruitment_stages`), ordered and typed, not a
hardcoded list. Every stage or status movement is written to
`application_stage_history` automatically by trigger, and that history is
append-only — the pipeline cannot be rewritten after the fact.

Interview scoring works like performance scoring: criteria carry weights and
maximum scores, panellists score each criterion separately, and the database
computes the weighted percentage from the lines. A score outside a
criterion's range is refused. Editing a line recomputes the total, so the
stored figure can never drift from the scores that justify it.

```
weighted % = Σ(score × weight) ÷ Σ(weight × max score) × 100
```

## Offers

An offer moves `draft → pending_approval → approved → issued → accepted`
(or `declined`, `withdrawn`, `expired`, `superseded`). Only one live offer
exists per application; earlier versions are kept.

**The person who prepared an offer cannot approve it.** Once issued, the
salary, title and start date freeze — what the candidate accepted is what the
record says. Changing terms means a new version.

## Conversion (REC-002)

`convert_candidate_to_employee(application)` creates a draft employee record
from the candidate and the accepted offer, links the candidate record to the
new employee, marks the application hired, and increments the vacancy's filled
count — closing the vacancy when it is full. Nothing is re-keyed.

It requires `employees.manage`, and it refuses to run twice on the same
application or without an accepted offer.

The new employee starts as a `draft` record on probation. Building their
onboarding plan is the next step — see the onboarding guide.

## Who can do what

| Action | Permission |
|---|---|
| View vacancies, candidates, applications | `recruitment.read` |
| Manage the pipeline, candidates, offers | `recruitment.manage` |
| Approve headcount and offers | `recruitment.approve` |
| Export recruitment data | `recruitment.export` |
| Convert a candidate to an employee | `employees.manage` |
