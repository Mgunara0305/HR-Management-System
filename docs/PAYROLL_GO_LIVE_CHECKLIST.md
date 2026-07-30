# Payroll Go-Live Checklist

The single sheet to work down. Everything on it is enforced somewhere — by the
database, by a script, or by a signature — so an unticked box is a real
obstacle rather than an administrative one.

**Current position: 17 blockers, 0 of 6 stages complete, no rule commissioned.**

```bash
node scripts/run-sql.mjs supabase/checks/readiness.sql   # exits non-zero while blocked
```

---

## Stage 1 — Obtain (owner: statutory compliance)

- [ ] PAYE tax tables: bands, currency, per-period or annual, effective date
- [ ] PAYE credit values: elderly, disabled, blind, medical aid, medical expense
- [ ] AIDS levy percentage, confirmed as charged on tax **after** credits
- [ ] NSSA employee rate, employer rate, insurable earnings ceiling
- [ ] ZIMDEF rate, and per-company confirmation of registration and liability
- [ ] NEC agreement **per industry**, per company — or a minuted decision that
      none applies
- [ ] Travel policy: per diem by destination, accommodation and meals
      reductions, mileage base and taper, with the board minute
- [ ] Rounding mode and decimal places per payroll group
- [ ] Payroll cutoff dates per period
- [ ] Every document above filed where it can be produced on audit

> Not from a web calculator, a payroll blog, or last year's spreadsheet renamed.

## Stage 2 — People and environment (owner: IT and HR)

- [ ] Three different named individuals identified per rule: enter, verify, approve
- [ ] Real accounts created for them through the invitation flow
- [ ] `system_settings` → `system` / `environment` set to `production`
- [ ] Seeded accounts removed — refuses until Stage 1 and 3 are done:
      `node scripts/remove-dev-accounts.mjs --confirm`
- [ ] No fictional email domain remains

## Stage 3 — Commission (owner: payroll manager)

- [ ] `config/statutory-rates.json` completed from the instruments
- [ ] `node scripts/commission-rates.mjs` passes validation
- [ ] `node scripts/commission-rates.mjs --confirm` creates the drafts
- [ ] Source instrument **attached** to each rule, not merely referenced
- [ ] Each rule verified by a second person, against the document, digit by digit
- [ ] Each rule approved by a third person
- [ ] Travel rates commissioned separately, against the policy document
- [ ] `docs/STATUTORY_RULE_SIGNOFF.md` sheet completed per rule
- [ ] No emergency override in force, or each one recorded and justified
- [ ] Readiness gate reports zero payroll and expense blockers

## Stage 4 — Prove (owner: payroll manager and finance)

- [ ] All five worked examples pass in evidence mode:
      `node scripts/verify-paye-bands.mjs --evidence` and the other four
- [ ] Their output captured into `docs/PARALLEL_PAYROLL_RESULTS.md`
- [ ] Parallel cycle 1 loaded, compared, every variance explained
- [ ] Parallel cycle 2 loaded, compared, reconciled by a different person
- [ ] Zero unexplained variance across both
- [ ] The sample covers every case listed in PARALLEL_PAYROLL_RESULTS §"What a
      run must demonstrate" — below threshold, band boundary, NSSA ceiling,
      credit, directive, ZIMDEF, NEC and no-NEC, joiner, leaver, YTD continuity
- [ ] Rounding confirmed: payslip lines sum to the payslip, payslips sum to the run
- [ ] Bank file format confirmed with the bank, and a test file accepted
- [ ] Statutory returns reconcile to the run

## Stage 5 — Deploy (owner: engineering and IT)

- [ ] Migrations replay clean into the production database
      (`node scripts/rehearse-migrations.mjs`)
- [ ] Seeds **not** run against production
- [ ] Environment variables set server-side; service role key not exposed
- [ ] Storage bucket private
- [ ] Scheduled jobs configured (see `docs/67_GO_LIVE_RUNBOOK.md` §3)
- [ ] Backup restore tested into a separate project, recovery time recorded
- [ ] Monitoring in place for failed jobs, auth failures, export volume and
      unsafe assistant ratings

## Stage 6 — Authorise (owner: leadership)

- [ ] `docs/STATUTORY_RULE_SIGNOFF.md` final sign-off signed
- [ ] `docs/PARALLEL_PAYROLL_RESULTS.md` sign-off signed
- [ ] Rollback route understood **before** the first payment, not after
- [ ] Production activation date agreed and recorded
- [ ] Readiness gate reports **zero blockers**

---

## What is blocked until then

Enforced by trigger, not by policy. Attempting any of these on a run whose rules
are uncommissioned raises an error naming the rules at fault.

| Operation | Blocked |
|---|---|
| Payroll calculation | **No** — previewing a configuration is how it gets checked |
| Payroll approval | Yes |
| Payroll locking | Yes |
| Marking payroll paid | Yes |
| Payslip publication | Yes |
| Bank payment file generation | Yes |
| Accounting journal | Yes |
| Statutory return generation | Yes |
| Expense payment (travel rates) | Yes |

Every preview carries:

> **TEST PAYROLL — NOT FOR PAYMENT OR STATUTORY SUBMISSION**

---

## Stop conditions

Halt and reconvene if any of these occur:

- A variance cannot be explained to root cause. "Within rounding" is not an
  explanation until you know why it rounds differently.
- A rule needs an emergency override for more than one rule, or the override is
  extended.
- The second parallel cycle disagrees with the first about the same employee.
- Anybody proposes copying a figure from the system into the expected column.
- A blocker is closed by editing the register rather than by fixing the thing.
