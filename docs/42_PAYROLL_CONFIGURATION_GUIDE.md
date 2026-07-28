# Payroll Configuration Guide

> **The system ships with no legal rates.** Every tax band, contribution
> rate, ceiling and threshold is data you enter and approve. The development
> seed contains clearly-labelled placeholders that must never be used to pay
> a real person.

## Structure

```
payroll_groups          frequency, currency, hourly divisor, rounding
  └── payroll_periods        period start/end, payment date, tax year
earning_types           what can be paid, and whether it is taxable
deduction_types         what can be deducted, and whether it reduces tax
statutory_rule_sets     effective-dated tax and contribution rules
  └── tax_bands              progressive bands for a rule version
  └── statutory_rule_assignments   who each rule applies to
```

## Payroll groups

| Field | Purpose |
|---|---|
| `frequency` | monthly / weekly / biweekly / fortnightly — drives annualisation |
| `currency_code` | The run currency |
| `hourly_divisor` | Period salary ÷ divisor = hourly rate for overtime (176 = 22 days × 8 hours) |
| `period_days` | Working days used for unpaid-leave proration |
| `rounding_mode`, `rounding_dp` | half_up / half_even / down / up, and decimal places |

Employees join a group through `employee_payroll_assignments` (effective-dated).

## Earning types

`is_taxable` and `taxable_portion` decide how much of an amount enters
taxable pay (use `taxable_portion` for partly-taxable perks).
`prorate_on_partial_period` decides whether a joiner or an employee with
unpaid days receives the full amount. `affects_social_security` and
`affects_pension` reserve behaviour for contribution bases.

## Deduction types

`category` classifies the deduction. `is_system` marks deductions produced
by the statutory engine (never entered by hand). **`reduces_taxable` is the
important one**: when true, that deduction is subtracted from taxable pay
before income tax is calculated. Pension and medical aid usually set it;
whether social security does is a jurisdictional question — configure it,
do not assume it.

## Statutory rules — the part that must be right

| Field | Meaning |
|---|---|
| `kind` | income_tax / social_security / levy / pension / other. Also the evaluation order: contributions first, income tax next, levies last |
| `calculation` | progressive_bands / percentage / percentage_capped / fixed_amount |
| `basis` | taxable_gross / gross / basic / other_rule_result |
| `employee_rate`, `employer_rate` | Percentages for the percentage kinds |
| `ceiling_amount`, `floor_amount` | Caps and thresholds on the basis |
| `basis_rule_id` | For levies charged on another rule's result |
| `period_basis` | `period` (bands are per pay period) or `annual` (annualised then divided back) |
| `deduction_type_id` | Where the employee portion is posted |
| `effective_from` / `effective_to` | Version window |
| `source_reference` | **Required.** Where the figures came from |
| `approved_by`, `approved_at` | Who authorised them |

### Adding a new rate version

Payroll configuration → Statutory rules → **New version**. Enter the
effective date and the new figures with a source reference. The previous
version closes the day before automatically, so any historical run keeps the
rates it used. Never edit a version that a locked run has already used —
the UI refuses band edits in that case.

### Progressive bands

Each band has `lower_bound`, optional `upper_bound` (null = no limit) and
`rate_percent`. The engine charges each band only on the slice of pay inside
it. If your authority publishes tax *cards* with a cumulative amount per
band, use `cumulative_at_lower` instead and the engine will apply
"cumulative + marginal rate on the excess".

## Employee-level items

- `employee_compensation` — effective-dated basic salary. Never edited:
  changing pay closes the current row and opens a new one, so the table is
  the salary history.
- `employee_recurring_earnings` / `employee_recurring_deductions` — fixed
  amounts or percentages of basic, effective-dated.
- `employee_bank_accounts` — one primary account; updating archives the old
  one. Full account numbers are visible only to `employees.read_bank` and
  payroll processors.
- `employee_statutory_details` — tax number, tax status (standard / exempt /
  non_resident / directive), directive rate, social security and pension
  numbers.

## Before production

1. Obtain the current authorised rates in writing.
2. Enter them as new effective-dated versions with `source_reference` and an
   approver.
3. Perform independent manual calculations for a representative sample.
4. Run a parallel payroll against the trusted existing process.
5. Reconcile every component and total.
6. Obtain payroll, finance, HR and management sign-off.
7. Complete `docs/21_ZIMBABWE_CONFIGURATION_CHECKLIST.md`.
