/**
 * Worked example: are PAYE bands applied marginally?
 *
 * Runs inside a transaction that is rolled back. The seeded bands are
 * development placeholders and remain so; nothing is commissioned.
 *
 * The failure mode this is written against is specific. A progressive scale
 * implemented as "find the band, apply its rate to the whole amount" produces
 * correct-looking figures for most people and a cliff at every boundary, where
 * earning one cent more takes home substantially less. It is easy to write,
 * hard to spot in a spot-check, and catastrophic for the handful of employees
 * who sit near a boundary.
 *
 * So the assertions are not only "the tax is right at these incomes". They are
 * that tax rises monotonically, that **net pay never falls as gross rises**,
 * and that the effective rate stays below the marginal rate — the three
 * properties a marginal scale has and a whole-amount scale does not.
 *
 * The frequency conversion is checked too: bands stated annually against a
 * monthly payroll are a standard source of twelvefold errors.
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

const money = (n) => Number(n).toFixed(2);
const pct = (n) => `${(Number(n) * 100).toFixed(2)}%`;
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

  const { rows: bands } = await client.query(
    `select b.band_order, b.lower_bound, b.upper_bound, b.rate_percent
     from public.tax_bands b
     join public.statutory_rule_sets r on r.id = b.rule_set_id
     where r.code = 'PAYE' order by b.band_order`,
  );

  // Independent implementation, slice by slice.
  const expectedTax = (income) => {
    let tax = 0;
    for (const b of bands) {
      const lo = Number(b.lower_bound);
      const hi = b.upper_bound === null ? Infinity : Number(b.upper_bound);
      if (income <= lo) break;
      tax += ((Math.min(income, hi) - lo) * Number(b.rate_percent)) / 100;
    }
    return Math.round(tax * 100) / 100;
  };
  const marginalRate = (income) => {
    let rate = 0;
    for (const b of bands) {
      if (income > Number(b.lower_bound)) rate = Number(b.rate_percent);
    }
    return rate;
  };
  const topRate = Math.max(...bands.map((b) => Number(b.rate_percent)));

  console.log("\n# PAYE bands in force (seeded placeholder figures)\n");
  for (const b of bands) {
    console.log(
      `  band ${b.band_order}   ${money(b.lower_bound).padStart(9)} – ${
        b.upper_bound === null ? "     open" : money(b.upper_bound).padStart(9)
      }   @ ${Number(b.rate_percent).toFixed(1)}%`,
    );
  }

  // Incomes chosen to sit below the threshold, exactly on every boundary, one
  // cent above each boundary, mid-band, and inside the open-ended top band.
  const INCOMES = [
    0, 250, 300, 300.01, 500, 1000, 1000.01, 2000, 3000, 3000.01, 5000,
    10000, 10000.01, 12000,
  ];

  const results = [];
  for (const income of INCOMES) {
    const { rows } = await client.query(
      `select employee_amount
       from app.calc_statutory(
         (select r from public.statutory_rule_sets r where r.code = 'PAYE'), $1, 12)`,
      [income],
    );
    const actual = Number(rows[0].employee_amount);
    results.push({
      income,
      actual,
      expected: expectedTax(income),
      net: Math.round((income - actual) * 100) / 100,
      naive: Math.round(income * (marginalRate(income) / 100) * 100) / 100,
    });
  }

  console.log("\n# Tax at each income\n");
  console.log(
    "     Income      Engine    By hand         Net   Marginal  Effective   Whole-amount bug",
  );
  console.log(
    "  --------------------------------------------------------------------------------",
  );
  for (const r of results) {
    const eff = r.income > 0 ? r.actual / r.income : 0;
    console.log(
      `  ${money(r.income).padStart(9)} ${money(r.actual).padStart(11)} ${money(
        r.expected,
      ).padStart(10)} ${money(r.net).padStart(11)} ${`${marginalRate(r.income).toFixed(0)}%`.padStart(
        9,
      )} ${pct(eff).padStart(10)} ${money(r.naive).padStart(18)}`,
    );
  }

  // -------------------------------------------------------------------------
  console.log("\n# Assertions\n");

  const mismatches = results.filter((r) => Math.abs(r.actual - r.expected) > 0.005);
  check(
    "Every income matches an independent slice-by-slice walk of the bands",
    mismatches.length === 0,
    mismatches.length
      ? mismatches.map((m) => `${money(m.income)}: ${money(m.actual)} vs ${money(m.expected)}`).join("; ")
      : `${results.length} incomes checked`,
  );

  check(
    "Income within the zero-rated band is not taxed",
    results.find((r) => r.income === 250).actual === 0 &&
      results.find((r) => r.income === 300).actual === 0,
  );

  check(
    "Only the excess above a threshold is taxed, not the whole amount",
    Math.abs(results.find((r) => r.income === 500).actual - 40) < 0.005,
    `500.00 -> 40.00 = 20% of the 200.00 above 300.00, not 20% of 500.00`,
  );

  check(
    "Each band taxes only its own slice",
    Math.abs(results.find((r) => r.income === 2000).actual - 390) < 0.005,
    `2000.00 -> 390.00 = 700 x 20% + 1000 x 25%`,
  );

  check(
    "The open-ended top band applies above its lower bound",
    Math.abs(results.find((r) => r.income === 12000).actual - 3540) < 0.005,
    `12000.00 -> 3540.00 = 2740.00 + 2000 x 40%`,
  );

  // Monotonicity: the properties that distinguish a marginal scale.
  let taxFalls = null, netFalls = null;
  for (let i = 1; i < results.length; i++) {
    if (results[i].actual < results[i - 1].actual - 0.005) {
      taxFalls ??= `${money(results[i - 1].income)} -> ${money(results[i].income)}`;
    }
    if (results[i].net < results[i - 1].net - 0.005) {
      netFalls ??= `${money(results[i - 1].income)} -> ${money(results[i].income)}`;
    }
  }
  check("Tax never falls as income rises", taxFalls === null, taxFalls ?? "");
  check(
    "Net pay never falls as income rises — no cliff at any boundary",
    netFalls === null,
    netFalls ?? "checked across all five bands and every boundary",
  );

  // The specific thing a cliff would look like.
  const at1000 = results.find((r) => r.income === 1000);
  const justOver = results.find((r) => r.income === 1000.01);
  check(
    "One cent over a boundary costs a fraction of a cent, not a band's worth",
    justOver.actual - at1000.actual < 0.01,
    `tax rose ${money(justOver.actual - at1000.actual)}; a whole-amount ` +
      `implementation would have charged ${money(justOver.naive)} instead of ${money(justOver.actual)}`,
  );

  check(
    "The effective rate stays below the marginal rate above the first band",
    results
      .filter((r) => r.income > 300)
      .every((r) => r.actual / r.income < marginalRate(r.income) / 100 - 0.0001),
  );

  check(
    "Nobody pays the top rate on their whole income",
    results.every((r) => r.income === 0 || r.actual / r.income < topRate / 100),
    `highest effective rate ${pct(Math.max(...results.filter((r) => r.income > 0).map((r) => r.actual / r.income)))} against a top marginal rate of ${topRate}%`,
  );

  // -------------------------------------------------------------------------
  // Frequency: bands stated annually against a monthly payroll.
  // -------------------------------------------------------------------------
  await client.query(
    `update public.statutory_rule_sets set period_basis = 'annual' where code = 'PAYE'`,
  );
  const { rows: annualRows } = await client.query(
    `select employee_amount
     from app.calc_statutory(
       (select r from public.statutory_rule_sets r where r.code = 'PAYE'), 1000, 12)`,
  );
  const annualMonthly = Number(annualRows[0].employee_amount);
  const expectedAnnual = Math.round((expectedTax(12000) / 12) * 100) / 100;

  console.log("\n# Frequency conversion\n");
  console.log(`  Monthly pay of 1000.00 against bands stated ANNUALLY:`);
  console.log(`    annualised            ${money(12000)}`);
  console.log(`    tax on that           ${money(expectedTax(12000))}`);
  console.log(`    back to the month     ${money(expectedAnnual)}`);
  console.log(`    engine                ${money(annualMonthly)}`);
  console.log(
    `  Against bands stated PER PERIOD the same pay gives ${money(at1000.actual)} — ` +
      `a ${money(annualMonthly - at1000.actual)} difference.\n`,
  );

  check(
    "Annual bands are annualised, taxed, then converted back to the period",
    Math.abs(annualMonthly - expectedAnnual) < 0.02,
    `${money(annualMonthly)} = ${money(expectedTax(12000))} / 12`,
  );
  check(
    "Stating the frequency wrongly changes the answer, so it must be recorded",
    Math.abs(annualMonthly - at1000.actual) > 1,
    `${money(annualMonthly)} vs ${money(at1000.actual)} on identical bands`,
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
