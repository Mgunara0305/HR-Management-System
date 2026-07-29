/**
 * Remove seeded development accounts from a production database.
 *
 * The nine `@zimgroup.example` accounts share a password written in the seed
 * file, the harnesses and the documentation. On a database holding real
 * employee data they are nine published ways in.
 *
 * On a development database they are the opposite — they are how the system is
 * verified — so this refuses to run there. It is deliberately hard to point at
 * the wrong database: it requires the target to *declare* itself production,
 * and independently looks for four signs that it is not.
 *
 *   1. `environment` in system_settings must be 'production'
 *   2. no demonstration companies
 *   3. no other fictional email domains
 *   4. no placeholder statutory or travel rates
 *   5. no payroll run calculated on uncommissioned rates
 *
 * Any of these is a refusal. A database that still has placeholder rates has
 * not been commissioned, so it is not yet a production database whatever it
 * calls itself.
 *
 * Accounts are removed; employee records are archived, never deleted. Payroll
 * runs, payslips, leave ledgers, disciplinary outcomes and audit rows all refer
 * to them, and those are append-only by design — deleting the employee would
 * destroy the history that makes them auditable.
 *
 *   node scripts/remove-dev-accounts.mjs             # dry-run report
 *   node scripts/remove-dev-accounts.mjs --confirm   # remove
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const CONFIRM = process.argv.includes("--confirm");
const SEED_DOMAIN = "%@zimgroup.example";

const FICTIONAL_DOMAINS = [
  "%@example.com", "%@example.org", "%@example.net",
  "%@test.local", "%@localhost", "%@zimgroup.example",
];
const DEMO_COMPANIES = ["Acacia Retail", "Baobab Logistics", "Mopani Foods"];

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

const refusals = [];

// 1. The database must declare itself production.
const { rows: envRows } = await client.query(
  `select value #>> '{}' as v from public.system_settings
   where category = 'system' and key = 'environment' limit 1`,
);
const declared = envRows[0]?.v ?? null;
if (declared !== "production") {
  refusals.push(
    `The database does not declare itself production ` +
      `(system_settings system/environment = ${declared ?? "unset"}). ` +
      `Set it deliberately before running this.`,
  );
}

// 2. Demonstration companies.
const { rows: demo } = await client.query(
  `select name from public.companies where name = any($1)`, [DEMO_COMPANIES],
);
if (demo.length > 0) {
  refusals.push(
    `Demonstration companies present: ${demo.map((d) => d.name).join(", ")}.`,
  );
}

// 3. Fictional email domains beyond the seed set.
const { rows: fictional } = await client.query(
  `select email from auth.users where email ilike any($1) and email not ilike $2`,
  [FICTIONAL_DOMAINS, SEED_DOMAIN],
);
if (fictional.length > 0) {
  refusals.push(
    `Other fictional accounts present: ${fictional.map((f) => f.email).join(", ")}.`,
  );
}

// 4. Placeholder rates — an uncommissioned database is not a production one.
const { rows: placeholders } = await client.query(
  `select count(*)::int n from public.statutory_rule_sets
   where is_placeholder or status <> 'approved'`,
);
const { rows: travelPlaceholders } = await client.query(
  `select count(*)::int n from (
     select 1 from public.per_diem_rates where is_placeholder or status <> 'approved'
     union all
     select 1 from public.mileage_rates where is_placeholder or status <> 'approved'
   ) x`,
);
if (placeholders[0].n > 0 || travelPlaceholders[0].n > 0) {
  refusals.push(
    `${placeholders[0].n} statutory and ${travelPlaceholders[0].n} travel rate(s) ` +
      `are still uncommissioned. A database that cannot yet pay anybody is not ` +
      `a production database.`,
  );
}

// 5. Payroll runs calculated on uncommissioned rates.
const { rows: testRuns } = await client.query(
  `select count(*)::int n from public.payroll_runs r
   where exists (select 1 from app.uncommissioned_rules_for_run(r.id))`,
);
if (testRuns[0].n > 0) {
  refusals.push(
    `${testRuns[0].n} payroll run(s) were calculated on uncommissioned rates — ` +
      `this database holds test history.`,
  );
}

// ---------------------------------------------------------------------------
// The dry-run report always comes first
// ---------------------------------------------------------------------------
const { rows: accounts } = await client.query(
  `select u.id, u.email,
          e.id as employee_id, e.employee_number, e.record_status,
          (select count(*)::int from public.audit_logs a where a.user_id = u.id) as audit_rows
   from auth.users u
   left join public.employees e on e.profile_id = u.id
   where u.email like $1
   order by u.email`,
  [SEED_DOMAIN],
);

if (accounts.length === 0) {
  console.log("No seeded development accounts present.");
  await client.end();
  process.exit(0);
}

console.log(`Dry-run report — ${accounts.length} seeded account(s):\n`);
for (const a of accounts) {
  const parts = [];
  parts.push(a.employee_id ? `employee ${a.employee_number} (will be archived)` : "no employee record");
  if (a.audit_rows > 0) parts.push(`${a.audit_rows} audit row(s) — retained`);
  console.log(`  ${a.email.padEnd(34)} ${parts.join(", ")}`);
}

if (refusals.length > 0) {
  console.error(`\nRefusing — this is not a commissioned production database:\n`);
  for (const r of refusals) console.error(`  • ${r}`);
  console.error(
    `\nOn a development database these accounts are how the system is verified:\n` +
      `all ten HTTP harnesses sign in as them and the pgTAP suites impersonate\n` +
      `their user ids. Removing them here would make 329 live checks unrunnable\n` +
      `without making anything safer.`,
  );
  await client.end();
  process.exit(1);
}

if (!CONFIRM) {
  console.log(
    `\nAll production checks passed. Re-run with --confirm to remove.\n` +
      `Employee records will be archived, not deleted: payroll, leave ledger,\n` +
      `disciplinary and audit rows refer to them and are append-only.`,
  );
  await client.end();
  process.exit(0);
}

try {
  await client.query("begin");

  // Archive rather than delete. The employee row is what payroll runs,
  // payslips and audit entries point at; removing it would break the history
  // that makes those records auditable.
  const { rowCount: archived } = await client.query(
    `update public.employees
     set record_status = 'archived',
         archived_at = coalesce(archived_at, now()),
         archive_reason = coalesce(archive_reason, 'Development account removed at commissioning'),
         profile_id = null
     where profile_id in (select id from auth.users where email like $1)`,
    [SEED_DOMAIN],
  );

  const { rowCount: removed } = await client.query(
    `delete from auth.users where email like $1`, [SEED_DOMAIN],
  );

  await client.query("commit");
  console.log(
    `\nRemoved ${removed} account(s). Archived ${archived} employee record(s); ` +
      `audit history retained.`,
  );
} catch (err) {
  await client.query("rollback");
  console.error(`\nFailed, nothing changed: ${err.message}`);
  await client.end();
  process.exit(1);
}

const { rows: gate } = await client.query(
  `select count(*)::int n from app.production_readiness() where severity = 'blocker'`,
);
console.log(`Go-live gate: ${gate[0].n} blocker(s) remaining.`);
await client.end();
