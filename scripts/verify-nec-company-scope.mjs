/**
 * Worked example: is the NEC contribution genuinely per company?
 *
 * Runs inside a transaction that is rolled back. The rates are fictional test
 * values; nothing is commissioned.
 *
 * NEC is the rule that must NOT be assumed uniform. Councils differ by
 * industry, rates differ between them, and plenty of employers have none at
 * all. A model that applies one NEC rate group-wide would look correct on a
 * single-company test and quietly overcharge or undercharge everybody else.
 *
 * So this sets up three companies at once — two with different NEC rates and
 * one with none — and resolves the rules for an employee in each. The
 * contrast is the point: the group-wide rules (PAYE, NSSA, AIDS levy) must
 * reach all three employees identically in the same resolution that gives them
 * three different NEC answers.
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

// Fictional rates, deliberately different so a group-wide bug is visible.
const ACACIA_EE = 1.5, ACACIA_ER = 2.0;
const BAOBAB_EE = 0.5, BAOBAB_ER = 0.75;
const ILLUSTRATIVE_GROSS = 1000.0;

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

  const { rows: companies } = await client.query(
    `select id, name from public.companies
     where name in ('Acacia Retail','Baobab Logistics','Mopani Foods')
     order by name`,
  );
  const byName = Object.fromEntries(companies.map((c) => [c.name, c.id]));

  const makeNec = async (companyName, code, ee, er) =>
    client.query(
      `insert into public.statutory_rule_sets
         (company_id, code, name, rule_type, kind, calculation, basis,
          calculation_base, currency_code, period_basis, pay_frequency,
          jurisdiction, employee_rate, employer_rate, effective_from,
          entered_by, source_reference, status, is_placeholder, is_active)
       values ($1, $2, $3, 'NEC_OR_INDUSTRY_RULE', 'levy', 'percentage', 'gross',
               'gross', 'USD', 'period', 'monthly', 'ZW', $4, $5,
               current_date - 365, '11111111-1111-1111-1111-111111111101',
               'Worked example — fictional figures, not authorised',
               'draft', true, true)`,
      [byName[companyName], code, `${companyName} NEC`, ee, er],
    );

  await makeNec("Acacia Retail", "NEC_RETAIL_TEST", ACACIA_EE, ACACIA_ER);
  await makeNec("Baobab Logistics", "NEC_TRANSPORT_TEST", BAOBAB_EE, BAOBAB_ER);
  // Mopani Foods deliberately gets none.

  // One active employee from each company.
  const { rows: subjects } = await client.query(
    `select distinct on (c.name) c.name as company, e.id, e.employee_number
     from public.employees e
     join public.companies c on c.id = e.company_id
     where c.name in ('Acacia Retail','Baobab Logistics','Mopani Foods')
       and e.employment_status = 'active' and e.record_status <> 'archived'
     order by c.name, e.employee_number`,
  );

  console.log("\n# NEC configured per company (fictional figures)\n");
  console.log(`  Acacia Retail      employee ${ACACIA_EE}%  employer ${ACACIA_ER}%`);
  console.log(`  Baobab Logistics   employee ${BAOBAB_EE}%  employer ${BAOBAB_ER}%`);
  console.log(`  Mopani Foods       no council contribution\n`);

  console.log(`# Rules resolved for one employee in each company\n`);

  const resolved = {};
  for (const s of subjects) {
    const { rows: rules } = await client.query(
      `select r.code, r.rule_type, r.employee_rate, r.employer_rate,
              r.company_id is null as group_wide
       from app.resolve_statutory_rules($1, current_date) r
       order by r.rule_type`,
      [s.id],
    );
    resolved[s.company] = rules;

    console.log(`  ${s.company} — ${s.employee_number}`);
    for (const r of rules) {
      const scope = r.group_wide ? "group-wide" : "this company";
      console.log(
        `      ${r.rule_type.padEnd(22)} ${r.code.padEnd(20)} ${scope}`,
      );
    }
    const nec = rules.find((r) => r.rule_type === "NEC_OR_INDUSTRY_RULE");
    if (nec) {
      const ee = (ILLUSTRATIVE_GROSS * Number(nec.employee_rate)) / 100;
      const er = (ILLUSTRATIVE_GROSS * Number(nec.employer_rate)) / 100;
      console.log(
        `      on ${money(ILLUSTRATIVE_GROSS)} gross:  employee ${money(ee)}   employer ${money(er)}`,
      );
    } else {
      console.log(`      on ${money(ILLUSTRATIVE_GROSS)} gross:  no NEC contribution`);
    }
    console.log();
  }

  // -------------------------------------------------------------------------
  console.log("# Assertions\n");

  const necOf = (company) =>
    (resolved[company] ?? []).filter((r) => r.rule_type === "NEC_OR_INDUSTRY_RULE");

  check(
    "Acacia resolves exactly one NEC rule, its own",
    necOf("Acacia Retail").length === 1 &&
      necOf("Acacia Retail")[0].code === "NEC_RETAIL_TEST",
    necOf("Acacia Retail").map((r) => r.code).join(", ") || "none",
  );

  check(
    "Baobab resolves exactly one NEC rule, its own",
    necOf("Baobab Logistics").length === 1 &&
      necOf("Baobab Logistics")[0].code === "NEC_TRANSPORT_TEST",
    necOf("Baobab Logistics").map((r) => r.code).join(", ") || "none",
  );

  check(
    "Mopani resolves no NEC rule at all",
    necOf("Mopani Foods").length === 0,
    `${necOf("Mopani Foods").length} rule(s)`,
  );

  check(
    "Neither company sees the other's NEC rate",
    Number(necOf("Acacia Retail")[0]?.employee_rate) === ACACIA_EE &&
      Number(necOf("Baobab Logistics")[0]?.employee_rate) === BAOBAB_EE,
    `Acacia ${necOf("Acacia Retail")[0]?.employee_rate}%, ` +
      `Baobab ${necOf("Baobab Logistics")[0]?.employee_rate}%`,
  );

  // The contrast that makes the scoping meaningful: in the very same
  // resolution, the group-wide rules reach all three.
  for (const type of ["PAYE", "NSSA_POBS", "AIDS_LEVY"]) {
    const everywhere = ["Acacia Retail", "Baobab Logistics", "Mopani Foods"].every(
      (c) => (resolved[c] ?? []).some((r) => r.rule_type === type),
    );
    check(`${type} reaches all three companies (group-wide)`, everywhere);
  }

  // Employee and employer components are both present and distinct.
  const acaciaNec = necOf("Acacia Retail")[0];
  check(
    "NEC carries both an employee and an employer component",
    Number(acaciaNec.employee_rate) > 0 && Number(acaciaNec.employer_rate) > 0,
    `employee ${acaciaNec.employee_rate}%, employer ${acaciaNec.employer_rate}%`,
  );

  const { rows: calc } = await client.query(
    `select employee_amount, employer_amount, applied_basis
     from app.calc_statutory(
       (select r from public.statutory_rule_sets r where r.code = 'NEC_RETAIL_TEST'),
       $1, 12)`,
    [ILLUSTRATIVE_GROSS],
  );
  check(
    "The employee amount is the company's own rate on gross",
    Math.abs(
      Number(calc[0].employee_amount) - (ILLUSTRATIVE_GROSS * ACACIA_EE) / 100,
    ) < 0.01,
    `${money(calc[0].employee_amount)} = ${ACACIA_EE}% of ${money(ILLUSTRATIVE_GROSS)}`,
  );
  check(
    "The employer amount is separate and at its own rate",
    Math.abs(
      Number(calc[0].employer_amount) - (ILLUSTRATIVE_GROSS * ACACIA_ER) / 100,
    ) < 0.01,
    `${money(calc[0].employer_amount)} = ${ACACIA_ER}% of ${money(ILLUSTRATIVE_GROSS)}`,
  );

  check(
    "NEC is charged on gross, not on a capped or derived figure",
    Math.abs(Number(calc[0].applied_basis) - ILLUSTRATIVE_GROSS) < 0.01,
    `basis ${money(calc[0].applied_basis)}`,
  );

  // The catalogue says so, rather than it being an accident of this data.
  const { rows: meta } = await client.query(
    `select is_company_specific, has_employee_component, has_employer_component
     from public.statutory_rule_types where code = 'NEC_OR_INDUSTRY_RULE'`,
  );
  check(
    "The catalogue declares NEC company-specific with both components",
    meta[0].is_company_specific === true &&
      meta[0].has_employee_component === true &&
      meta[0].has_employer_component === true,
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
