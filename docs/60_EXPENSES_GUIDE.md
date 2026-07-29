# Travel and Expenses Guide

> Per diem and mileage rates are **data, not code** — effective-dated rows
> carrying a source reference and an approver, exactly as the payroll
> statutory rates are (ADR-015). The rates shipped with the development seed
> are labelled placeholders and must be replaced with authorised figures
> before anybody is reimbursed against them.

## Rates

| Table | Holds |
|---|---|
| `per_diem_rates` | Daily amount by destination type and optionally grade, with reduced amounts where accommodation or meals are provided |
| `mileage_rates` | Rate per kilometre by vehicle type, with an optional threshold and a lower rate above it |
| `expense_categories` | What can be claimed, whether a receipt is required, and above what value |

Each rate row carries `effective_from` / `effective_to`, a
`source_reference` and an approver. A rate change is a new row, so a claim
from last quarter keeps the rate that applied then.

## The claimant does not price their own claim

For `per_diem` and `mileage` lines the claimant enters **days** or
**kilometres**. A `before insert` trigger resolves the rate in force on the
line's date and computes the amount, overwriting anything the caller sent.

```
per diem  = days × the rate for the destination type on that date
            (reduced where accommodation or meals were provided)

mileage   = km × rate_per_km
            or, above the threshold:
            threshold × rate_per_km + (km − threshold) × rate_above_threshold
```

Worked example from the development seed, four days in Bulawayo:

| Line | Input | Rate applied | Amount |
|---|---|---|---:|
| Per diem | 4 days | 45.00 domestic | 180.00 |
| Mileage | 880 km | 0.45 to 500 km, then 0.25 | 320.00 |
| Accommodation | receipt | as entered | 240.00 |
| **Total** | | | **740.00** |

Only `receipt` lines carry a typed amount, and those are the ones a receipt
is required for.

## Duplicate detection warns, it does not block

A line matching another of the same employee's lines on date, amount and
category is flagged `is_duplicate_suspected` with a pointer to the line it
matches. Genuine duplicates happen; so do two identical taxi fares on one
day. The reviewer decides, so the database flags rather than refuses.

## Approval

`decide_expense_claim(claim, action, note)` approves, rejects or pays.

- **The claimant cannot approve their own claim**, whatever permissions they
  hold.
- Every line must have been reviewed — `amount_approved` set — before the
  claim can be approved. A partially approved claim gets that status rather
  than being silently reduced.
- A line in a category that requires a receipt, above its threshold, must
  have one attached.
- Once decided, the lines are frozen. A correction is a new claim.

## Travel and advances

A travel request records the trip and whether accommodation or meals are
provided, which feeds the per diem calculation. An advance is money already
paid out: it carries `acquitted_amount` and `refunded_amount`, and an
unaccounted balance appears on the employee's offboarding clearance list.

## Permissions

| Action | Permission |
|---|---|
| Submit own claims | `expenses.claim` (every employee role) |
| View claims | `expenses.read` — own, reports', or company-wide with the permission |
| Approve | `expenses.approve` — managers hold this, and RLS limits which claims they see |
| Configure rates and categories, review lines | `expenses.manage` |
| Release for payment | `expenses.pay` — finance, separate from approval |
