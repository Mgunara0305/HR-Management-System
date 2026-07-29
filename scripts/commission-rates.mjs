/**
 * Commission authorised payroll and travel configuration.
 *
 * Reads config/statutory-rates.json, validates it hard, and creates the rules
 * **as drafts**. Applying is not commissioning: a rate becomes usable only
 * after a second person verifies it and a third approves it, which the
 * database enforces. This script exists to get figures in accurately, not to
 * bless them.
 *
 * Statutory rates and travel rates are handled separately throughout, because
 * they are fixed by different people using different documents: an instrument
 * outside the company, versus the company's own policy.
 *
 *   node scripts/commission-rates.mjs             # validate only
 *   node scripts/commission-rates.mjs --confirm   # apply as draft
 */
import { readFileSync, existsSync } from "node:fs";
import pg from "pg";

const CONFIRM = process.argv.includes("--confirm");
const CONFIG = "config/statutory-rates.json";

if (!existsSync(CONFIG)) {
  console.error(
    `${CONFIG} not found.\n\n` +
      `Copy config/statutory-rates.example.json to ${CONFIG} and fill it in\n` +
      `from the authorised instruments. This script will not invent figures: a\n` +
      `fabricated tax rate carrying a source reference is worse than a\n` +
      `placeholder, because the placeholder is honest about being one.`,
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
const isTemplate = (s) =>
  !s || !String(s).trim() ||
  /placeholder|tbc|todo|as advised|YYYY-MM-DD|^e\.g\.|yourcompany\.example/i.test(String(s));

const num = (label, name, v, { max = null, required = false, allowZero = true } = {}) => {
  if (v === null || v === undefined) {
    if (required) fail(`${label}: ${name} is required.`);
    return;
  }
  if (typeof v !== "number" || Number.isNaN(v)) fail(`${label}: ${name} must be a number.`);
  else if (v < 0) fail(`${label}: ${name} cannot be negative.`);
  else if (!allowZero && v === 0) fail(`${label}: ${name} is zero.`);
  else if (max !== null && v > max) fail(`${label}: ${name} of ${v} exceeds ${max}.`);
};

if (isTemplate(cfg.enteredByEmail) || !/@/.test(cfg.enteredByEmail ?? "")) {
  fail("enteredByEmail is missing or still the template value.");
}

// ---------------------------------------------------------------------------
// Statutory
// ---------------------------------------------------------------------------
const FREQ = ["daily", "weekly", "fortnightly", "monthly", "annual"];

for (const s of cfg.statutory ?? []) {
  const label = `statutory ${s.code ?? "(no code)"}`;
  if (!s.code) fail(`${label}: code is required.`);
  if (!s.ruleType) fail(`${label}: ruleType is required.`);
  if (!s.calculationBase) fail(`${label}: calculationBase is required.`);
  if (!DATE.test(s.effectiveFrom ?? "")) {
    fail(`${label}: effectiveFrom must be YYYY-MM-DD (got "${s.effectiveFrom}").`);
  }
  if (!FREQ.includes(s.payFrequency)) {
    fail(`${label}: payFrequency must be one of ${FREQ.join(", ")}.`);
  }
  if (isTemplate(s.sourceReference)) {
    fail(`${label}: sourceReference must name the instrument. "${s.sourceReference}" is not a source.`);
  }
  if (isTemplate(s.sourceDocument)) {
    fail(`${label}: sourceDocument must identify the copy of the instrument held on file.`);
  }
  if (!DATE.test(s.sourcePublishedDate ?? "")) {
    fail(`${label}: sourcePublishedDate must be the date the instrument was published.`);
  }
  if (!s.currencyCode) fail(`${label}: currencyCode is required.`);

  // ZIMDEF and anything else charged on the wage bill is employer-only.
  if (s.calculationBase === "wage_bill") {
    if (s.employeeRate) {
      fail(
        `${label}: a levy charged on the wage bill is employer-only — it must ` +
          `not carry an employeeRate. Deducting it from an employee would be wrong.`,
      );
    }
    num(label, "employerRate", s.employerRate, { max: 100, required: true, allowZero: false });
  }

  // The AIDS levy must chain off a PAYE rule, on tax after credits.
  if (s.ruleType === "AIDS_LEVY") {
    if (s.calculationBase !== "tax_after_credits") {
      fail(
        `${label}: the AIDS levy is charged on PAYE after credits. ` +
          `calculationBase must be "tax_after_credits", not "${s.calculationBase}".`,
      );
    }
    if (!s.basisRuleCode) {
      fail(`${label}: basisRuleCode must name the PAYE rule this levy is charged on.`);
    }
    num(label, "employeeRate", s.employeeRate, { max: 100, required: true, allowZero: false });
  }

  if (s.ruleType === "NSSA_POBS") {
    num(label, "employeeRate", s.employeeRate, { max: 100, allowZero: false });
    num(label, "employerRate", s.employerRate, { max: 100, allowZero: false });
    num(label, "ceilingAmount", s.ceilingAmount, { required: true, allowZero: false });
  }

  // Bands
  if (s.calculation === "progressive_bands") {
    const bands = s.bands ?? [];
    if (bands.length === 0) fail(`${label}: a banded rule needs bands.`);
    else {
      if (Number(bands[0].lowerBound) !== 0) {
        fail(`${label}: the first band must start at 0, not ${bands[0].lowerBound}.`);
      }
      let previousRate = -1;
      for (let i = 0; i < bands.length; i++) {
        const b = bands[i];
        const bl = `${label} band ${i + 1}`;
        num(bl, "ratePercent", b.ratePercent, { max: 100, required: true });

        // Rates must not fall as income rises. A decrease is almost always a
        // transcription error, and it would make a raise reduce take-home pay.
        if (b.ratePercent < previousRate) {
          fail(
            `${bl}: rate ${b.ratePercent}% is lower than the band below it ` +
              `(${previousRate}%). A progressive scale should not fall as income rises.`,
          );
        }
        previousRate = b.ratePercent;

        const isLast = i === bands.length - 1;
        if (!isLast) {
          if (b.upperBound === null || b.upperBound === undefined) {
            fail(`${bl}: only the last band may be open-ended.`);
          } else if (Number(b.upperBound) <= Number(b.lowerBound)) {
            fail(`${bl}: upperBound must exceed lowerBound.`);
          } else {
            const next = Number(bands[i + 1].lowerBound);
            if (next > Number(b.upperBound)) {
              fail(
                `${label}: gap between band ${i + 1} (ends ${b.upperBound}) and ` +
                  `band ${i + 2} (starts ${next}). Income in the gap would be untaxed.`,
              );
            } else if (next < Number(b.upperBound)) {
              fail(
                `${label}: overlap between band ${i + 1} (ends ${b.upperBound}) and ` +
                  `band ${i + 2} (starts ${next}). Income in the overlap would be taxed twice.`,
              );
            }
          }
        }
      }
    }

    for (const c of s.credits ?? []) {
      const cl = `${label} credit ${c.creditType}`;
      if (!c.creditType) fail(`${label}: a credit needs a creditType.`);
      num(cl, "amount", c.amount, { required: true, allowZero: false });
    }
  }
}

// Two rule sets of the same type whose effective periods overlap would both
// resolve, and the engine would apply whichever it saw first.
const byType = new Map();
for (const s of cfg.statutory ?? []) {
  if (!DATE.test(s.effectiveFrom ?? "")) continue;
  const key = `${s.ruleType}|${s.companyName ?? "*"}`;
  const list = byType.get(key) ?? [];
  list.push(s);
  byType.set(key, list);
}
for (const [key, list] of byType) {
  const sorted = [...list].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].effectiveFrom === sorted[i - 1].effectiveFrom) {
      fail(
        `Two ${key.split("|")[0]} rules share effective date ${sorted[i].effectiveFrom} ` +
          `(${sorted[i - 1].code}, ${sorted[i].code}). Both would resolve.`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Travel — company policy, not statute
// ---------------------------------------------------------------------------
for (const p of cfg.perDiem ?? []) {
  const label = `per diem ${p.companyName}/${p.destinationType}`;
  if (!DATE.test(p.effectiveFrom ?? "")) fail(`${label}: effectiveFrom must be YYYY-MM-DD.`);
  if (isTemplate(p.policyDocument)) fail(`${label}: policyDocument is required — travel rates are authorised by company policy.`);
  if (!DATE.test(p.policyApprovedOn ?? "")) fail(`${label}: policyApprovedOn must be the date the policy was approved.`);
  if (isTemplate(p.sourceReference)) fail(`${label}: sourceReference is required.`);
  num(label, "dailyAmount", p.dailyAmount, { required: true, allowZero: false });
}

for (const m of cfg.mileage ?? []) {
  const label = `mileage ${m.companyName}/${m.vehicleType}`;
  if (!DATE.test(m.effectiveFrom ?? "")) fail(`${label}: effectiveFrom must be YYYY-MM-DD.`);
  if (isTemplate(m.policyDocument)) fail(`${label}: policyDocument is required.`);
  if (!DATE.test(m.policyApprovedOn ?? "")) fail(`${label}: policyApprovedOn must be a date.`);
  if (isTemplate(m.sourceReference)) fail(`${label}: sourceReference is required.`);
  num(label, "ratePerKm", m.ratePerKm, { required: true, allowZero: false });
  if (m.thresholdKm != null && m.rateAboveThreshold == null) {
    fail(`${label}: a thresholdKm needs a rateAboveThreshold.`);
  }
  if (m.rateAboveThreshold != null && m.rateAboveThreshold > m.ratePerKm) {
    fail(
      `${label}: the rate above the threshold (${m.rateAboveThreshold}) exceeds the ` +
        `base rate (${m.ratePerKm}) — a longer journey would pay more per kilometre.`,
    );
  }
}

// ---------------------------------------------------------------------------
const client = new pg.Client({
  connectionString: dbUrl,
  ssl: { rejectUnauthorized: false },
});
await client.connect();

const { rows: enteredBy } = await client.query(
  `select id from auth.users where email = $1`,
  [cfg.enteredByEmail],
);
if (enteredBy.length === 0) {
  fail(`enteredByEmail "${cfg.enteredByEmail}" is not a user in this database.`);
}

for (const s of cfg.statutory ?? []) {
  if (s.ruleType) {
    const { rows } = await client.query(
      `select 1 from public.statutory_rule_types where code = $1 and is_active`,
      [s.ruleType],
    );
    if (rows.length === 0) {
      fail(`statutory ${s.code}: unknown ruleType "${s.ruleType}".`);
    }
  }
  if (s.calculationBase) {
    const { rows } = await client.query(
      `select 1 from public.statutory_calculation_bases where code = $1`,
      [s.calculationBase],
    );
    if (rows.length === 0) {
      fail(`statutory ${s.code}: unknown calculationBase "${s.calculationBase}".`);
    }
  }

  // Completed payroll history must not move under a commissioned rate.
  if (DATE.test(s.effectiveFrom ?? "")) {
    const { rows } = await client.query(
      `select count(*)::int n from public.payroll_runs
       where status in ('approved','locked','paid')
         and period_id in (select id from public.payroll_periods where period_end >= $1::date)`,
      [s.effectiveFrom],
    );
    if (rows[0].n > 0) {
      fail(
        `statutory ${s.code}: ${rows[0].n} completed payroll run(s) cover periods on or ` +
          `after ${s.effectiveFrom}. Commissioning a rate into a period that has already ` +
          `been paid would change settled history. Use a later effective date.`,
      );
    }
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
    "\nDry run. Re-run with --confirm to create these as DRAFT rules.\n" +
      "They will still need a second person to verify and a third to approve\n" +
      "before any payroll using them can be approved, paid or reported.",
  );
  await client.end();
  process.exit(0);
}

const enteredById = enteredBy[0].id;
let applied = 0;

try {
  await client.query("begin");
  const ruleIdByCode = new Map();

  for (const s of cfg.statutory ?? []) {
    let companyId = null;
    if (s.companyName) {
      const { rows } = await client.query(
        `select id from public.companies where name = $1`, [s.companyName]);
      if (rows.length === 0) throw new Error(`Unknown company "${s.companyName}"`);
      companyId = rows[0].id;
    }

    const { rows } = await client.query(
      `insert into public.statutory_rule_sets
         (company_id, code, name, rule_type, kind, calculation, basis,
          calculation_base, currency_code, period_basis, pay_frequency,
          jurisdiction, employee_rate, employer_rate, ceiling_amount,
          effective_from, source_reference, source_document,
          source_published_date, entered_by, status, is_placeholder, is_active)
       values ($1,$2,$3,$4,
               (select case when $4 = 'PAYE' then 'income_tax'
                            when $4 = 'NSSA_POBS' then 'social_security'
                            else 'levy' end),
               $5,'taxable_gross',$6,$7,$8,$9,'ZW',$10,$11,$12,$13,$14,$15,$16,$17,
               'draft', false, true)
       returning id`,
      [
        companyId, s.code, s.name, s.ruleType, s.calculation, s.calculationBase,
        s.currencyCode, s.periodBasis ?? "period", s.payFrequency,
        s.employeeRate ?? null, s.employerRate ?? null, s.ceilingAmount ?? null,
        s.effectiveFrom, s.sourceReference, s.sourceDocument,
        s.sourcePublishedDate, enteredById,
      ],
    );
    const ruleId = rows[0].id;
    ruleIdByCode.set(s.code, ruleId);

    if (s.calculation === "progressive_bands") {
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
      for (const c of s.credits ?? []) {
        await client.query(
          `insert into public.statutory_rule_credits
             (rule_set_id, credit_type_id, amount, period_basis)
           values ($1,$2,$3,$4)`,
          [ruleId, c.creditType, c.amount, c.periodBasis ?? "period"],
        );
      }
    }
    applied++;
    console.log(`  draft statutory ${s.code} (${s.ruleType}) effective ${s.effectiveFrom}`);
  }

  // Chain the levies onto the rules they are charged on.
  for (const s of cfg.statutory ?? []) {
    if (!s.basisRuleCode) continue;
    const basisId = ruleIdByCode.get(s.basisRuleCode);
    if (!basisId) throw new Error(`${s.code}: basisRuleCode "${s.basisRuleCode}" not in this file`);
    await client.query(
      `update public.statutory_rule_sets set basis_rule_id = $2 where id = $1`,
      [ruleIdByCode.get(s.code), basisId],
    );
  }

  for (const p of cfg.perDiem ?? []) {
    const { rows: co } = await client.query(
      `select id from public.companies where name = $1`, [p.companyName]);
    if (co.length === 0) throw new Error(`Unknown company "${p.companyName}"`);
    await client.query(
      `insert into public.per_diem_rates
         (company_id, destination_type, daily_amount, currency_code,
          accommodation_provided_amount, meals_provided_amount, effective_from,
          source_reference, policy_document, policy_reference, policy_approved_on,
          entered_by, status, is_placeholder)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'draft',false)`,
      [
        co[0].id, p.destinationType, p.dailyAmount, p.currencyCode,
        p.accommodationProvidedAmount ?? null, p.mealsProvidedAmount ?? null,
        p.effectiveFrom, p.sourceReference, p.policyDocument,
        p.policyReference ?? null, p.policyApprovedOn, enteredById,
      ],
    );
    applied++;
    console.log(`  draft per diem ${p.companyName}/${p.destinationType}`);
  }

  for (const m of cfg.mileage ?? []) {
    const { rows: co } = await client.query(
      `select id from public.companies where name = $1`, [m.companyName]);
    if (co.length === 0) throw new Error(`Unknown company "${m.companyName}"`);
    await client.query(
      `insert into public.mileage_rates
         (company_id, vehicle_type, rate_per_km, currency_code, threshold_km,
          rate_above_threshold, effective_from, source_reference,
          policy_document, policy_reference, policy_approved_on, entered_by,
          status, is_placeholder)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'draft',false)`,
      [
        co[0].id, m.vehicleType, m.ratePerKm, m.currencyCode,
        m.thresholdKm ?? null, m.rateAboveThreshold ?? null, m.effectiveFrom,
        m.sourceReference, m.policyDocument, m.policyReference ?? null,
        m.policyApprovedOn, enteredById,
      ],
    );
    applied++;
    console.log(`  draft mileage ${m.companyName}/${m.vehicleType}`);
  }

  await client.query("commit");
  console.log(`\n${applied} configuration(s) created as DRAFT.`);
  console.log(
    "Nothing is usable yet. Next: a second person verifies each rule against " +
      "the instrument, then a third approves it. See " +
      "docs/PAYROLL_COMMISSIONING_CHECKLIST.md.",
  );
} catch (err) {
  await client.query("rollback");
  console.error(`\nFailed, nothing changed: ${err.message}`);
  await client.end();
  process.exit(1);
}

await client.end();
