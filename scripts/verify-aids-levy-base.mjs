/**
 * Worked example: is the AIDS levy charged on PAYE after credits?
 *
 * Runs entirely inside a transaction that is rolled back. The figures used are
 * fictional test values chosen to make the arithmetic checkable by hand — they
 * are not commissioned, are never approved beyond the transaction, and nothing
 * survives the rollback.
 *
 * The design point: two employees are calculated side by side under identical
 * rules. One is entitled to a credit; the other is not. If the levy is charged
 * on the correct base, the credited employee's levy basis is their PAYE *minus*
 * the credit, while the control employee's levy basis equals their PAYE exactly.
 * A control matters here — subtracting some arbitrary amount would also make the
 * first employee's figure move.
 */
import { readFileSync } from "node:fs";
import pg from "pg";
import { EVIDENCE_MODE, requireCommissioned } from "./lib/commissioning-guard.mjs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const dbUrl = env
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_DATABASE_URL="))
  ?.slice("SUPABASE_DATABASE_URL=".length)
  .trim();

const client = new pg.Client({
  connectionString: dbUrl,
  ssl: { rejectUnauthorized: false },
});
await client.connect();

const RUN = "f1000004-0000-0000-0000-000000000001";
const CREDIT_AMOUNT = 40.0;   // fictional, per period
const LEVY_RATE = 3.0;        // fictional percentage
const SUBJECT = "ACA-0003";   // gets the credit
const CONTROL = "ACA-0002";   // does not

const money = (n) => Number(n).toFixed(2);
let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} - ${name}${detail ? `  ${detail}` : ""}`);
  if (!ok) failures++;
};

try {
  await client.query("begin");
  await client.query("set local role authenticated");
  await client.query(
    `select set_config('request.jwt.claims', $1, true)`,
    [JSON.stringify({ sub: "11111111-1111-1111-1111-111111111101", role: "authenticated" })],
  );


  // As commissioning evidence this must prove the *real* rules behave, not
  // fabricate rates and report a pass. --evidence refuses while anything is
  // uncommissioned; see scripts/lib/commissioning-guard.mjs.
  if (EVIDENCE_MODE) await requireCommissioned(client, ['PAYE','AIDS_LEVY']);

  // -------------------------------------------------------------------------
  // Commission PAYE and the AIDS levy with test figures.
  // -------------------------------------------------------------------------
  // NSSA is deactivated so the chain is taxable income -> PAYE -> credit ->
  // levy and nothing else moves the numbers. That is a simplification for
  // legibility, not a change to how the levy is calculated.
  await client.query(
    `update public.statutory_rule_sets set is_active = false where code = 'NSSA_POBS'`,
  );

  // Only the levy rate is set. This example does NOT commission the rules, and
  // never needed to: calculation is deliberately open on uncommissioned rates,
  // and it is everything downstream — approval, payment, reporting — that is
  // blocked. An earlier version walked them through verified and approved for
  // no reason, which started failing the moment commissioning required a source
  // instrument, correctly.
  await client.query(
    `update public.statutory_rule_sets set employee_rate = $1 where code = 'AIDS_LEVY'`,
    [LEVY_RATE],
  );

  // The credit belongs to this version of the tax table.
  const { rows: payeRule } = await client.query(
    `select id from public.statutory_rule_sets where code = 'PAYE'`,
  );
  await client.query(
    `insert into public.statutory_rule_credits
       (rule_set_id, credit_type_id, amount, period_basis)
     values ($1, 'ELDERLY', $2, 'period')`,
    [payeRule[0].id, CREDIT_AMOUNT],
  );

  // Only the subject is entitled to it.
  await client.query(
    `insert into public.employee_statutory_credits
       (company_id, employee_id, credit_type_id, effective_from)
     select e.company_id, e.id, 'ELDERLY', current_date - 365
     from public.employees e where e.employee_number = $1`,
    [SUBJECT],
  );

  await client.query(`select public.calculate_payroll_run($1)`, [RUN]);

  // -------------------------------------------------------------------------
  // Read back what the engine actually recorded
  // -------------------------------------------------------------------------
  const { rows } = await client.query(
    `select e.employee_number,
            s.taxable_gross,
            (select d.amount from public.payroll_deductions d
              join public.statutory_rule_sets r on r.id = d.rule_set_id
             where d.snapshot_id = s.id and r.code = 'PAYE') as paye,
            (select coalesce(sum(c.amount), 0) from public.payroll_tax_credits c
             where c.snapshot_id = s.id) as credit,
            (select d.basis_amount from public.payroll_deductions d
              join public.statutory_rule_sets r on r.id = d.rule_set_id
             where d.snapshot_id = s.id and r.code = 'AIDS_LEVY') as levy_basis,
            (select d.amount from public.payroll_deductions d
              join public.statutory_rule_sets r on r.id = d.rule_set_id
             where d.snapshot_id = s.id and r.code = 'AIDS_LEVY') as levy
     from public.payroll_employee_snapshots s
     join public.employees e on e.id = s.employee_id
     where s.run_id = $1 and e.employee_number = any($2)
     order by e.employee_number`,
    [RUN, [SUBJECT, CONTROL]],
  );

  const subject = rows.find((r) => r.employee_number === SUBJECT);
  const control = rows.find((r) => r.employee_number === CONTROL);

  // Independent recomputation of PAYE by walking the bands, so the reported
  // figure is checked against arithmetic rather than against itself.
  const { rows: bands } = await client.query(
    `select b.lower_bound, b.upper_bound, b.rate_percent
     from public.tax_bands b
     join public.statutory_rule_sets r on r.id = b.rule_set_id
     where r.code = 'PAYE' order by b.band_order`,
  );
  const payeFromBands = (taxable) => {
    let tax = 0;
    for (const b of bands) {
      const lo = Number(b.lower_bound);
      const hi = b.upper_bound === null ? Infinity : Number(b.upper_bound);
      if (taxable <= lo) break;
      const slice = Math.min(taxable, hi) - lo;
      tax += (slice * Number(b.rate_percent)) / 100;
    }
    return Math.round(tax * 100) / 100;
  };

  // -------------------------------------------------------------------------
  console.log("\n# Rules in force for this example (fictional figures)\n");
  console.log("  PAYE bands:");
  for (const b of bands) {
    console.log(
      `    ${money(b.lower_bound).padStart(9)} – ${
        b.upper_bound === null ? "     open" : money(b.upper_bound).padStart(9)
      }   @ ${Number(b.rate_percent).toFixed(1)}%`,
    );
  }
  console.log(`  ELDERLY credit: ${money(CREDIT_AMOUNT)} per period`);
  console.log(`  AIDS levy:      ${LEVY_RATE.toFixed(1)}% of PAYE after credits`);
  console.log("  NSSA:           deactivated for legibility\n");

  for (const [label, row] of [
    [`SUBJECT ${SUBJECT} — entitled to the credit`, subject],
    [`CONTROL ${CONTROL} — no credit`, control],
  ]) {
    const taxable = Number(row.taxable_gross);
    const expectedPaye = payeFromBands(taxable);
    const credit = Number(row.credit);
    const afterCredits = Math.round((expectedPaye - credit) * 100) / 100;

    console.log(`# ${label}`);
    console.log(`    Taxable income                ${money(taxable).padStart(10)}`);
    console.log(`    PAYE from the bands           ${money(expectedPaye).padStart(10)}   (recomputed here)`);
    console.log(`    PAYE recorded by the engine   ${money(row.paye).padStart(10)}`);
    console.log(`    Credit applied                ${money(credit).padStart(10)} -`);
    console.log(`    PAYE after credits            ${money(afterCredits).padStart(10)}   <- the levy base`);
    console.log(`    Levy basis recorded           ${money(row.levy_basis).padStart(10)}`);
    console.log(`    AIDS levy at ${LEVY_RATE}%            ${money(row.levy).padStart(10)}`);
    console.log(
      `    Had it used tax BEFORE credits: ${money((expectedPaye * LEVY_RATE) / 100)}` +
        `  (difference ${money(((expectedPaye - afterCredits) * LEVY_RATE) / 100)})\n`,
    );
  }

  // -------------------------------------------------------------------------
  console.log("# Assertions\n");

  const sTaxable = Number(subject.taxable_gross);
  const sPayeExpected = payeFromBands(sTaxable);
  const sCredit = Number(subject.credit);
  const sAfter = Math.round((sPayeExpected - sCredit) * 100) / 100;

  check(
    "PAYE recorded matches an independent walk of the bands",
    Math.abs(Number(subject.paye) - (sPayeExpected - sCredit)) < 0.01,
    `${money(subject.paye)} vs ${money(sPayeExpected - sCredit)} (net of credit)`,
  );

  check(
    "The credit was applied and itemised",
    sCredit === CREDIT_AMOUNT,
    `${money(sCredit)}`,
  );

  check(
    "The levy basis equals PAYE AFTER credits",
    Math.abs(Number(subject.levy_basis) - sAfter) < 0.01,
    `${money(subject.levy_basis)} = ${money(sPayeExpected)} - ${money(sCredit)}`,
  );

  check(
    "The levy basis is NOT PAYE before credits",
    Math.abs(Number(subject.levy_basis) - sPayeExpected) > 0.01,
    `${money(subject.levy_basis)} != ${money(sPayeExpected)}`,
  );

  check(
    "The levy is the declared percentage of that basis",
    Math.abs(Number(subject.levy) - (sAfter * LEVY_RATE) / 100) < 0.01,
    `${money(subject.levy)} = ${LEVY_RATE}% of ${money(sAfter)}`,
  );

  // The control proves the credit is what moved it, not something arbitrary.
  const cCredit = Number(control.credit);
  check(
    "The control employee received no credit",
    cCredit === 0,
    `${money(cCredit)}`,
  );
  check(
    "For the control, the levy basis equals PAYE exactly",
    Math.abs(Number(control.levy_basis) - Number(control.paye)) < 0.01,
    `${money(control.levy_basis)} = ${money(control.paye)}`,
  );

  // A credit shown as its own line while also being inside the PAYE figure is
  // exactly the shape that produces a double count. Reconcile net pay to prove
  // it is recorded once: the PAYE deduction is already net of the credit, and
  // the credit row is a statement of why, not a second adjustment.
  const { rows: recon } = await client.query(
    `select s.gross, s.total_deductions, s.net_pay,
            (select coalesce(sum(d.amount), 0) from public.payroll_deductions d
             where d.snapshot_id = s.id) as deduction_lines,
            (select coalesce(sum(er.amount), 0) from public.payroll_earnings er
             where er.snapshot_id = s.id) as earning_lines
     from public.payroll_employee_snapshots s
     join public.employees e on e.id = s.employee_id
     where s.run_id = $1 and e.employee_number = $2`,
    [RUN, SUBJECT],
  );
  const r0 = recon[0];

  check(
    "Total deductions equals the sum of the deduction lines",
    Math.abs(Number(r0.total_deductions) - Number(r0.deduction_lines)) < 0.01,
    `${money(r0.total_deductions)} = ${money(r0.deduction_lines)}`,
  );

  check(
    "Net pay reconciles: the credit is counted once, inside PAYE",
    Math.abs(
      Number(r0.net_pay) - (Number(r0.earning_lines) - Number(r0.total_deductions)),
    ) < 0.01,
    `${money(r0.net_pay)} = ${money(r0.earning_lines)} - ${money(r0.total_deductions)}`,
  );

  check(
    "The credit does not appear as an earning",
    !(
      await client.query(
        `select exists (
           select 1 from public.payroll_earnings er
           join public.payroll_employee_snapshots s on s.id = er.snapshot_id
           join public.employees e on e.id = s.employee_id
           where s.run_id = $1 and e.employee_number = $2
             and er.amount = $3
         ) as found`,
        [RUN, SUBJECT, CREDIT_AMOUNT],
      )
    ).rows[0].found,
  );

  check(
    "The levy is calculated after PAYE, per the catalogue sequence",
    (
      await client.query(
        `select (select calculation_sequence from public.statutory_rule_types where code='AIDS_LEVY')
              > (select calculation_sequence from public.statutory_rule_types where code='PAYE') as ok`,
      )
    ).rows[0].ok,
  );

  console.log(`\n# ${failures === 0 ? "All assertions passed" : `${failures} assertion(s) failed`}`);
} finally {
  await client.query("rollback");
  console.log("# Transaction rolled back — no rate was commissioned.");
  await client.end();
}

process.exit(failures === 0 ? 0 : 1);
