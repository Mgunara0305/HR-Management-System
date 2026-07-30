# AIDS Levy

| Field | Value |
|---|---|
| Percentage | |
| Charged on | **PAYE after credits** — confirm against the instrument |
| Applies where PAYE is zero? | |
| Currency | |
| Frequency | per period / annual |

This is the figure most often modelled wrongly. It is a percentage of the tax
actually payable — not a contribution on gross salary — and the base is net of
credits.

This system computed it on tax *before* credits until Phase 9, which overstated
it for every employee entitled to one. The worked example
`scripts/verify-aids-levy-base.mjs` demonstrates the difference: on a subject
with 442.50 of tax and a 40.00 credit, the levy is 12.08 rather than 13.28.

- [ ] Confirmed against the instrument that the base is tax **after** credits
- [ ] Confirmed whether the levy applies at all when PAYE is nil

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
