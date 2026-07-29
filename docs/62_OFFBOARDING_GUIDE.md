# Offboarding Guide

> Offboarding is where every other module settles up, and where things go
> wrong quietly: an ex-employee still holding a laptop, an account still live
> three months later, a final payment made before anyone checked what was
> owed in either direction.

## Clearance is generated, not typed

`generate_clearance_list(case)` builds the list from what the other modules
**actually record as outstanding**:

| Source | What it produces |
|---|---|
| `asset` | One item per asset the person still holds, naming the tag and the issue date |
| `loan` | The outstanding balance of each active loan, to settle or recover |
| `manual` (advances) | Any unaccounted travel advance balance |
| `leave` | The balance per leave type, stated separately because annual and sick leave settle differently |
| `manual` | The standard items: disable accounts, recover email, return keys, handover, offer an exit interview, calculate final pay |

Each item carries its `source`, so the list is evidence rather than a form
somebody filled in. It can be regenerated as things settle without
duplicating anything.

Waiving an item requires a written reason. Clearing one records who cleared
it and when.

The item's `owner_employee_id` can clear it — usually IT or facilities
rather than HR — without holding `offboarding.manage`.

## Final settlement

Every component is stated separately, because a single "final pay" figure is
impossible for the person receiving it to check:

```
gross      = outstanding salary + leave payment + notice + severance + other
deductions = loan recovery + advance recovery + asset recovery + other
net        = gross − deductions
```

The three totals are derived by trigger and never typed. A negative net is
possible and is shown as such — someone leaving with an unrepaid loan owes
the balance, and clamping it to zero would hide that.

**`approve_final_settlement` refuses while any mandatory clearance item is
open**, naming how many. Once approved, every component is frozen; a
correction is a new decision, not an edit.

## Completion

`complete_offboarding` requires clearance complete and the settlement
approved. It then:

- sets the employment status from the reason (`retirement` → retired,
  `death` → deceased, otherwise terminated);
- **archives the employee record rather than deleting it**, with the reason
  recorded.

The history has to survive the person leaving: payroll records, disciplinary
outcomes and leave ledgers all still refer to them.

## The exit interview

Restricted deliberately. It is visible to the leaver, to offboarding
managers, and to the line manager **only if `share_with_manager` is set** —
which is a choice the leaver makes, because they are frequently describing
that manager. `names_individuals` flags feedback that names people, so
reporting can exclude it.

An interview can be recorded as `declined`. Nobody has to give one.

## Permissions

| Action | Permission |
|---|---|
| View cases and clearance | `offboarding.read` |
| Run offboarding, clear items, calculate settlements | `offboarding.manage` |
| Approve final pay and close the case | `offboarding.approve` |

Approval sits above the people running the process, so the final payment is
checked by someone other than whoever assembled it.
