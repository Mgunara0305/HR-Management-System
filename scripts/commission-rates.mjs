/**
 * Commission authorised payroll and travel rates.
 *
 * Reads config/statutory-rates.json — figures taken from the actual
 * instruments — validates them hard, and applies them in one transaction.
 *
 * The validation is the point. Every figure here decides what a real person is
 * paid or reimbursed, and the failure mode is not a crash: it is somebody
 * being quietly underpaid for months. So this refuses anything it cannot
 * verify rather than doing its best with it:
 *
 *   * a source reference that is missing, or still says "placeholder"
 *   * an approver who is not a real user in the database
 *   * a missing or malformed effective date
 *   * tax bands that do not start at zero, are not contiguous, or overlap
 *   * a rate that is negative, or a percentage above 100
 *   * editing a rate a completed payroll run has already used
 *
 * Usage:
 *   node scripts/commission-rates.mjs            # validate only, changes nothing
 *   node scripts/commission-rates.mjs --confirm  # validate and apply
 */
import { readFileSync, existsSync } from "node:fs";
import pg from "pg";

const CONFIRM = process.argv.includes("--confirm");
const CONFIG = "config/statutory-rates.json";

if (!existsSync(CONFIG)) {
  console.error(
    `${CONFIG} not found.\n\n` +
      `Copy config/statutory-rates.example.json to ${CONFIG} and fill it in\n` +
      `with figures from the authorised instruments. This script will not\n` +
      `invent them: a fabricated tax rate stamped with a source reference is\n` +
      `worse than a placeholder, because the placeholder is honest about being one.`,
  );
  process.exit(1);
}

const cfg = JSON.parse(readFileSync(CONFIG, "utf8"));
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const dbUrl = env
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_DATABASE_URL="))
  ?.slice("SUPABASE_DATABASE_URL=".length)
  .trim();

const problems = [];
const fail = (m) => problems.push(m);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isPlaceholder = (s) =>
  !s || /placeholder|tbc|todo|xxx|as advised|YYYY-MM-DD/i.test(String(s));

// ---------------------------------------------------------------------------
// Validation that needs no database
// ---------------------------------------------------------------------------
if (isPlaceholder(cfg.approverEmail) || !/@/.test(cfg.approverEmail ?? "")) {
  fail("approverEmail is missing or still the template value.");
}

const checkCommon = (label, r) => {
  if (!DATE.test(r.effectiveFrom ?? "")) {
    fail(`${label}: effectiveFrom must be YYYY-MM-DD (got "${r.effectiveFrom}").`);
  }
  if (isPlaceholder(r.sourceReference)) {
    fail(
      `${label}: sourceReference must name the instrument the figure comes ` +
        `from. "${r.sourceReference}" is not a source.`,
    );
  }
};

const checkRate = (label, name, v, { max = null, required = false } = {}) => {
  if (v === null || v === undefined) {
    if (required) fail(`${label}: ${name} is required.`);
    return;
  }
  if (typeof v !== "number" || Number.isNaN(v)) {
    fail(`${label}: ${name} must be a number.`);
  } else if (v < 0) {
    fail(`${label}: ${name} cannot be negative.`);
  } else if (max !== null && v > max) {
    fail(`${label}: ${name} of ${v} exceeds ${max}.`);
  }
};

for (const s of cfg.statutory ?? []) {
  const label = `statutory ${s.code}`;
  checkCommon(label, s);

  if (s.calculation === "banded") {
    const bands = s.bands ?? [];
    if (bands.length === 0) {
      fail(`${label}: a banded rule needs bands.`);
    } else {
      if (Number(bands[0].lowerBound) !== 0) {
        fail(`${label}: the first band must start at 0, not ${bands[0].lowerBound}.`);
      }
      // Every earning must fall in exactly one band. A gap silently taxes
      // nothing; an overlap taxes twice.
      for (let i = 0; i < bands.length; i++) {
        const b = bands[i];
        checkRate(`${label} band ${i + 1}`, "ratePercent", b.ratePercent, {
          max: 100,
          required: true,
        });
        const isLast = i === bands.length - 1;
        if (!isLast) {
          if (b.upperBound === null || b.upperBound === undefined) {
            fail(`${label} band ${i + 1}: only the last band may be open-ended.`);
          } else if (Number(b.upperBound) <= Number(b.lowerBound)) {
            fail(`${label} band ${i + 1}: upperBound must exceed lowerBound.`);
          } else if (Number(bands[i + 1].lowerBound) !== Number(b.upperBound)) {
            fail(
              `${label}: band ${i + 1} ends at ${b.upperBound} but band ${i + 2} ` +
                `starts at ${bands[i + 1].lowerBound} — every amount must fall in ` +
                `exactly one band.`,
            );
          }
        }
      }
    }
  } else {
    checkRate(label, "employeeRate", s.employeeRate, { max: 100 });
    checkRate(label, "employerRate", s.employerRate, { max: 100 });
    if ((s.employeeRate ?? 0) === 0 && (s.employerRate ?? 0) === 0) {
      fail(`${label}: both employee and employer rates are zero — is that intended?`);
    }
    checkRate(label, "ceilingAmount", s.ceilingAmount);
  }
}

for (const p of cfg.perDiem ?? []) {
  const label = `per diem ${p.companyName}/${p.destinationType}`;
  checkCommon(label, p);
  checkRate(label, "dailyAmount", p.dailyAmount, { required: true });
  if (p.dailyAmount === 0) fail(`${label}: dailyAmount is zero.`);
}

for (const m of cfg.mileage ?? []) {
  const label = `mileage ${m.companyName}/${m.vehicleType}`;
  checkCommon(label, m);
  checkRate(label, "ratePerKm", m.ratePerKm, { required: true });
  if (m.ratePerKm === 0) fail(`${label}: ratePerKm is zero.`);
  if (m.thresholdKm != null && m.rateAboveThreshold == null) {
    fail(`${label}: a thresholdKm needs a rateAboveThreshold.`);
  }
  if (m.rateAboveThreshold != null && m.rateAboveThreshold > m.ratePerKm) {
    fail(
      `${label}: the rate above the threshold (${m.rateAboveThreshold}) exceeds ` +
        `the base rate (${m.ratePerKm}) — a longer journey would pay more per km.`,
    );
  }
}

// ---------------------------------------------------------------------------
const client = new pg.Client({
  connectionString: dbUrl,
  ssl: { rejectUnauthorized: false },
});
await client.connect();

// Validation that needs the database
const { rows: approver } = await client.query(
  `select id from auth.users where email = $1`,
  [cfg.approverEmail],
);
if (approver.length === 0) {
  fail(`approverEmail "${cfg.approverEmail}" is not a user in this database.`);
}

for (const s of cfg.statutory ?? []) {
  // Only for entries whose date already parsed: passing an unvalidated value
  // into a date comparison turns a clean list of problems into a stack trace,
  // which is exactly the wrong output for a validation tool.
  if (!DATE.test(s.effectiveFrom ?? "")) continue;

  const { rows } = await client.query(
    `select r.code, count(*) filter (where run.status in ('approved','locked','paid')) as used
     from public.statutory_rule_sets r
     left join public.payroll_runs run on run.calculated_at >= r.effective_from
     where r.code = $1 and r.effective_from = $2
     group by r.code`,
    [s.code, s.effectiveFrom],
  );
  if (rows.length > 0 && Number(rows[0].used) > 0) {
    fail(
      `statutory ${s.code}: a rule set with this exact effective date has been ` +
        `used by ${rows[0].used} completed payroll run(s). Add a new one with a ` +
        `later effectiveFrom instead of editing this.`,
    );
  }
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s) — nothing was changed:\n`);
  for (const p of problems) console.error(`  • ${p}`);
  await client.end();
  process.exit(1);
}

console.log("Validation passed.");

if (!CONFIRM) {
  console.log(
    "\nDry run. Re-run with --confirm to apply.\n" +
      "Then run: node scripts/run-sql.mjs supabase/checks/readiness.sql",
  );
  await client.end();
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Apply, in one transaction
// ---------------------------------------------------------------------------
const approverId = approver[0].id;
let applied = 0;

try {
  await client.query("begin");

  for (const s of cfg.statutory ?? []) {
    // Close any open rule set of the same code that this one supersedes,
    // rather than deleting it: completed runs refer to it.
    await client.query(
      `update public.statutory_rule_sets
       set effective_to = ($2::date - 1), is_active = false
       where code = $1 and effective_to is null and effective_from < $2::date`,
      [s.code, s.effectiveFrom],
    );

    const { rows } = await client.query(
      `insert into public.statutory_rule_sets
         (code, name, kind, calculation, basis, currency_code, period_basis,
          employee_rate, employer_rate, ceiling_amount, effective_from,
          source_reference, approved_by, approved_at, is_active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, now(), true)
       returning id`,
      [
        s.code, s.name, s.kind, s.calculation, s.basis,
        s.currencyCode, s.periodBasis,
        s.employeeRate ?? null, s.employerRate ?? null, s.ceilingAmount ?? null,
        s.effectiveFrom, s.sourceReference, approverId,
      ],
    );
    const ruleId = rows[0].id;

    if (s.calculation === "banded") {
      let cumulative = 0;
      for (const [i, b] of (s.bands ?? []).entries()) {
        await client.query(
          `insert into public.tax_bands
             (rule_set_id, band_order, lower_bound, upper_bound, rate_percent,
              cumulative_at_lower)
           values ($1,$2,$3,$4,$5,$6)`,
          [ruleId, i + 1, b.lowerBound, b.upperBound ?? null, b.ratePercent, cumulative],
        );
        if (b.upperBound != null) {
          cumulative += ((b.upperBound - b.lowerBound) * b.ratePercent) / 100;
        }
      }
    }
    applied++;
    console.log(`  applied statutory ${s.code} effective ${s.effectiveFrom}`);
  }

  for (const p of cfg.perDiem ?? []) {
    const { rows: co } = await client.query(
      `select id from public.companies where name = $1`,
      [p.companyName],
    );
    if (co.length === 0) throw new Error(`Unknown company "${p.companyName}"`);

    await client.query(
      `update public.per_diem_rates set effective_to = ($3::date - 1)
       where company_id = $1 and destination_type = $2 and effective_to is null
         and effective_from < $3::date`,
      [co[0].id, p.destinationType, p.effectiveFrom],
    );
    await client.query(
      `insert into public.per_diem_rates
         (company_id, destination_type, daily_amount, currency_code,
          accommodation_provided_amount, meals_provided_amount,
          effective_from, source_reference, approved_by, approved_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())`,
      [
        co[0].id, p.destinationType, p.dailyAmount, p.currencyCode,
        p.accommodationProvidedAmount ?? null, p.mealsProvidedAmount ?? null,
        p.effectiveFrom, p.sourceReference, approverId,
      ],
    );
    applied++;
    console.log(`  applied per diem ${p.companyName}/${p.destinationType}`);
  }

  for (const m of cfg.mileage ?? []) {
    const { rows: co } = await client.query(
      `select id from public.companies where name = $1`,
      [m.companyName],
    );
    if (co.length === 0) throw new Error(`Unknown company "${m.companyName}"`);

    await client.query(
      `update public.mileage_rates set effective_to = ($3::date - 1)
       where company_id = $1 and vehicle_type = $2 and effective_to is null
         and effective_from < $3::date`,
      [co[0].id, m.vehicleType, m.effectiveFrom],
    );
    await client.query(
      `insert into public.mileage_rates
         (company_id, vehicle_type, rate_per_km, currency_code, threshold_km,
          rate_above_threshold, effective_from, source_reference,
          approved_by, approved_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())`,
      [
        co[0].id, m.vehicleType, m.ratePerKm, m.currencyCode,
        m.thresholdKm ?? null, m.rateAboveThreshold ?? null,
        m.effectiveFrom, m.sourceReference, approverId,
      ],
    );
    applied++;
    console.log(`  applied mileage ${m.companyName}/${m.vehicleType}`);
  }

  await client.query("commit");
  console.log(`\n${applied} rate(s) commissioned.`);
} catch (err) {
  await client.query("rollback");
  console.error(`\nFailed, nothing changed: ${err.message}`);
  await client.end();
  process.exit(1);
}

// Report where the gate stands now.
const { rows: gate } = await client.query(
  `select severity, count(*)::int n from app.production_readiness() group by 1`,
);
console.log("\nGo-live gate:");
for (const g of gate) console.log(`  ${g.n} ${g.severity}(s)`);
if (!gate.some((g) => g.severity === "blocker")) {
  console.log("  no blockers remaining");
}

await client.end();
