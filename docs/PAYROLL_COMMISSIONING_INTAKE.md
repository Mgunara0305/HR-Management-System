# Payroll Commissioning Intake

**17 blockers and 4 warnings outstanding as at 2026-07-30.**
No payroll rule is active. Every rule set is `draft`, every one is marked
`is_test`, and production payroll is blocked by trigger rather than by policy.

This document is generated from the live register. Regenerate it rather than
editing it:

```bash
node scripts/generate-intake.mjs
```

Grouped by what has to be **collected**, because that is the question the person
holding this list is trying to answer. A statutory rule appears twice — under
figures and under source documents — on purpose: both must arrive before it
closes, and they are two separate things to come back with.

---

## Summary

| # | Intake category | Owner | Blockers | Warnings |
|---|---|---|---:|---:|
| 10 | **Statutory figures** | Statutory compliance owner, with the payroll manager entering | 3 | 2 |
| 20 | **Statutory source documents** | Statutory compliance owner | 3 | 2 |
| 30 | **Company policies** | Finance, with the policy approver signing | 5 | 0 |
| 40 | **Real accounts and separation of duties** | IT administrator and HR | 9 | 0 |
| 50 | **Independent parallel payroll** | Payroll officer or accountant, independent of engineering | 0 | 0 |
| 60 | **Infrastructure and production readiness** | Engineering and IT | 0 | 2 |

Nothing in a later category can be completed before the ones above it. The
sequence is a real dependency, not a preference.

---

## 10. Statutory figures

The rates, bands, ceilings and credits themselves, transcribed from the instruments that set them.

**Owner:** Statutory compliance owner, with the payroll manager entering

| ID | Item | Owner | Required input | Required evidence | Resolution criteria | Blocks |
|---|---|---|---|---|---|---|
| `STAT-AIDS_LEVY` | Statutory rule "AIDS_LEVY" (AIDS_LEVY) is a test record | Payroll manager, with statutory compliance owner as approver | The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date | A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule | status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached | approval, locking, payslips, bank file, journals, statutory reporting, payment marking |
| `STAT-NSSA_POBS` | Statutory rule "NSSA_POBS" (NSSA_POBS) is a test record | Payroll manager, with statutory compliance owner as approver | The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date | A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule | status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached | approval, locking, payslips, bank file, journals, statutory reporting, payment marking |
| `STAT-PAYE` | Statutory rule "PAYE" (PAYE) is a test record | Payroll manager, with statutory compliance owner as approver | The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date | A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule | status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached | approval, locking, payslips, bank file, journals, statutory reporting, payment marking |
| `TYPE-NEC_OR_INDUSTRY_RULE` | No rule set exists for statutory type "NEC_OR_INDUSTRY_RULE" | Statutory compliance owner | Either the commissioned rule, or confirmation the levy does not apply to this group | The rule set, or a minuted decision that the employer is not liable | Every active statutory rule type has a rule set, or is deactivated with a reason | — (go-live only) |
| `TYPE-ZIMDEF_TRAINING_LEVY` | No rule set exists for statutory type "ZIMDEF_TRAINING_LEVY" | Statutory compliance owner | Either the commissioned rule, or confirmation the levy does not apply to this group | The rule set, or a minuted decision that the employer is not liable | Every active statutory rule type has a rule set, or is deactivated with a reason | — (go-live only) |


## 20. Statutory source documents

The instruments themselves, held on file. A reference to a document is not the document, and the attachment requirement cannot be waived — not by the emergency override, not by anything.

**Owner:** Statutory compliance owner

| ID | Item | Owner | Required input | Required evidence | Resolution criteria | Blocks |
|---|---|---|---|---|---|---|
| `STAT-AIDS_LEVY` | Statutory rule "AIDS_LEVY" (AIDS_LEVY) is a test record | Payroll manager, with statutory compliance owner as approver | The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date | A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule | status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached | approval, locking, payslips, bank file, journals, statutory reporting, payment marking |
| `STAT-NSSA_POBS` | Statutory rule "NSSA_POBS" (NSSA_POBS) is a test record | Payroll manager, with statutory compliance owner as approver | The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date | A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule | status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached | approval, locking, payslips, bank file, journals, statutory reporting, payment marking |
| `STAT-PAYE` | Statutory rule "PAYE" (PAYE) is a test record | Payroll manager, with statutory compliance owner as approver | The authorised figures from the instrument that sets them: bands, rates, ceilings, credits, currency, pay frequency and effective date | A copy of the instrument held on file, its publication date recorded, and the names of the three people who entered, verified and approved the rule | status = approved, is_placeholder = false, is_test = false, checksum intact, and a source document attached | approval, locking, payslips, bank file, journals, statutory reporting, payment marking |
| `TYPE-NEC_OR_INDUSTRY_RULE` | No rule set exists for statutory type "NEC_OR_INDUSTRY_RULE" | Statutory compliance owner | Either the commissioned rule, or confirmation the levy does not apply to this group | The rule set, or a minuted decision that the employer is not liable | Every active statutory rule type has a rule set, or is deactivated with a reason | — (go-live only) |
| `TYPE-ZIMDEF_TRAINING_LEVY` | No rule set exists for statutory type "ZIMDEF_TRAINING_LEVY" | Statutory compliance owner | Either the commissioned rule, or confirmation the levy does not apply to this group | The rule set, or a minuted decision that the employer is not liable | Every active statutory rule type has a rule set, or is deactivated with a reason | — (go-live only) |


## 30. Company policies

Travel rates, rounding and cutoff. Set by the company rather than by statute, so authorised by a board minute or policy document rather than an instrument.

**Owner:** Finance, with the policy approver signing

| ID | Item | Owner | Required input | Required evidence | Resolution criteria | Blocks |
|---|---|---|---|---|---|---|
| `TRAVEL-MI-MOTORCYCLE` | Mileage rate "motorcycle" for Acacia Retail is a test record | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |
| `TRAVEL-MI-PRIVATE_CAR` | Mileage rate "private_car" for Acacia Retail is a test record | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |
| `TRAVEL-PD-DOMESTIC` | Per diem rate "domestic" for Acacia Retail is a test record | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |
| `TRAVEL-PD-INTERNATIONAL` | Per diem rate "international" for Acacia Retail is a test record | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |
| `TRAVEL-PD-REGIONAL` | Per diem rate "regional" for Acacia Retail is a test record | Finance, with the policy approver as signatory | The authorised amounts from the approved travel policy: per diem by destination type, any accommodation or meals reductions, mileage base rate and taper | The board minute or policy document that authorises the amounts, and its approval date | status = approved, is_placeholder = false, is_test = false, policy document and approval date recorded | expense payment |


## 40. Real accounts and separation of duties

Three different named people per rule — one to enter, one to verify against the document, one to approve — as real accounts. The nine seeded accounts must go first.

**Owner:** IT administrator and HR

| ID | Item | Owner | Required input | Required evidence | Resolution criteria | Blocks |
|---|---|---|---|---|---|---|
| `ACCT-admin` | Seeded development account still present: admin@zimgroup.example | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | No user remains whose email matches the seeded development domain | — (go-live only) |
| `ACCT-auditor` | Seeded development account still present: auditor@zimgroup.example | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | No user remains whose email matches the seeded development domain | — (go-live only) |
| `ACCT-employee` | Seeded development account still present: employee@zimgroup.example | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | No user remains whose email matches the seeded development domain | — (go-live only) |
| `ACCT-grouphr` | Seeded development account still present: grouphr@zimgroup.example | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | No user remains whose email matches the seeded development domain | — (go-live only) |
| `ACCT-hr.acacia` | Seeded development account still present: hr.acacia@zimgroup.example | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | No user remains whose email matches the seeded development domain | — (go-live only) |
| `ACCT-itadmin` | Seeded development account still present: itadmin@zimgroup.example | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | No user remains whose email matches the seeded development domain | — (go-live only) |
| `ACCT-manager` | Seeded development account still present: manager@zimgroup.example | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | No user remains whose email matches the seeded development domain | — (go-live only) |
| `ACCT-newstarter` | Seeded development account still present: newstarter@zimgroup.example | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | No user remains whose email matches the seeded development domain | — (go-live only) |
| `ACCT-payroll` | Seeded development account still present: payroll@zimgroup.example | IT administrator | Real accounts created through the invitation flow for everyone who needs access | The account list showing no address at the seeded domain, and the readiness gate reporting no access blockers | No user remains whose email matches the seeded development domain | — (go-live only) |


## 50. Independent parallel payroll

Expected figures prepared from the instruments and the incumbent payroll, by somebody who has not seen this system's output. The only check that can catch a wrong model rather than a wrong implementation.

**Owner:** Payroll officer or accountant, independent of engineering

> **Sequenced behind other work.** Cannot begin until statutory figures and company policies are commissioned — there is nothing meaningful to compare against while the rates are placeholders.

*No outstanding items in the register for this category.*

The parallel run is not represented as a register row because it cannot be
started yet — there is nothing meaningful to compare while every rate is a
placeholder. It becomes the gate the moment the statutory categories close, and
it is enforced independently: `app.parallel_run_open_variances()` blocks
sign-off while any line is uncompared or differs without a reason, a
resolution, a reviewer and an approver.

Tracked in `docs/PARALLEL_PAYROLL_RESULTS.md`. Template at
`docs/templates/parallel-payroll-workbook.csv`.


## 60. Infrastructure and production readiness

Staging project, storage privacy, scheduled jobs, backup restore, monitoring.

**Owner:** Engineering and IT

| ID | Item | Owner | Required input | Required evidence | Resolution criteria | Blocks |
|---|---|---|---|---|---|---|
| `GROUP-Baobab-Logistics` | Company "Baobab Logistics" has no payroll group | Payroll manager | A payroll group for the company, or a recorded decision that it is not paid from this system | Either the group exists, or the decision is minuted | Every unarchived company has a payroll group, or its exclusion is recorded | — (go-live only) |
| `GROUP-Mopani-Foods` | Company "Mopani Foods" has no payroll group | Payroll manager | A payroll group for the company, or a recorded decision that it is not paid from this system | Either the group exists, or the decision is minuted | Every unarchived company has a payroll group, or its exclusion is recorded | — (go-live only) |


---

## Templates

Blank, and deliberately so. Nothing in `docs/templates/` contains a figure,
because a plausible number in a template gets copied.

| Template | For |
|---|---|
| `paye-bands-and-credits.md` | PAYE bands, credits |
| `nssa.md` | Employee rate, employer rate, insurable earnings ceiling |
| `aids-levy.md` | Percentage, and its calculation base |
| `zimdef.md` | Employer rate, per-company liability |
| `nec-by-company.md` | Council rates per company and industry |
| `per-diem.md` | Domestic, regional, international, provided-meal reductions |
| `mileage.md` | Base rate, taper threshold, rate above |
| `rounding-policy.md` | Mode and decimal places per payroll group |
| `payroll-cutoff-dates.md` | Cutoff and pay dates per period |
| `parallel-payroll-workbook.csv` | Independent expected figures |

## What happens when a category closes

Nothing automatically. Closing a blocker means changing the database so the
register stops reporting it — commissioning a rule, removing an account,
creating a payroll group. Editing this document does not close anything, and a
blocker that disappears from here without the underlying change is a blocker
that was hidden rather than fixed.

Re-run to confirm:

```bash
node scripts/run-sql.mjs supabase/checks/readiness.sql
node scripts/generate-intake.mjs
```
