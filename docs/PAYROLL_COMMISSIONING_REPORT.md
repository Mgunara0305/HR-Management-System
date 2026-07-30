# Payroll Commissioning Report

**Status:** commissioning package prepared. **No payroll rule is active.** Every
rule set remains in `draft`, every one is marked `is_test`, and the go-live gate
reports 17 blockers.
**Date:** 30 July 2026
**Prepared by:** engineering
**Signed off by:** nobody — see §8 for what is still required.

---

## 1. What this stage did, and did not do

It built the apparatus for commissioning and deliberately left the commissioning
undone. The figures do not exist in this repository, and inventing them would be
the single most damaging thing available: a fabricated rate carrying a source
reference looks authorised to everyone who reads it afterwards.

Built:

- a computed blocker register (§2), queryable rather than narrated
- a hard separation between test and production configuration (§3)
- source-document binding, and an emergency override for separation of duties (§4)
- evidence mode on the five worked examples, which now refuse to run on
  uncommissioned rules (§5)
- an isolated tamper fixture, so test order cannot decide correctness (§6)
- a parallel-payroll comparison with variance control and a sign-off gate (§7)

Not done: entering a single authorised rate.

---

## 2. Blocker register

Generated from `app.commissioning_blockers()`, which computes from the database
rather than being maintained by hand, so it cannot drift from what is true.
Re-run at any time:

```bash
node scripts/run-sql.mjs supabase/checks/readiness.sql
```

The **Blocks** column is the part to read carefully. Not every blocker prevents
everything. A placeholder tax rate stops payroll being approved but not
calculated; a placeholder mileage rate stops an expense being reimbursed and has
nothing to do with payroll; a seeded development account blocks go-live without
blocking any single operation. Recording them all as blocking everything would
have been easier to write and useless for deciding what to do next.

| ID | Description | Affected function | Sev | Env | Owner | Required input | Required evidence | Status | Resolution criteria | Blocks |
|---|---|---|---|---|---|---|---|---|---|---|
| `ACCT-admin` | Seeded development account still present: admin@zimgroup.example | Authentication — these accounts share a documented password | blocker | development | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | open | No user remains whose email matches the seeded development domain | — (blocks go-live only) |
| `ACCT-auditor` | Seeded development account still present: auditor@zimgroup.example | Authentication — these accounts share a documented password | blocker | development | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | open | No user remains whose email matches the seeded development domain | — (blocks go-live only) |
| `ACCT-employee` | Seeded development account still present: employee@zimgroup.example | Authentication — these accounts share a documented password | blocker | development | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | open | No user remains whose email matches the seeded development domain | — (blocks go-live only) |
| `ACCT-grouphr` | Seeded development account still present: grouphr@zimgroup.example | Authentication — these accounts share a documented password | blocker | development | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | open | No user remains whose email matches the seeded development domain | — (blocks go-live only) |
| `ACCT-hr.acacia` | Seeded development account still present: hr.acacia@zimgroup.example | Authentication — these accounts share a documented password | blocker | development | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | open | No user remains whose email matches the seeded development domain | — (blocks go-live only) |
| `ACCT-itadmin` | Seeded development account still present: itadmin@zimgroup.example | Authentication — these accounts share a documented password | blocker | development | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | open | No user remains whose email matches the seeded development domain | — (blocks go-live only) |
| `ACCT-manager` | Seeded development account still present: manager@zimgroup.example | Authentication — these accounts share a documented password | blocker | development | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | open | No user remains whose email matches the seeded development domain | — (blocks go-live only) |
| `ACCT-newstarter` | Seeded development account still present: newstarter@zimgroup.example | Authentication — these accounts share a documented password | blocker | development | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | open | No user remains whose email matches the seeded development domain | — (blocks go-live only) |
| `ACCT-payroll` | Seeded development account still present: payroll@zimgroup.example | Authentication — these accounts share a documented password | blocker | development | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | open | No user remains whose email matches the seeded development domain | — (blocks go-live only) |
| `STAT-AIDS_LEVY` | Statutory rule "AIDS_LEVY" (AIDS_LEVY) is a test record | PAYE, AIDS Levy, NSSA, ZIMDEF and NEC calculation | blocker | development | Payroll manager, with statutory compliance owner as approver | The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date | A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule | open | status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached | approval, locking, payslips, bank file, journals, statutory reporting, payment marking |
| `STAT-NSSA_POBS` | Statutory rule "NSSA_POBS" (NSSA_POBS) is a test record | PAYE, AIDS Levy, NSSA, ZIMDEF and NEC calculation | blocker | development | Payroll manager, with statutory compliance owner as approver | The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date | A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule | open | status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached | approval, locking, payslips, bank file, journals, statutory reporting, payment marking |
| `STAT-PAYE` | Statutory rule "PAYE" (PAYE) is a test record | PAYE, AIDS Levy, NSSA, ZIMDEF and NEC calculation | blocker | development | Payroll manager, with statutory compliance owner as approver | The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date | A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule | open | status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached | approval, locking, payslips, bank file, journals, statutory reporting, payment marking |
| `TRAVEL-MI-MOTORCYCLE` | Mileage rate "motorcycle" for Acacia Retail is a test record | Per diem and mileage pricing on expense claims | blocker | development | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | open | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |
| `TRAVEL-MI-PRIVATE_CAR` | Mileage rate "private_car" for Acacia Retail is a test record | Per diem and mileage pricing on expense claims | blocker | development | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | open | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |
| `TRAVEL-PD-DOMESTIC` | Per diem rate "domestic" for Acacia Retail is a test record | Per diem and mileage pricing on expense claims | blocker | development | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | open | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |
| `TRAVEL-PD-INTERNATIONAL` | Per diem rate "international" for Acacia Retail is a test record | Per diem and mileage pricing on expense claims | blocker | development | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | open | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |
| `TRAVEL-PD-REGIONAL` | Per diem rate "regional" for Acacia Retail is a test record | Per diem and mileage pricing on expense claims | blocker | development | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | open | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |
| `GROUP-Baobab-Logistics` | Company "Baobab Logistics" has no payroll group | Payroll cannot be run for that company at all | warning | all | Payroll manager | A payroll group for the company, or a recorded decision that it is not paid from this system | Either the group exists, or the decision is minuted | open | Every unarchived company has a payroll group, or its exclusion is recorded | — (blocks go-live only) |
| `GROUP-Mopani-Foods` | Company "Mopani Foods" has no payroll group | Payroll cannot be run for that company at all | warning | all | Payroll manager | A payroll group for the company, or a recorded decision that it is not paid from this system | Either the group exists, or the decision is minuted | open | Every unarchived company has a payroll group, or its exclusion is recorded | — (blocks go-live only) |
| `TYPE-NEC_OR_INDUSTRY_RULE` | No rule set exists for statutory type "NEC_OR_INDUSTRY_RULE" | That levy is not applied to anybody | warning | all | Statutory compliance owner | Either the commissioned rule, or confirmation the levy does not apply to this group | The rule set, or a minuted decision that the employer is not liable | open | Every active statutory rule type has a rule set, or is deactivated with a reason | — (blocks go-live only) |
| `TYPE-ZIMDEF_TRAINING_LEVY` | No rule set exists for statutory type "ZIMDEF_TRAINING_LEVY" | That levy is not applied to anybody | warning | all | Statutory compliance owner | Either the commissioned rule, or confirmation the levy does not apply to this group | The rule set, or a minuted decision that the employer is not liable | open | Every active statutory rule type has a rule set, or is deactivated with a reason | — (blocks go-live only) |

**17 blockers, 4 warnings.** Calculation is blocked by none of them — previewing
a configuration is how anybody checks it — and every preview carries the
`TEST PAYROLL — NOT FOR PAYMENT OR STATUTORY SUBMISSION` banner.

---

## 3. Test and development data preserved

Every rule set, travel rate and payroll run in this database is marked
`is_test = true`, and a trigger refuses to let a test record reach `verified`,
`approved`, or `environment_scope = 'production'`:

```
Rule PAYE: a test record cannot be scoped to production. Commission a new
rule from the authorised instrument instead of promoting a fictional one.
```

That guard exists because the realistic failure is not somebody deliberately
promoting a fictional rate. It is a restored dump, a copied configuration file,
or a rule cloned to save typing.

Preserved unchanged: the seeded PAYE bands, the placeholder NSSA and AIDS levy
rules, the fictional `NEC_RETAIL_TEST` and `NEC_TRANSPORT_TEST` built by the
worked examples, and the completed fictional payroll run kept as test history.

---

## 4. Source documents and separation of duties

A rule can no longer be commissioned on a *reference* to a document. The
instrument itself must be attached (`source_document_id`), and that requirement
is not waivable — not by the emergency override, not by anything.

Each commissioned rule carries: source reference, attached document, published
date, effective date, entered by, verified by, approved by, approval timestamp,
version, checksum, status. The checksum is sealed on approval, so a later edit
is detectable rather than silently absorbed.

**Emergency override.** Three people are not always available, and a system with
no override acquires one informally through a shared login. So it exists,
recorded against a named authoriser with a reason of at least twenty characters
and a mandatory expiry, and it is reported for as long as it is in force. It
waives only the three-person rule.

---

## 5. Worked examples in evidence mode

The five scripts have two roles, and conflating them would be dangerous. Run
normally they *construct* fictional rates inside a rolled-back transaction,
which is how the engine was exercised before any real figure existed. Run with
`--evidence` they must instead prove the real rules behave, and refuse
otherwise:

```
EVIDENCE MODE — refusing to run.
  • NSSA_POBS is a test record — fictional configuration is not evidence.
  • NSSA_POBS is still marked as a placeholder.
  • NSSA_POBS is "draft", not approved.
  • NSSA_POBS has no source instrument attached.
```

They refuse on: placeholder, test record, draft, verified-but-not-approved,
expired, not yet effective, missing source document, tampered since approval,
and two rules of the same type in force at once for the same scope.

A worked example that quietly fabricated an approved rate and reported a pass
would be the most misleading artefact in the pack, because it would look exactly
like proof.

---

## 6. Test-order boundary

Suite 29 previously tampered with the shared PAYE bands to prove the checksum
detects edits. Every assertion after that point inherited a corrupted scale, and
the PAYE band tests had to be *moved above it* to pass — which is test order
deciding correctness rather than the code being right.

The tamper test now builds its own throwaway rule (`TAMPER_FIXTURE`) with its own
bands. Two assertions immediately after it confirm the shared PAYE scale is
untouched, so if a future fixture damages it the failure surfaces there rather
than as a wrong figure in an unrelated test twenty lines later.

---

## 7. Parallel payroll

Every other check in this repository compares the engine against arithmetic I
wrote. That catches implementation slips and cannot catch a wrong model: if I
misunderstood a levy, my worked example encodes the same misunderstanding and
agrees enthusiastically. A parallel run is the only test that escapes it.

```bash
node scripts/parallel-payroll.mjs --template > expected.csv
node scripts/parallel-payroll.mjs --load expected.csv --run <uuid> \
  --name "June 2026" --prepared-by "..." --prepared-role "..." --source "..."
node scripts/parallel-payroll.mjs --compare <id>
node scripts/parallel-payroll.mjs --report  <id>
```

Provenance is mandatory — a parallel run whose preparer is unrecorded is not
evidence. Seventeen measures are compared per employee, from basic salary
through to year-to-date balances.

ZIMDEF is deliberately reported as zero per employee. It is charged on the run,
not the person, and apportioning a share of it to an individual would invent a
figure their payslip does not contain; it reconciles at run level instead.

Sign-off is refused while any line is uncompared, or differs without a reason, a
resolution, a reviewer and an approver. Statutory measures carry zero tolerance:
a cent of unexplained PAYE is a cent remitted wrongly.

---

## 8. What is still required

None of this can be supplied by engineering.

### Authorised figures

| Rule | Needed |
|---|---|
| PAYE | Bands (lower, upper, marginal %), currency, whether stated per period or annually, effective date |
| PAYE credits | Amount or percentage for elderly, disabled, blind, medical aid, medical expense |
| AIDS Levy | Percentage, and confirmation it is charged on tax **after** credits |
| NSSA (POBS) | Employee %, employer %, insurable earnings ceiling |
| ZIMDEF | Employer %, and whether each company is registered and liable |
| NEC | Rates **per industry**, per company — or confirmation that none applies |
| Travel | Per diem domestic / regional / international, accommodation and meals reductions, mileage base rate and taper |
| Rounding | Mode and decimal places per payroll group |
| Cutoff | Payroll cutoff dates per period |
| Pension / medical | Scheme configuration where it affects taxable pay |

### Source documents

The instrument itself for each statutory rule, with its publication date. The
board minute or policy document for each travel rate, with its approval date.
Not a web calculator, not a payroll blog, not last year's spreadsheet renamed.

### People

Three different named individuals per rule — one to enter, one to verify against
the document, one to approve — as real accounts created through the invitation
flow. The nine seeded accounts must be removed first, and
`scripts/remove-dev-accounts.mjs` will refuse to do that until everything else
here is complete.

### An independent preparer

Somebody who will produce the parallel-run figures from the instruments and the
incumbent payroll, without reference to this system.

---

## 9. Production activation date

**Not set, and not settable by engineering.** It follows the last sign-off in
`docs/STATUTORY_RULE_SIGNOFF.md` rather than being chosen in advance.

## 10. Named signatories

**None.** No rule has been entered, verified or approved by anybody. The
signatory tables in `docs/STATUTORY_RULE_SIGNOFF.md` are empty by design.

## 11. Rollback

Before the first live payment, rollback is redeploy and recommission: nobody has
been paid and nothing is owed. After it, there is no rollback of the payroll
itself — payslips, runs, the leave ledger and audit rows are append-only by
design. A wrong rate is corrected by superseding it with a new effective-dated
rule plus an adjustment run, so both the original and the correction stay on
record. Full detail in `docs/67_GO_LIVE_RUNBOOK.md` §7.
