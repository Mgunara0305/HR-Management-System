/**
 * Remove the seeded development accounts.
 *
 * The nine `@zimgroup.example` accounts share a password that is written in
 * the seed file, the harnesses and the documentation. On a database holding
 * real employee data they are nine published ways in.
 *
 * On a *development* database they are the opposite: they are how the system
 * is verified. All ten HTTP harnesses sign in as them, and the pgTAP suites
 * impersonate their user ids. Removing them there does not make anything safer
 * — it makes 329 live checks unrunnable and the go-live gate unverifiable.
 *
 * So this script refuses to run against a database that still looks like the
 * development environment, unless that is stated explicitly. The check is the
 * seeded demonstration companies: a production database will not have them.
 *
 * Usage:
 *   node scripts/remove-dev-accounts.mjs                    # report only
 *   node scripts/remove-dev-accounts.mjs --confirm          # remove
 *   node scripts/remove-dev-accounts.mjs --confirm --i-know-this-is-dev
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const CONFIRM = process.argv.includes("--confirm");
const OVERRIDE = process.argv.includes("--i-know-this-is-dev");
const PATTERN = "%@zimgroup.example";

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

const { rows: accounts } = await client.query(
  `select u.id, u.email,
          (select count(*)::int from public.employees e where e.profile_id = u.id) as employee_rows
   from auth.users u
   where u.email like $1
   order by u.email`,
  [PATTERN],
);

if (accounts.length === 0) {
  console.log("No seeded development accounts present.");
  await client.end();
  process.exit(0);
}

console.log(`${accounts.length} seeded development account(s):\n`);
for (const a of accounts) {
  console.log(
    `  ${a.email.padEnd(34)} ${a.employee_rows > 0 ? "linked to an employee record" : "no employee record"}`,
  );
}

// Is this the development database?
const { rows: seeded } = await client.query(
  `select count(*)::int as n from public.companies
   where name in ('Acacia Retail','Baobab Logistics','Mopani Foods')`,
);
const looksLikeDev = seeded[0].n > 0;

if (looksLikeDev && !OVERRIDE) {
  console.error(
    `\nRefusing: this database still contains the seeded demonstration\n` +
      `companies, so it is the development environment.\n\n` +
      `These accounts are how this system is verified — all ten HTTP harnesses\n` +
      `sign in as them and the pgTAP suites impersonate their user ids.\n` +
      `Removing them here would not make anything safer; it would make 329\n` +
      `live checks unrunnable.\n\n` +
      `They are a go-live blocker for the database that will hold real employee\n` +
      `data. Run this against that one.\n\n` +
      `If you really mean this database, pass --i-know-this-is-dev.`,
  );
  await client.end();
  process.exit(1);
}

if (!CONFIRM) {
  console.log(
    `\nReport only. Re-run with --confirm to remove them.\n` +
      `Employee records stay: they are archived, not deleted, because payroll\n` +
      `records, leave ledgers and disciplinary outcomes still refer to them.`,
  );
  await client.end();
  process.exit(0);
}

try {
  await client.query("begin");

  // Detach the employee record from the login before removing the login.
  // The employee row itself is never deleted: payroll runs, payslips, leave
  // ledger entries and audit rows all refer to it, and those are append-only
  // by design.
  const { rowCount: detached } = await client.query(
    `update public.employees
     set profile_id = null
     where profile_id in (select id from auth.users where email like $1)`,
    [PATTERN],
  );

  const { rowCount: removed } = await client.query(
    `delete from auth.users where email like $1`,
    [PATTERN],
  );

  await client.query("commit");
  console.log(
    `\nRemoved ${removed} account(s); detached ${detached} employee record(s), ` +
      `which were kept.`,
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
