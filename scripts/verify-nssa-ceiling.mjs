/**
 * Worked example: does the NSSA insurable earnings ceiling actually bind?
 *
 * Runs inside a transaction that is rolled back. Nothing is commissioned; the
 * seeded rate and ceiling are development placeholders and remain so.
 *
 * "The number is smaller than gross" is not evidence of a ceiling — a lower
 * rate would do that too. A ceiling is proved by two properties together:
 *
 *   1. Below it, the contribution tracks earnings.
 *   2. Above it, the contribution stops moving, no matter how far above.
 *
 * So this compares four employees who straddle the ceiling, including two
 * whose gross differs by thousands. If the ceiling binds, those two pay
 * exactly the same.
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
// Chosen to straddle the seeded ceiling: two far above, one just above, one
// just below. The pair either side of the ceiling differ by 26.00 in gross.
const SAMPLE = ["ACA-0001", "ACA-0002", "ACA-0018", "ACA-0026"];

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
  if (EVIDENCE_MODE) await requireCommissioned(client, ['NSSA_POBS']);

  const { rows: ruleRows } = await client.query(
    `select employee_rate, employer_rate, ceiling_amount, calculation, calculation_base
     from public.statutory_rule_sets where code = 'NSSA_POBS'`,
  );
  const rule = ruleRows[0];
  const CEILING = Number(rule.ceiling_amount);
  const EE_RATE = Number(rule.employee_rate);
  const ER_RATE = Number(rule.employer_rate);

  await client.query(`select public.calculate_payroll_run($1)`, [RUN]);

  const { rows } = await client.query(
    `select e.employee_number,
            s.gross,
            (select d.basis_amount from public.payroll_deductions d
              join public.statutory_rule_sets r on r.id = d.rule_set_id
             where d.snapshot_id = s.id and r.code = 'NSSA_POBS') as basis,
            (select d.amount from public.payroll_deductions d
              join public.statutory_rule_sets r on r.id = d.rule_set_id
             where d.snapshot_id = s.id and r.code = 'NSSA_POBS') as employee_amount,
            (select c.amount from public.payroll_employer_contributions c
              join public.statutory_rule_sets r on r.id = c.rule_set_id
             where c.snapshot_id = s.id and r.code = 'NSSA_POBS') as employer_amount
     from public.payroll_employee_snapshots s
     join public.employees e on e.id = s.employee_id
     where s.run_id = $1 and e.employee_number = any($2)
     order by s.gross desc`,
    [RUN, SAMPLE],
  );

  console.log("\n# NSSA rule in force (seeded placeholder figures)\n");
  console.log(`  Calculation      ${rule.calculation}`);
  console.log(`  Charged on       ${rule.calculation_base}`);
  console.log(`  Employee rate    ${EE_RATE.toFixed(2)}%`);
  console.log(`  Employer rate    ${ER_RATE.toFixed(2)}%`);
  console.log(`  Ceiling          ${money(CEILING)}\n`);

  console.log(
    "  Employee     Gross    Capped?   Basis   Employee   Employer   Uncapped would be",
  );
  console.log(
    "  ---------------------------------------------------------------------------",
  );
  for (const r of rows) {
    const gross = Number(r.gross);
    const capped = gross > CEILING;
    const uncapped = Math.round(((gross * EE_RATE) / 100) * 100) / 100;
    console.log(
      `  ${r.employee_number}  ${money(gross).padStart(8)}   ${
        capped ? "capped  " : "under   "
      } ${money(r.basis).padStart(8)} ${money(r.employee_amount).padStart(9)} ${money(
        r.employer_amount,
      ).padStart(10)} ${money(uncapped).padStart(12)}`,
    );
  }
  console.log();

  const byNumber = Object.fromEntries(rows.map((r) => [r.employee_number, r]));
  const highest = byNumber["ACA-0001"];   // 4800.00
  const high = byNumber["ACA-0002"];      // 3150.00
  const justAbove = byNumber["ACA-0018"]; // 725.00
  const justBelow = byNumber["ACA-0026"]; // 699.00

  const expectedCapped = Math.round(((CEILING * EE_RATE) / 100) * 100) / 100;
  const expectedBelow =
    Math.round(((Number(justBelow.gross) * EE_RATE) / 100) * 100) / 100;

  console.log("# Assertions\n");

  // 1. Below the ceiling the contribution tracks earnings.
  check(
    "Below the ceiling, the basis is the employee's own gross",
    Math.abs(Number(justBelow.basis) - Number(justBelow.gross)) < 0.01,
    `${money(justBelow.basis)} = gross ${money(justBelow.gross)}`,
  );
  check(
    "Below the ceiling, the contribution is the rate on that gross",
    Math.abs(Number(justBelow.employee_amount) - expectedBelow) < 0.01,
    `${money(justBelow.employee_amount)} = ${EE_RATE}% of ${money(justBelow.gross)}`,
  );

  // 2. Above it, the basis stops at the ceiling.
  check(
    "Above the ceiling, the basis is the ceiling, not gross",
    Math.abs(Number(justAbove.basis) - CEILING) < 0.01,
    `${money(justAbove.basis)} = ceiling ${money(CEILING)}, gross was ${money(justAbove.gross)}`,
  );
  check(
    "Above the ceiling, the contribution is the rate on the ceiling",
    Math.abs(Number(justAbove.employee_amount) - expectedCapped) < 0.01,
    `${money(justAbove.employee_amount)} = ${EE_RATE}% of ${money(CEILING)}`,
  );
  check(
    "Above the ceiling, it is NOT the rate on gross",
    Math.abs(
      Number(justAbove.employee_amount) -
        (Number(justAbove.gross) * EE_RATE) / 100,
    ) > 0.01,
    `${money(justAbove.employee_amount)} != ${money((Number(justAbove.gross) * EE_RATE) / 100)}`,
  );

  // 3. The property that only a ceiling produces: it stops moving.
  check(
    "Two employees far above the ceiling contribute exactly the same",
    Math.abs(
      Number(highest.employee_amount) - Number(high.employee_amount),
    ) < 0.01,
    `${highest.employee_number} (gross ${money(highest.gross)}) and ${high.employee_number} ` +
      `(gross ${money(high.gross)}) both pay ${money(highest.employee_amount)}`,
  );
  check(
    "…and the same as somebody only just above it",
    Math.abs(
      Number(highest.employee_amount) - Number(justAbove.employee_amount),
    ) < 0.01,
    `gross differs by ${money(Number(highest.gross) - Number(justAbove.gross))}, ` +
      `contribution differs by ${money(
        Math.abs(Number(highest.employee_amount) - Number(justAbove.employee_amount)),
      )}`,
  );

  // 4. A 26.00 rise in gross across the ceiling moves the contribution by
  //    cents, not by the rate — which is the ceiling doing its job.
  const step = Number(justAbove.employee_amount) - Number(justBelow.employee_amount);
  const uncappedStep =
    ((Number(justAbove.gross) - Number(justBelow.gross)) * EE_RATE) / 100;
  check(
    "Crossing the ceiling flattens the contribution",
    step < uncappedStep,
    `gross +${money(Number(justAbove.gross) - Number(justBelow.gross))} raised the ` +
      `contribution by ${money(step)}, not ${money(uncappedStep)}`,
  );

  // 5. The employer side is capped on the same basis, not on gross.
  check(
    "The employer contribution uses the same capped basis",
    Math.abs(
      Number(justAbove.employer_amount) - (CEILING * ER_RATE) / 100,
    ) < 0.01,
    `${money(justAbove.employer_amount)} = ${ER_RATE}% of ${money(CEILING)}`,
  );

  // 6. Nobody anywhere in the run exceeds the ceiling basis.
  const { rows: breaches } = await client.query(
    `select count(*)::int n
     from public.payroll_deductions d
     join public.statutory_rule_sets r on r.id = d.rule_set_id
     where d.run_id = $1 and r.code = 'NSSA_POBS'
       and d.basis_amount > r.ceiling_amount + 0.005`,
    [RUN],
  );
  check(
    "No employee in the run has an NSSA basis above the ceiling",
    breaches[0].n === 0,
    `${breaches[0].n} breach(es) across the whole run`,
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
