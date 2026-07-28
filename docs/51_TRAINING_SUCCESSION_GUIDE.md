# Training, Skills and Succession Guide

## One skills model

`public.skills` is the single catalogue for the whole system — the employee
talent tab and the training module read the same rows. A `company_id` of null
makes an entry group-wide. Proficiency is recorded on the skill's configured
rating scale as `employee_skills.current_level`, alongside
`years_experience`, certification details and expiry.

Phase 2 originally had a smaller version of this table with a fixed 1-to-5
`proficiency` column. Migration 43 reconciled the two rather than keeping two
catalogues that would drift apart; `current_level` supersedes `proficiency`,
and the user-facing forms and import templates still speak of proficiency.

## Gaps are computed, not asserted

`role_skill_requirements` records what a position, grade or department needs.
`analyse_skill_gaps(employee)` compares that against what the employee has
recorded and returns one row per requirement:

| Status | Meaning |
|---|---|
| `met` | At or above the required level |
| `below_required` | Recorded, but short of the requirement |
| `missing` | No record of this skill at all |
| `expired` | Held, but the certificate has lapsed |

An expired certificate is deliberately distinguished from a missing skill:
they call for different action.

## Training

Providers, courses and their skill outcomes are configuration. A course can
declare the skills it teaches and the level it takes them to.

Budgets are held per department per financial year, with committed and spent
amounts. They are restricted to `training.manage` holders — an employee
browsing the training catalogue does not see the budget.

Sessions carry a capacity, and the database refuses to over-fill one; a
waitlisted enrolment is always allowed.

**Recording a pass feeds the skills matrix automatically.** When an enrolment
is marked with a passing result on a course that teaches a skill, a trigger
raises the employee's recorded level (never lowering an already higher one)
and carries across the certificate number and expiry. Nothing is re-keyed, and
the gap analysis reflects the training immediately.

Effectiveness is assessed after the fact — `effectiveness_rating` and a note,
recorded some time later — rather than assumed from attendance.

## Succession

`critical_roles` records why a role matters, what happens if it is vacant, the
vacancy risk, and how many successors it should have. `succession_candidates`
nominates people with a readiness band (`ready_now`, `ready_1_2_years`,
`ready_3_5_years`, `developing`, `not_ready`), their strengths, their
development needs, and optionally the review that supports the judgement — so
a nomination is explainable in the same way a performance score is.

`career_paths` describes routes between positions with typical timescales and
requirements. `employee_career_interests` is the employee's own record of what
they want, which they can maintain themselves.

## Retention risk is a judgement, not a calculation

`retention_assessments` records a risk level, an impact level, **mandatory
reasoning**, and the retention actions agreed. It is deliberately not computed
from a formula.

A number that labels someone a flight risk without a stated basis is exactly
the kind of automated inference about a person that this system should not
make: it would be acted on as fact, it could not be explained to the employee,
and it would quietly encode whatever bias sat in the inputs. A named person
writes down what they observed and what should be done about it.

## Confidentiality

Succession nominations and retention assessments are restricted to
`succession.read` holders. Neither the employee concerned nor their line
manager sees them by default — being discussed as a successor, or as a
retention risk, is not something the system discloses to the subject. The
interface says this plainly on the succession screens.

Career interests work the other way round: they belong to the employee, who
can see and edit their own.

## Who can do what

| Action | Permission |
|---|---|
| View courses, sessions, own enrolments, skills | `training.read` |
| Manage courses, sessions, budgets, results, skill assessments | `training.manage` |
| View critical roles, successors, retention assessments | `succession.read` |
| Manage succession plans, career paths, retention assessments | `succession.manage` |
