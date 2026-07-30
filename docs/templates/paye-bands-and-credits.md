# PAYE — bands and credits

Leave every cell blank until the tax tables are in front of you. Do not
interpolate a missing band, and do not carry one forward from a prior year.

## Bands

State whether these are **per pay period** or **annual**. The engine converts,
but only if told which it was given — the same figures read the wrong way are
out by a factor of twelve.

| Field | Value |
|---|---|
| Currency | |
| Frequency | per period / annual |

| # | Lower bound | Upper bound | Marginal % | Cumulative tax at lower bound (if the table states one) |
|---:|---|---|---|---|
| 1 | 0.00 | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | *(blank = open-ended)* | | |

The validator rejects: a first band not starting at zero, a gap between bands,
an overlap, a rate that falls as income rises, and more than one open-ended
band.

## Credits

| Credit | Amount or % | Per period / annual | Conditions of entitlement | Evidence the employee must provide |
|---|---|---|---|---|
| Elderly person | | | | |
| Disabled person | | | | |
| Blind person | | | | |
| Medical aid contribution | | | | |
| Medical expense | | | | |

Credits reduce PAYE **and therefore reduce the AIDS levy base**. Getting a
credit wrong moves two figures, not one.

## Provenance — required before this can be verified

| Field | Value |
|---|---|
| Instrument title | |
| Reference number | |
| Issuing body | |
| Published on | |
| Effective from | |
| Effective to (blank if open) | |
| Copy held at | path, URL, or physical location |

## People — three different individuals

| Role | Name | Position | Date |
|---|---|---|---|
| Entered by | | | |
| Verified by (read the source, compared digit by digit) | | | |
| Approved by (authority to commit the organisation) | | | |

> The database refuses any two of these being the same person unless an
> emergency override is recorded first. The override waives only that
> requirement — never the attached document.
