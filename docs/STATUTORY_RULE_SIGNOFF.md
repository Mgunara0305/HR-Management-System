# Statutory Rule Sign-off

One sheet per rule. Nothing here is filled in, because no rule has been
commissioned. The database enforces most of what these sheets record — the
sheets exist so the same facts are legible to somebody who is not going to run
a query.

**Rule:** none commissioned as at 30 July 2026.

---

## How a rule gets signed off

Three different people, in order. The database refuses any two of them being
the same person unless an emergency override is recorded first (§ *Overrides*
below).

1. **Enter.** Transcribe the figures from the instrument. Attach the instrument
   itself, not a reference to it. Record its publication date.
2. **Verify.** A second person reads the instrument and the entered figures side
   by side and confirms they match — every band boundary and every percentage,
   digit by digit. Verification is not a glance at a screen.
3. **Approve.** A third person, with authority to commit the organisation to
   these figures, authorises their use.

Approval seals the checksum. Any later edit to the figures changes the digest
and is reported as tampering until the rule is re-verified and re-approved.

---

## Sheet template

Copy one per rule.

### Rule: `____________________`

| Field | Value |
|---|---|
| Rule type | PAYE / AIDS_LEVY / NSSA_POBS / ZIMDEF_TRAINING_LEVY / NEC_OR_INDUSTRY_RULE |
| Calculation base | |
| Company scope | Group-wide, or named company |
| Currency | |
| Pay frequency | |
| Effective from | |
| Effective to | |

**Figures.** Attach or transcribe in full — bands with every boundary and rate,
or the employee and employer percentages, plus any ceiling, floor or credit.

| | |
|---|---|
| | |

**Source**

| Field | Value |
|---|---|
| Source reference | Instrument number, title, section |
| Source document | Filename of the copy held on file |
| Published date | |
| Obtained from | The issuing authority, or where the copy came from |

**People**

| Role | Name | Position | Date | Signature |
|---|---|---|---|---|
| Entered by | | | | |
| Verified by | | | | |
| Approved by | | | | |

**Verification statement** — signed by the verifier:

> I have compared every figure recorded above against the source document named
> above. They match. I did not enter these figures and I am not the approver.

**System record** — filled from the database once commissioned:

| Field | Value |
|---|---|
| Version | |
| Checksum | |
| Status | |
| Approved at | |
| `is_test` | must be `false` |
| `is_placeholder` | must be `false` |
| `environment_scope` | must be `production` |

---

## Rules requiring a sheet

Each of these needs its own completed sheet before payroll can be approved.

| Rule type | Sheet | Status |
|---|---|---|
| PAYE | not started | no figures supplied |
| PAYE credits (elderly, disabled, blind, medical aid, medical expense) | not started | no figures supplied |
| AIDS_LEVY | not started | no figures supplied |
| NSSA_POBS | not started | no figures supplied |
| ZIMDEF_TRAINING_LEVY | not started | applicability not confirmed |
| NEC_OR_INDUSTRY_RULE — Acacia Retail | not started | industry council not identified |
| NEC_OR_INDUSTRY_RULE — Baobab Logistics | not started | industry council not identified |
| NEC_OR_INDUSTRY_RULE — Mopani Foods | not started | industry council not identified |

A company with no council contribution still needs a sheet, recording that
decision and who made it. An absent rule should be a decision, not an omission.

---

## Travel policy sheets

Travel rates are company policy, not statute. They are commissioned separately,
with the board minute or policy document in place of an instrument, and they
gate expense payment rather than payroll.

| Policy | Sheet | Status |
|---|---|---|
| Per diem — domestic | not started | no figures supplied |
| Per diem — regional | not started | no figures supplied |
| Per diem — international | not started | no figures supplied |
| Accommodation-provided reduction | not started | no figures supplied |
| Meals-provided reduction | not started | no figures supplied |
| Mileage — base rate | not started | no figures supplied |
| Mileage — taper threshold and rate above | not started | no figures supplied |

---

## Overrides

Recorded waivers of the three-person rule. An override waives **only** that
requirement — never the need for the instrument to be attached.

| Rule | Waived | Reason | Authorised by | Authorised at | Expires | Revoked |
|---|---|---|---|---|---|---|
| *(none in force)* | | | | | | |

An override in force is reported by the readiness gate and named on any
worked-example evidence produced while it applies. It is permitted; it is not
invisible.

---

## Final statutory sign-off

To be completed only when every sheet above is complete and the go-live gate
reports zero blockers.

> The statutory rules configured in this system have each been transcribed from
> the instrument named on their sheet, verified against it by a second person,
> and approved by a third. The go-live gate reports no outstanding blockers. I
> authorise their use to calculate and remit real payroll.

| | Name | Position | Date | Signature |
|---|---|---|---|---|
| Statutory compliance owner | | | | |
| Payroll manager | | | | |
| Finance director | | | | |

**Not signed. No rule is commissioned.**
