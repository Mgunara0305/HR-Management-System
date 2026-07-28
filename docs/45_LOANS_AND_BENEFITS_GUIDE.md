# Loans, Advances and Benefits

## Loans

A loan moves through `requested → approved → active → settled`, or is
`rejected`/`cancelled`. Requests come from `/payroll/loans` (or from the
employee's own request form where enabled) and carry the principal, the term
in months, the interest rate and the reason.

`decide_employee_loan(loan_id, action, note)` approves or rejects. It:

- refuses **self-approval** — the requester cannot decide their own loan,
  even with the permission, exactly as with payroll runs;
- checks the loan type's limits (maximum principal, maximum term, whether
  interest applies);
- on approval, builds the entire `loan_repayment_schedules` set in one
  transaction — instalment number, due date, principal, interest and total
  per month — so the repayment plan is fixed and auditable from the moment
  it is approved;
- writes an audit entry.

### How repayment interacts with payroll

During calculation, the engine looks for schedule rows with `status =
'scheduled'` whose `due_date` falls in the pay period, and posts each as a
`LOAN` deduction linked back to the schedule row through
`payroll_source_links`.

When the run **locks**, the repayment is realised: a `loan_repayments` row is
inserted (append-only, with an idempotency key so a repeated lock cannot
double-post), the schedule row becomes `paid`, and the loan balance reduces.
When the loan balance reaches zero the loan becomes `settled`.

Reopening a run releases nothing on the loan side — repayments already
posted stay posted; the recalculation sees the instalment as `paid` and does
not deduct it twice. If a repayment genuinely must be reversed, that is a
deliberate correction, not an automatic side effect.

## Salary advances

`salary_advance_requests` is a lighter path for a one-off advance recovered
from the next payroll. Approval creates a single recovery entry rather than
a schedule. The same self-approval prohibition applies.

## Benefits

`benefit_types` describes what the group offers (medical aid, funeral cover,
group life). `benefit_plans` holds the priced options within a type —
employee contribution, employer contribution, and whether either is taxable.
`employee_benefits` enrols an employee on a plan with an effective date and
an optional end date.

Enrolment does not by itself create payroll lines. Link a plan to an
`earning_type` (for a taxable employer-paid benefit) or a `deduction_type`
(for the employee contribution) and the recurring item drives the payroll.
This keeps benefit administration and payroll configuration separate, so
changing a plan's price does not silently change how it is taxed.

## Permissions

| Action | Permission |
|---|---|
| View loans and benefits | `payroll.read` |
| Request a loan on an employee's behalf | `payroll.process` |
| Approve or reject a loan | `payroll.approve` |
| Configure loan and benefit types and plans | `payroll.configure` |

An employee sees their own loan balance and repayment schedule in
self-service. Managers see neither — loans are pay data.
