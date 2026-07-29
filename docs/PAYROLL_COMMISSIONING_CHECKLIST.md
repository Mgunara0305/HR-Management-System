# Payroll Commissioning Checklist

Payroll cannot be approved, locked, paid, published, journalled or reported to
an authority until every rule it uses is commissioned. That is enforced by the
database, not by this document — but this document is the order to do it in.

**Commissioning is not data entry.** A rate becomes usable only when three
different people have entered, verified and approved it. The database refuses
any two of those being the same person.

Check progress at any point:

```bash
node scripts/run-sql.mjs supabase/checks/readiness.sql
```

---

## 1. Required official documents

Obtain each from the issuing authority or the company's own records. **Not from
a web calculator, a payroll blog, or last year's spreadsheet renamed.** Each one
is recorded against the rule as `source_document` and `source_published_date`,
so a reviewer can go back to it.

| Rule | Document required |
|---|---|
| PAYE | The current tax tables — Finance Act schedule or statutory instrument, with number and date. Must state currency and whether bands are per period or annual. |
| PAYE credits | The instrument setting each credit (elderly, disabled, blind, medical aid, medical expense) and its amount or percentage. |
| AIDS Levy | The instrument setting the percentage, and confirmation it is charged on tax **after** credits. |
| NSSA (POBS) | The contribution notice: employee rate, employer rate, and the insurable earnings ceiling. |
| ZIMDEF | The levy notice, plus confirmation the company is registered and liable. |
| NEC / industry | The relevant council's agreement **for this company's industry**. Do not assume one applies, and do not apply one company's rates to another. |

- [ ] Every document above obtained, dated, and filed where it can be produced on audit
- [ ] Currency confirmed for each (USD, ZWG or both — a dual-currency payroll needs a rule set per currency)
- [ ] Pay frequency confirmed for each (bands stated annually must be converted, and the conversion recorded)

## 2. Required company approvals

- [ ] Travel policy approved, with the board minute or policy reference and date — per diem domestic, regional and international, and any accommodation-provided or meals-provided reductions
- [ ] Mileage policy approved, including any taper threshold and the rate above it
- [ ] The three commissioning roles named in writing: who enters, who verifies, who approves. They must be three different people
- [ ] Approver has authority to commit the organisation to these figures

## 3. Required production accounts

- [ ] Real accounts created through the invitation flow for each commissioning role
- [ ] Seeded `@zimgroup.example` accounts removed — **only after everything else here is done**, because `scripts/remove-dev-accounts.mjs` refuses to run while any rate is uncommissioned:

```bash
node scripts/remove-dev-accounts.mjs
```

- [ ] `system_settings` category `system`, key `environment` set to `production`

## 4. Statutory rule verification

```bash
cp config/statutory-rates.example.json config/statutory-rates.json
node scripts/commission-rates.mjs             # validate, change nothing
node scripts/commission-rates.mjs --confirm   # create as drafts
```

The validator refuses: a template or missing source, a missing source document
or publication date, an unknown rule type or calculation base, an employee rate
on a wage-bill levy, an AIDS levy not based on tax after credits, an NSSA rule
with no ceiling, and bands that start above zero, overlap, leave a gap, or fall
as income rises. It also refuses to commission a rate into a period a completed
payroll run already covers.

Then, for each rule, **by a second person, against the document**:

- [ ] Rule type is correct (PAYE, AIDS_LEVY, NSSA_POBS, ZIMDEF_TRAINING_LEVY, NEC_OR_INDUSTRY_RULE)
- [ ] Calculation base is correct — in particular, AIDS Levy on `tax_after_credits` and ZIMDEF on `wage_bill`
- [ ] Every band boundary and percentage matches the document, read aloud digit by digit
- [ ] Credits match the document, and the period basis (per period or annual) is right
- [ ] NSSA ceiling matches, and is expressed in the same currency and frequency as the earnings it caps
- [ ] Effective date matches the date the instrument takes force, not the date it was entered
- [ ] ZIMDEF carries no employee rate
- [ ] NEC rates are the ones for **this company's** industry

Mark verified, then **by a third person**, approve.

- [ ] `select * from public.statutory_rule_sets` shows every rule `approved` and `is_placeholder = false`
- [ ] `select * from app.production_readiness()` shows no payroll blockers

## 5. Travel policy verification

Travel rates are company policy, not statutory law, and are commissioned
separately with their own approver and policy document.

- [ ] Each per diem amount matches the approved policy
- [ ] Accommodation-provided and meals-provided reductions match
- [ ] Mileage base rate matches; any taper threshold and above-threshold rate match
- [ ] The above-threshold rate is not higher than the base rate — a longer journey must not pay more per kilometre
- [ ] Verified by a second person, approved by a third
- [ ] `select * from app.uncommissioned_travel_rates(<company>)` returns nothing

## 6. Sample payroll comparison

Before any parallel run, check the arithmetic on paper.

- [ ] Finance supplies at least three worked examples: one below the tax threshold, one in a middle band, one above the NSSA ceiling
- [ ] Add one employee entitled to a credit, and one on a tax directive
- [ ] For each, confirm by hand: taxable income, PAYE per band, credits applied, PAYE after credits, AIDS levy on that figure, NSSA capped at the ceiling, net pay
- [ ] Confirm the AIDS levy is calculated on tax **after** credits — this is the single most common modelling error and was wrong in this system until Phase 9
- [ ] Confirm ZIMDEF appears as an employer cost on the run and as no deduction on any payslip

## 7. Parallel payroll testing

- [ ] Run at least two full cycles in parallel with the existing payroll
- [ ] Reconcile per employee, not only in total — offsetting errors cancel in a total
- [ ] Reconcile employer costs separately, including run-level levies
- [ ] Investigate every difference to root cause. A difference "within rounding" is a difference until you know why
- [ ] Have the second cycle reconciled by someone who did not reconcile the first

## 8. Rounding verification

- [ ] Rounding mode and decimal places confirmed per payroll group against company policy
- [ ] Confirm rounding is applied at the same points as the incumbent system — per line, or on the total, but consistently
- [ ] Confirm the sum of payslip lines equals the payslip total, and the sum of payslips equals the run total
- [ ] Confirm a half-cent case rounds the way policy says

## 9. Payslip verification

- [ ] Each statutory line appears under its own label: PAYE, AIDS Levy, NSSA, NEC
- [ ] Credits appear as their own line, not folded silently into the tax figure
- [ ] ZIMDEF does not appear as an employee deduction
- [ ] Year-to-date figures are correct, including tax
- [ ] No `TEST PAYROLL — NOT FOR PAYMENT OR STATUTORY SUBMISSION` banner remains
- [ ] An employee can read their own payslip and nobody else's

## 10. Bank file verification

- [ ] Format confirmed with the bank before the first live run
- [ ] Totals reconcile to the payroll run's net pay
- [ ] Duplicate account detection tested with a deliberate duplicate
- [ ] A test file accepted by the bank's validation, without being paid
- [ ] Confirm the file cannot be generated for an uncommissioned run — the database blocks it, so this should fail loudly

## 11. Statutory report verification

- [ ] PAYE, AIDS levy, NSSA and ZIMDEF returns each reconcile to the payroll run
- [ ] Employee counts match
- [ ] Period codes and dates match the authority's expected format
- [ ] Confirm a return cannot be generated for an uncommissioned run

## 12. Sign-off

Record against each item: name, role, date, and the document version checked.

- [ ] Payroll manager — figures and calculations
- [ ] Finance — reconciliation and rounding
- [ ] HR — payslip presentation and employee communication
- [ ] Whoever is accountable for statutory compliance — rates, returns and deadlines
- [ ] Go-live gate returns zero blockers, captured as evidence with a timestamp

## 13. Rollback

**Before the first live payment**, rollback is redeploy and recommission: no
employee has been paid and nothing is owed to an authority.

**After the first live payment**, there is no rollback of the payroll itself.
Payslips, payroll runs, the leave ledger and audit rows are append-only by
design.

- If a rate was wrong, supersede it with a corrected rule set carrying the right
  effective date. Do not edit the approved rule: the checksum will detect it and
  the correction will not be visible to anyone reviewing later.
- Correct affected employees with an adjustment run, so the original run and the
  correction are both on record.
- If the schema itself must be restored, that is restore-from-backup
  (`docs/67_GO_LIVE_RUNBOOK.md` §4), and every payment made since the backup
  must be reapplied by hand.

- [ ] Rollback route agreed and understood **before** the first payment, not after

---

## Appendix — worked-example scripts

Five scripts prove the calculation bases behave as specified — one per
statutory rule type. Each runs inside a transaction that is rolled back, using
fictional figures chosen so the arithmetic can be checked by hand. None
commissions anything.

```bash
node scripts/verify-paye-bands.mjs
node scripts/verify-aids-levy-base.mjs
node scripts/verify-nssa-ceiling.mjs
node scripts/verify-zimdef-wage-bill.mjs
node scripts/verify-nec-company-scope.mjs
```

Run them again after commissioning real rates — with the real bands, ceiling
and percentages in place they become the arithmetic half of §6, and the figures
they print can go straight into the sign-off evidence.

Each is built around a control, because a single subject proves less than it
appears to:

| Script | What the control rules out |
|---|---|
| PAYE bands | A whole-amount scale looks right at most incomes. Boundary pairs and a net-pay monotonicity check rule out the cliff it would create. The frequency test rules out a twelvefold error from bands stated annually |
| AIDS levy | An employee with no credit shows the base is credits, not an arbitrary subtraction |
| NSSA ceiling | Two employees 4,075.00 apart in gross paying identically shows the contribution has genuinely stopped moving — which a lower rate would not do |
| ZIMDEF | Before-and-after on the whole run shows employer cost rose and no employee's net pay moved at all |
| NEC | A third company with no council contribution, resolved in the same query, rules out a rule leaking group-wide |

Run them again after commissioning. With the real bands, ceiling and
percentages in place they become the arithmetic half of §6, and the tables they
print go straight into the sign-off evidence.
