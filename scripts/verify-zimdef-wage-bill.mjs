/**
 * Worked example: is ZIMDEF charged on the wage bill, and on nobody's payslip?
 *
 * Runs inside a transaction that is rolled back. The rate is a fictional test
 * value; nothing is commissioned.
 *
 * ZIMDEF is the rule that the previous model could not express at all. It is
 * employer-only and charged on the employer's monthly gross wage bill, so it
 * belongs to the payroll run rather than to any person in it. Three things
 * have to hold together, and each would be easy to get wrong on its own:
 *
 *   1. The base is the run's total gross — not one employee's, not a sum of
 *      something else.
 *   2. No employee is deducted anything. Not a small amount: nothing.
 *   3. It is charged once for the run, so recalculating does not accumulate.
 *
 * A per-employee levy at 1/32nd of the rate would satisfy the total while
 * failing (2) and (3), which is why each is asserted separately.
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
const ZIMDEF_RATE = 1.0; // fictional percentage

const money = (n) => Number(n).toFixed(2);
let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} - ${name}${detail ? `  ${detail}` : ""}`);
  if (!ok) failures++;
};

try {
  await client.query("begin");
  await client.query("set local role authenticated");
  await client.query(`select set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify({ sub: "11111111-1111-1111-1111-111111111101", role: "authenticated" }),
  ]);


  // As commissioning evidence this must prove the *real* rules behave, not
  // fabricate rates and report a pass. --evidence refuses while anything is
  // uncommissioned; see scripts/lib/commissioning-guard.mjs.
  if (EVIDENCE_MODE) await requireCommissioned(client, null);

  // Baseline: what the run looks like before ZIMDEF exists, so the effect can
  // be attributed rather than assumed.
  await client.query(`select public.calculate_payroll_run($1)`, [RUN]);
  const { rows: beforeRows } = await client.query(
    `select total_gross, total_deductions, total_employer, total_net, total_cost
     from public.payroll_runs where id = $1`,
    [RUN],
  );
  const before = beforeRows[0];

  // Create the levy. Employer rate only — the type declares no employee
  // component, and commission-rates.mjs refuses an employeeRate on a wage-bill
  // levy, so there is deliberately nowhere to put one.
  await client.query(
    `insert into public.statutory_rule_sets
       (company_id, code, name, rule_type, kind, calculation, basis,
        calculation_base, currency_code, period_basis, pay_frequency,
        jurisdiction, employer_rate, effective_from, entered_by,
        source_reference, status, is_placeholder, is_active)
     values (null, 'ZIMDEF_TEST', 'ZIMDEF manpower development levy',
             'ZIMDEF_TRAINING_LEVY', 'levy', 'percentage', 'gross',
             'wage_bill', 'USD', 'period', 'monthly', 'ZW', $1,
             current_date - 365, '11111111-1111-1111-1111-111111111101',
             'Worked example — fictional figure, not authorised',
             'draft', true, true)`,
    [ZIMDEF_RATE],
  );

  await client.query(`select public.calculate_payroll_run($1)`, [RUN]);

  const { rows: afterRows } = await client.query(
    `select total_gross, total_deductions, total_employer, total_net, total_cost
     from public.payroll_runs where id = $1`,
    [RUN],
  );
  const after = afterRows[0];

  const { rows: wageBillRows } = await client.query(
    `select coalesce(sum(gross), 0) as wage_bill, count(*)::int as employees
     from public.payroll_employee_snapshots where run_id = $1`,
    [RUN],
  );
  const wageBill = Number(wageBillRows[0].wage_bill);
  const employees = wageBillRows[0].employees;
  const expected = Math.round(((wageBill * ZIMDEF_RATE) / 100) * 100) / 100;

  const { rows: levyRows } = await client.query(
    `select c.amount, c.basis_amount, c.snapshot_id, c.code
     from public.payroll_employer_contributions c
     join public.statutory_rule_sets r on r.id = c.rule_set_id
     where c.run_id = $1 and r.code = 'ZIMDEF_TEST'`,
    [RUN],
  );

  const { rows: dedRows } = await client.query(
    `select count(*)::int n, coalesce(sum(d.amount), 0) as total
     from public.payroll_deductions d
     join public.statutory_rule_sets r on r.id = d.rule_set_id
     where d.run_id = $1 and r.code = 'ZIMDEF_TEST'`,
    [RUN],
  );

  // -------------------------------------------------------------------------
  console.log("\n# ZIMDEF rule in force (fictional figure)\n");
  console.log(`  Rule type        ZIMDEF_TRAINING_LEVY`);
  console.log(`  Charged on       wage_bill`);
  console.log(`  Scope            per_run`);
  console.log(`  Employer rate    ${ZIMDEF_RATE.toFixed(2)}%`);
  console.log(`  Employee rate    none — the type has no employee component\n`);

  console.log("# The run\n");
  console.log(`  Employees in the run          ${String(employees).padStart(10)}`);
  console.log(`  Gross wage bill               ${money(wageBill).padStart(10)}   (sum of every snapshot's gross)`);
  console.log(`  ZIMDEF at ${ZIMDEF_RATE}%                  ${money(expected).padStart(10)}\n`);

  console.log("  Figure                     before        after       change");
  console.log("  ----------------------------------------------------------");
  for (const [label, key] of [
    ["Total gross", "total_gross"],
    ["Total deductions", "total_deductions"],
    ["Total employer", "total_employer"],
    ["Total net", "total_net"],
    ["Cost to company", "total_cost"],
  ]) {
    const b = Number(before[key]);
    const a = Number(after[key]);
    console.log(
      `  ${label.padEnd(22)} ${money(b).padStart(11)} ${money(a).padStart(12)} ${money(a - b).padStart(12)}`,
    );
  }
  console.log();

  // -------------------------------------------------------------------------
  console.log("# Assertions\n");

  check(
    "The levy is recorded exactly once for the run",
    levyRows.length === 1,
    `${levyRows.length} row(s) for ${employees} employees`,
  );

  check(
    "It belongs to the run, not to any employee",
    levyRows.length === 1 && levyRows[0].snapshot_id === null,
    `snapshot_id = ${levyRows[0]?.snapshot_id ?? "null"}`,
  );

  check(
    "The basis is the run's gross wage bill",
    levyRows.length === 1 &&
      Math.abs(Number(levyRows[0].basis_amount) - wageBill) < 0.01,
    `${money(levyRows[0]?.basis_amount ?? 0)} = sum of ${employees} employees' gross`,
  );

  check(
    "The amount is the declared rate on that wage bill",
    levyRows.length === 1 && Math.abs(Number(levyRows[0].amount) - expected) < 0.01,
    `${money(levyRows[0]?.amount ?? 0)} = ${ZIMDEF_RATE}% of ${money(wageBill)}`,
  );

  // The claim that matters most for an employee.
  check(
    "No employee is deducted anything for it",
    dedRows[0].n === 0 && Number(dedRows[0].total) === 0,
    `${dedRows[0].n} deduction line(s), total ${money(dedRows[0].total)}`,
  );

  check(
    "No employee's deductions changed at all",
    Math.abs(Number(after.total_deductions) - Number(before.total_deductions)) < 0.01,
    `${money(before.total_deductions)} -> ${money(after.total_deductions)}`,
  );

  check(
    "No employee's net pay changed",
    Math.abs(Number(after.total_net) - Number(before.total_net)) < 0.01,
    `${money(before.total_net)} -> ${money(after.total_net)}`,
  );

  check(
    "The employer total rose by exactly the levy",
    Math.abs(
      Number(after.total_employer) - Number(before.total_employer) - expected,
    ) < 0.01,
    `+${money(Number(after.total_employer) - Number(before.total_employer))}`,
  );

  check(
    "Cost to company rose by exactly the levy",
    Math.abs(Number(after.total_cost) - Number(before.total_cost) - expected) < 0.01,
    `+${money(Number(after.total_cost) - Number(before.total_cost))}`,
  );

  // Recalculation must not accumulate: the engine clears run-level levies
  // before reapplying them.
  await client.query(`select public.calculate_payroll_run($1)`, [RUN]);
  const { rows: again } = await client.query(
    `select count(*)::int n, coalesce(sum(c.amount), 0) as total
     from public.payroll_employer_contributions c
     join public.statutory_rule_sets r on r.id = c.rule_set_id
     where c.run_id = $1 and r.code = 'ZIMDEF_TEST'`,
    [RUN],
  );
  check(
    "Recalculating the run does not charge it twice",
    again[0].n === 1 && Math.abs(Number(again[0].total) - expected) < 0.01,
    `${again[0].n} row, total ${money(again[0].total)}`,
  );

  // And it is still blocked from becoming a payment, because it is a draft.
  const { rows: blocked } = await client.query(
    `select count(*)::int n from app.uncommissioned_rules_for_run($1)
     where code = 'ZIMDEF_TEST'`,
    [RUN],
  );
  check(
    "An uncommissioned ZIMDEF still blocks the run from being paid",
    blocked[0].n === 1,
  );

  console.log(
    `\n# ${failures === 0 ? "All assertions passed" : `${failures} assertion(s) failed`}`,
  );
} finally {
  await client.query("rollback");
  console.log("# Transaction rolled back — nothing was commissioned.");
  await client.end();
}

process.exit(failures === 0 ? 0 : 1);
