/**
 * Parallel payroll comparison.
 *
 * Every other check in this repository compares the engine against arithmetic
 * that I wrote. That catches implementation slips and cannot catch a wrong
 * model: if I misunderstood how a levy works, my worked example encodes the
 * same misunderstanding and agrees enthusiastically.
 *
 * A parallel run is the only test that escapes that, because the expected
 * figures come from somebody else — the payroll officer or accountant working
 * from the instruments and the incumbent payroll. The system is not correct
 * because it matches its own scripts; it is correct when it matches a figure
 * prepared independently of it.
 *
 *   node scripts/parallel-payroll.mjs --template > expected.csv
 *   node scripts/parallel-payroll.mjs --load expected.csv --run <uuid> --name "June 2026"
 *   node scripts/parallel-payroll.mjs --compare <comparison-id>
 *   node scripts/parallel-payroll.mjs --report  <comparison-id>
 *
 * The expected file is filled in by the preparer. Nothing in this script
 * invents an expected value, and the comparison refuses to sign off while any
 * difference lacks a reason, a resolution, a reviewer and an approver.
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1]?.startsWith("--") ? true : args[i + 1]) : null;
};

const MEASURES = [
  "basic_salary", "taxable_earnings", "non_taxable_earnings",
  "paye", "aids_levy", "nssa_employee", "nssa_employer",
  "nec_employee", "nec_employer", "zimdef",
  "other_deductions", "gross_pay", "net_pay", "employer_cost",
  "ytd_gross", "ytd_tax", "ytd_net",
];

if (args.includes("--template")) {
  console.log("employee_number," + MEASURES.join(","));
  console.log(
    "# One row per employee. Fill every column with the figure YOU calculated,",
  );
  console.log(
    "# from the instruments and the incumbent payroll — not from this system.",
  );
  console.log("# Leave a cell blank only if the measure does not apply.");
  process.exit(0);
}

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

const money = (n) => (n === null || n === undefined ? "—" : Number(n).toFixed(2));

/** What the system produced, per employee per measure, for a run. */
async function systemFigures(runId) {
  const { rows } = await client.query(
    `select e.employee_number,
       s.id as snapshot_id,
       s.gross                                  as gross_pay,
       s.taxable_gross                          as taxable_earnings,
       s.net_pay,
       s.cost_to_company                        as employer_cost,
       s.ytd_gross, s.ytd_tax, s.ytd_net,
       coalesce((select sum(er.amount) from public.payroll_earnings er
                 where er.snapshot_id = s.id and er.code = 'BASIC'), 0) as basic_salary,
       coalesce(s.gross - s.taxable_gross, 0)   as non_taxable_earnings,
       coalesce((select d.amount from public.payroll_deductions d
                 join public.statutory_rule_sets r on r.id = d.rule_set_id
                 where d.snapshot_id = s.id and r.rule_type = 'PAYE'), 0) as paye,
       coalesce((select d.amount from public.payroll_deductions d
                 join public.statutory_rule_sets r on r.id = d.rule_set_id
                 where d.snapshot_id = s.id and r.rule_type = 'AIDS_LEVY'), 0) as aids_levy,
       coalesce((select d.amount from public.payroll_deductions d
                 join public.statutory_rule_sets r on r.id = d.rule_set_id
                 where d.snapshot_id = s.id and r.rule_type = 'NSSA_POBS'), 0) as nssa_employee,
       coalesce((select c.amount from public.payroll_employer_contributions c
                 join public.statutory_rule_sets r on r.id = c.rule_set_id
                 where c.snapshot_id = s.id and r.rule_type = 'NSSA_POBS'), 0) as nssa_employer,
       coalesce((select d.amount from public.payroll_deductions d
                 join public.statutory_rule_sets r on r.id = d.rule_set_id
                 where d.snapshot_id = s.id and r.rule_type = 'NEC_OR_INDUSTRY_RULE'), 0) as nec_employee,
       coalesce((select c.amount from public.payroll_employer_contributions c
                 join public.statutory_rule_sets r on r.id = c.rule_set_id
                 where c.snapshot_id = s.id and r.rule_type = 'NEC_OR_INDUSTRY_RULE'), 0) as nec_employer,
       -- ZIMDEF is charged on the run, not the person. Attributing a share of
       -- it to an employee would be inventing a figure the payslip does not
       -- contain, so it is reported as zero per employee and reconciled at
       -- run level instead.
       0::numeric                               as zimdef,
       coalesce((select sum(d.amount) from public.payroll_deductions d
                 left join public.statutory_rule_sets r on r.id = d.rule_set_id
                 where d.snapshot_id = s.id and r.id is null), 0) as other_deductions
     from public.payroll_employee_snapshots s
     join public.employees e on e.id = s.employee_id
     where s.run_id = $1`,
    [runId],
  );
  return Object.fromEntries(rows.map((r) => [r.employee_number, r]));
}

// ---------------------------------------------------------------------------
if (flag("--load")) {
  const csvPath = flag("--load");
  const runId = flag("--run");
  const name = flag("--name") ?? "Parallel run";
  if (!runId) {
    console.error("--load needs --run <payroll run uuid>");
    process.exit(1);
  }

  const { rows: runRows } = await client.query(
    `select r.id, r.company_id, r.reference, p.code as period_code
     from public.payroll_runs r
     left join public.payroll_periods p on p.id = r.period_id
     where r.id = $1`,
    [runId],
  );
  if (runRows.length === 0) {
    console.error(`Unknown payroll run ${runId}`);
    process.exit(1);
  }
  const run = runRows[0];

  const preparedBy = flag("--prepared-by") ?? null;
  const preparedRole = flag("--prepared-role") ?? null;
  const source = flag("--source") ?? null;
  if (!preparedBy || !preparedRole || !source) {
    console.error(
      "--load also needs --prepared-by, --prepared-role and --source.\n" +
        "A parallel run whose provenance is not recorded is not evidence: the\n" +
        "whole point is that these figures came from somewhere other than here.",
    );
    process.exit(1);
  }

  // Read the preparer's file only once the run and the provenance check out, so
  // a bad path cannot mask the more useful complaint.
  const lines = readFileSync(csvPath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.trim().startsWith("#"));
  const header = lines[0].split(",").map((h) => h.trim());
  const measureCols = header.slice(1);

  try {
    await client.query("begin");
    const { rows: cmp } = await client.query(
      `insert into public.parallel_payroll_comparisons
         (company_id, run_id, name, period_label, prepared_by, prepared_role,
          prepared_on, source_description, status)
       values ($1,$2,$3,$4,$5,$6,current_date,$7,'draft')
       returning id`,
      [run.company_id, run.id, name, run.period_code ?? run.reference,
       preparedBy, preparedRole, source],
    );
    const comparisonId = cmp[0].id;

    let loaded = 0;
    for (const line of lines.slice(1)) {
      const cells = line.split(",").map((c) => c.trim());
      const empNo = cells[0];
      const { rows: emp } = await client.query(
        `select id from public.employees where employee_number = $1`, [empNo]);
      if (emp.length === 0) throw new Error(`Unknown employee ${empNo}`);

      for (const [i, measure] of measureCols.entries()) {
        const raw = cells[i + 1];
        if (raw === undefined || raw === "") continue;
        if (!MEASURES.includes(measure)) throw new Error(`Unknown measure "${measure}"`);
        await client.query(
          `insert into public.parallel_payroll_lines
             (comparison_id, employee_id, measure, expected_value)
           values ($1,$2,$3,$4)`,
          [comparisonId, emp[0].id, measure, Number(raw)],
        );
        loaded++;
      }
    }
    await client.query("commit");
    console.log(`Loaded ${loaded} expected value(s) as comparison ${comparisonId}`);
    console.log(`Next: node scripts/parallel-payroll.mjs --compare ${comparisonId}`);
  } catch (err) {
    await client.query("rollback");
    console.error(`Failed, nothing loaded: ${err.message}`);
    process.exit(1);
  }
  await client.end();
  process.exit(0);
}

// ---------------------------------------------------------------------------
if (flag("--compare")) {
  const comparisonId = flag("--compare");
  const { rows: cmp } = await client.query(
    `select * from public.parallel_payroll_comparisons where id = $1`, [comparisonId]);
  if (cmp.length === 0) {
    console.error("Unknown comparison");
    process.exit(1);
  }

  const system = await systemFigures(cmp[0].run_id);
  const { rows: thresholds } = await client.query(`select * from public.variance_thresholds`);
  const tol = Object.fromEntries(
    thresholds.map((t) => [t.measure, {
      abs: Number(t.absolute_tolerance), pct: Number(t.percentage_tolerance),
    }]),
  );

  const { rows: lines } = await client.query(
    `select l.id, l.measure, l.expected_value, e.employee_number
     from public.parallel_payroll_lines l
     join public.employees e on e.id = l.employee_id
     where l.comparison_id = $1`,
    [comparisonId],
  );

  let compared = 0, differing = 0;
  await client.query("begin");
  for (const l of lines) {
    const sys = system[l.employee_number];
    if (!sys) continue;
    const actual = Number(sys[l.measure] ?? 0);
    const expected = Number(l.expected_value);
    const diff = Math.round((actual - expected) * 100) / 100;
    const t = tol[l.measure] ?? { abs: 0, pct: 0 };
    const allowed = Math.max(t.abs, Math.abs(expected) * (t.pct / 100));
    const within = Math.abs(diff) <= allowed;

    await client.query(
      `update public.parallel_payroll_lines
       set actual_value = $2, difference = $3, within_threshold = $4
       where id = $1`,
      [l.id, actual, diff, within],
    );
    compared++;
    if (diff !== 0) differing++;
  }
  await client.query(
    `update public.parallel_payroll_comparisons set status = 'in_review' where id = $1
       and status = 'draft'`,
    [comparisonId],
  );
  await client.query("commit");

  console.log(`Compared ${compared} line(s); ${differing} differ from the expected figure.`);
  console.log(`Report: node scripts/parallel-payroll.mjs --report ${comparisonId}`);
  await client.end();
  process.exit(0);
}

// ---------------------------------------------------------------------------
if (flag("--report")) {
  const comparisonId = flag("--report");
  const { rows: cmp } = await client.query(
    `select * from public.parallel_payroll_comparisons where id = $1`, [comparisonId]);
  if (cmp.length === 0) {
    console.error("Unknown comparison");
    process.exit(1);
  }
  const c = cmp[0];

  console.log(`\n# Parallel payroll — ${c.name}\n`);
  console.log(`  Period            ${c.period_label}`);
  console.log(`  Prepared by       ${c.prepared_by} (${c.prepared_role})`);
  console.log(`  Prepared on       ${String(c.prepared_on).slice(0, 10)}`);
  console.log(`  Independent of    ${c.source_description}`);
  console.log(`  Status            ${c.status}\n`);

  const { rows: lines } = await client.query(
    `select e.employee_number, l.measure, l.expected_value, l.actual_value,
            l.difference, l.within_threshold, l.reason, l.resolution,
            l.reviewed_by, l.approved_by
     from public.parallel_payroll_lines l
     join public.employees e on e.id = l.employee_id
     where l.comparison_id = $1
     order by e.employee_number, l.measure`,
    [comparisonId],
  );

  const diffs = lines.filter((l) => Number(l.difference ?? 0) !== 0);
  console.log(
    `  ${lines.length} line(s) compared, ${diffs.length} with a difference\n`,
  );

  if (diffs.length > 0) {
    console.log(
      "  Employee    Measure                Expected      Actual  Difference  Explained",
    );
    console.log(
      "  ------------------------------------------------------------------------------",
    );
    for (const d of diffs) {
      const explained =
        d.reason && d.resolution && d.reviewed_by && d.approved_by ? "yes" : "NO";
      console.log(
        `  ${d.employee_number.padEnd(11)} ${d.measure.padEnd(22)} ` +
          `${money(d.expected_value).padStart(9)} ${money(d.actual_value).padStart(11)} ` +
          `${money(d.difference).padStart(11)}  ${explained}`,
      );
    }
    console.log();
  }

  const { rows: open } = await client.query(
    `select * from app.parallel_run_open_variances($1)`, [comparisonId]);

  if (open.length === 0) {
    console.log("  No open variances. This comparison can be signed off.\n");
  } else {
    console.log(`  ${open.length} line(s) block sign-off:\n`);
    for (const o of open.slice(0, 20)) {
      console.log(
        `    ${o.employee_number.padEnd(11)} ${o.measure.padEnd(22)} ${o.missing}`,
      );
    }
    if (open.length > 20) console.log(`    … and ${open.length - 20} more`);
    console.log(
      "\n  Zero unexplained variance is the bar. A small difference is not the\n" +
        "  same as an explained one — each needs a reason, a resolution, a\n" +
        "  reviewer and an approver before the run can be signed off.\n",
    );
  }
  await client.end();
  process.exit(open.length === 0 ? 0 : 1);
}

console.error(
  "Usage:\n" +
    "  --template                                    print the CSV the preparer fills in\n" +
    "  --load <csv> --run <uuid> --name <text>       load their figures\n" +
    "        --prepared-by --prepared-role --source  provenance, all required\n" +
    "  --compare <comparison-id>                     run the system and diff\n" +
    "  --report  <comparison-id>                     variance report and sign-off gate",
);
await client.end();
process.exit(1);
