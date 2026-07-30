/**
 * Generates docs/PAYROLL_COMMISSIONING_INTAKE.md from the live register.
 *
 * The intake document is the one handed to the people who have to go and
 * collect things, so it is grouped by collection task rather than by severity.
 * It is generated rather than written because a hand-maintained list of
 * outstanding items is wrong the moment somebody closes one, and nobody
 * re-reads it to find out.
 *
 *   node scripts/generate-intake.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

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

const { rows: cats } = await client.query(
  `select * from public.commissioning_intake_categories order by sequence`,
);
const { rows: blockers } = await client.query(`select * from app.commissioning_blockers()`);

const esc = (s) => String(s ?? "").replace(/\|/g, "\\|");
const nBlockers = blockers.filter((b) => b.severity === "blocker").length;
const nWarnings = blockers.filter((b) => b.severity === "warning").length;
const stamp = new Date().toISOString().slice(0, 10);

let md = `# Payroll Commissioning Intake

**${nBlockers} blockers and ${nWarnings} warnings outstanding as at ${stamp}.**
No payroll rule is active. Every rule set is \`draft\`, every one is marked
\`is_test\`, and production payroll is blocked by trigger rather than by policy.

This document is generated from the live register. Regenerate it rather than
editing it:

\`\`\`bash
node scripts/generate-intake.mjs
\`\`\`

Grouped by what has to be **collected**, because that is the question the person
holding this list is trying to answer. A statutory rule appears twice — under
figures and under source documents — on purpose: both must arrive before it
closes, and they are two separate things to come back with.

---

## Summary

| # | Intake category | Owner | Blockers | Warnings |
|---|---|---|---:|---:|
`;

for (const c of cats) {
  const inCat = blockers.filter(
    (b) => b.intake_category === c.code || b.secondary_intake_category === c.code,
  );
  md += `| ${c.sequence} | **${esc(c.title)}** | ${esc(c.owner_role)} | ${
    inCat.filter((b) => b.severity === "blocker").length
  } | ${inCat.filter((b) => b.severity === "warning").length} |\n`;
}

md += `
Nothing in a later category can be completed before the ones above it. The
sequence is a real dependency, not a preference.

---
`;

for (const c of cats) {
  const primary = blockers.filter((b) => b.intake_category === c.code);
  const secondary = blockers.filter((b) => b.secondary_intake_category === c.code);
  const rows = c.code === "statutory_source_documents" ? secondary : primary;

  md += `\n## ${c.sequence}. ${c.title}\n\n${c.description}\n\n`;
  md += `**Owner:** ${c.owner_role}\n\n`;
  if (c.blocked_by) {
    md += `> **Sequenced behind other work.** ${c.blocked_by}\n\n`;
  }

  if (rows.length === 0) {
    md += `*No outstanding items in the register for this category.*\n`;
    if (c.code === "parallel_payroll") {
      md += `
The parallel run is not represented as a register row because it cannot be
started yet — there is nothing meaningful to compare while every rate is a
placeholder. It becomes the gate the moment the statutory categories close, and
it is enforced independently: \`app.parallel_run_open_variances()\` blocks
sign-off while any line is uncompared or differs without a reason, a
resolution, a reviewer and an approver.

Tracked in \`docs/PARALLEL_PAYROLL_RESULTS.md\`. Template at
\`docs/templates/parallel-payroll-workbook.csv\`.
`;
    }
    md += `\n`;
    continue;
  }

  md += `| ID | Item | Owner | Required input | Required evidence | Resolution criteria | Blocks |\n`;
  md += `|---|---|---|---|---|---|---|\n`;
  for (const b of rows) {
    md += `| \`${esc(b.blocker_id)}\` | ${esc(b.description)} | ${esc(b.owner_role)} | ${esc(
      b.required_input,
    )} | ${esc(b.required_evidence)} | ${esc(b.resolution_criteria)} | ${esc(
      b.blocks ?? "— (go-live only)",
    )} |\n`;
  }
  md += `\n`;
}

md += `
---

## Templates

Blank, and deliberately so. Nothing in \`docs/templates/\` contains a figure,
because a plausible number in a template gets copied.

| Template | For |
|---|---|
| \`paye-bands-and-credits.md\` | PAYE bands, credits |
| \`nssa.md\` | Employee rate, employer rate, insurable earnings ceiling |
| \`aids-levy.md\` | Percentage, and its calculation base |
| \`zimdef.md\` | Employer rate, per-company liability |
| \`nec-by-company.md\` | Council rates per company and industry |
| \`per-diem.md\` | Domestic, regional, international, provided-meal reductions |
| \`mileage.md\` | Base rate, taper threshold, rate above |
| \`rounding-policy.md\` | Mode and decimal places per payroll group |
| \`payroll-cutoff-dates.md\` | Cutoff and pay dates per period |
| \`parallel-payroll-workbook.csv\` | Independent expected figures |

## What happens when a category closes

Nothing automatically. Closing a blocker means changing the database so the
register stops reporting it — commissioning a rule, removing an account,
creating a payroll group. Editing this document does not close anything, and a
blocker that disappears from here without the underlying change is a blocker
that was hidden rather than fixed.

Re-run to confirm:

\`\`\`bash
node scripts/run-sql.mjs supabase/checks/readiness.sql
node scripts/generate-intake.mjs
\`\`\`
`;

writeFileSync("docs/PAYROLL_COMMISSIONING_INTAKE.md", md);
console.log(
  `Wrote docs/PAYROLL_COMMISSIONING_INTAKE.md — ${nBlockers} blockers, ${nWarnings} warnings across ${cats.length} categories`,
);
await client.end();
