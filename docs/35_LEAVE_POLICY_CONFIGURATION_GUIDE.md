# Leave Policy Configuration Guide

## Structure

```
leave_types                 what the leave is (code, name, paid, restriction)
  └── leave_policies             a named policy (group- or company-owned)
        └── leave_policy_rules        effective-dated settings (the real config)
              └── leave_policy_assignments   who the policy applies to
```

Rules are **never edited in place**. Adding a new rule version closes the
previous one the day before the new `effective_from`, so historical
calculations keep using the rule that applied then.

## Resolution order (most specific wins)

1. employee  2. job grade  3. leave group  4. employment type
5. employment category  6. branch  7. company  8. group

Within the same specificity the latest `effective_from` wins.

## Key rule fields

| Field | Meaning |
|---|---|
| `accrual_frequency` | `monthly` (accrues), `annual` (fixed entitlement), `none` (no balance) |
| `accrual_amount` | Days per accrual event — **2.5** for the default annual policy |
| `annual_entitlement_days` | Fixed allowance for `annual` frequency |
| `partial_month_treatment` | `none` / `half` / `full` / `pro_rata_days` |
| `max_balance_days` | Cap; accrual tops up only to the cap |
| `min_request_days`, `max_request_days` | Request size limits |
| `allow_half_day`, `allow_hourly` | Partial-day permissions |
| `notice_days`, `allow_backdate_days`, `max_future_days` | Timing windows |
| `reserve_on_pending` | Whether submission reserves balance |
| `allow_negative`, `max_negative_days` | Negative balance policy |
| `carry_forward_max_days`, `carry_forward_expiry_months` | Year-end carry-over |
| `allow_encashment` | Encashment eligibility |
| `document_required`, `document_required_over_days` | Evidence rules |
| `hr_verification_required` | Adds an HR stage after manager approval |
| `count_weekends`, `count_public_holidays`, `count_rest_days`, `count_shutdown_days` | Day counting |
| `accrue_during_probation` / `_unpaid_leave` / `_suspension` / `_maternity` | Accrual eligibility |
| `min_service_months` | Service qualification |
| `config` (jsonb) | Extension point, e.g. `hours_per_day` |

Type-level settings live on `leave_types`: `code`, `name`, `is_paid`,
`balance_source` (`ledger` or `toil`), `gender_restriction`, `is_archived`.

## Creating a new rule version

Leave administration → Policies → **New rule version**: set the effective
date and the changed fields. The previous version closes automatically and
the change is audited (`leave.rule_created`).

## Assigning a policy

Add a `leave_policy_assignment` with the scope type and reference (company
id, branch id, grade id, employment type code, leave group code, or a single
employee id) and an effective date range.

## Warning

The entitlement figures in `supabase/seed_phase3.sql` are **development
defaults**. Statutory minimums for Zimbabwe must be confirmed by a qualified
adviser and recorded in `docs/21_ZIMBABWE_CONFIGURATION_CHECKLIST.md` before
production use.
