/**
 * Point the development accounts at the real group structure.
 *
 *   node scripts/scope-dev-accounts.mjs --dry-run
 *   node scripts/scope-dev-accounts.mjs --apply
 *
 * **Development only.** Refuses to run against a production environment, and
 * touches only the nine `@zimgroup.example` accounts, which exist so the
 * application can be exercised as each role.
 *
 * Why this is needed: the demonstration companies were archived and everything
 * scoped to them removed, including the role assignments and company scopes
 * that pointed at them. Four accounts held group-wide roles and survived; five
 * were scoped to a company that no longer appears anywhere, and were left with
 * no access at all. An account that can sign in and then see nothing is worse
 * than one that cannot sign in, because it looks like a bug in the screens.
 *
 * Each account gets a group-wide role and a scope at Ensign Holdings. The
 * closure from migration 112 turns that one scope into access across all
 * twenty-two companies, which is the point of the tree and is worth exercising
 * every time somebody signs in as one of these.
 *
 * None of them gets an employee record. There are no employees yet, by
 * decision — so these accounts are all "administrator with no employee
 * record", which is a real shape the application has to handle and now does.
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const APPLY = process.argv.includes("--apply");

/** email → the role it should hold, group-wide. */
const INTENDED = {
  "admin@zimgroup.example": "super_admin",
  "grouphr@zimgroup.example": "group_hr_admin",
  "itadmin@zimgroup.example": "it_admin",
  "auditor@zimgroup.example": "auditor",
  "hr.acacia@zimgroup.example": "company_hr_manager",
  "manager@zimgroup.example": "line_manager",
  "employee@zimgroup.example": "employee",
  "payroll@zimgroup.example": "payroll_manager",
  "newstarter@zimgroup.example": "employee",
};

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const dbUrl = env
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_DATABASE_URL="))
  ?.slice("SUPABASE_DATABASE_URL=".length)
  .trim();

const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  const { rows: envRows } = await client.query(
    `select coalesce((select value #>> '{}' from public.system_settings
                       where category = 'system' and key = 'environment'), 'development') as env`,
  );
  if (envRows[0].env === "production") {
    console.error("Refusing: this is a production environment.");
    process.exit(1);
  }

  const { rows: top } = await client.query(
    `select id, name from public.companies where code = 'ENSIGN' and not is_archived`,
  );
  if (!top[0]) {
    console.error("Ensign Holdings not found. Run seed-group-structure.mjs first.");
    process.exit(1);
  }

  console.log(`\n# Development accounts → ${top[0].name}\n`);

  const plan = [];
  for (const [email, roleKey] of Object.entries(INTENDED)) {
    const { rows } = await client.query(
      `select u.id,
              (select count(*)::int from public.user_roles ur
                join public.roles r on r.id = ur.role_id
                where ur.user_id = u.id and r.key = $2) as has_role,
              (select count(*)::int from public.user_company_scopes s
                where s.user_id = u.id and s.company_id = $3) as has_scope
         from auth.users u where u.email = $1`,
      [email, roleKey, top[0].id],
    );
    if (!rows[0]) {
      console.log(`  skip    ${email.padEnd(30)} no such account`);
      continue;
    }
    const needsRole = rows[0].has_role === 0;
    const needsScope = rows[0].has_scope === 0;
    plan.push({ email, roleKey, id: rows[0].id, needsRole, needsScope });
    const what =
      needsRole && needsScope ? "role + scope" : needsRole ? "role" : needsScope ? "scope" : "—";
    console.log(
      `  ${(needsRole || needsScope ? "fix " : "ok  ")}    ${email.padEnd(30)} ${roleKey.padEnd(20)} ${what}`,
    );
  }

  if (!APPLY) {
    console.log(`\ndry run — nothing written. Re-run with --apply\n`);
    process.exit(0);
  }

  await client.query("begin");
  for (const p of plan) {
    if (p.needsRole) {
      await client.query(
        `insert into public.user_roles (user_id, role_id, company_id)
         select $1, r.id, null from public.roles r where r.key = $2`,
        [p.id, p.roleKey],
      );
    }
    if (p.needsScope) {
      await client.query(
        `insert into public.user_company_scopes (user_id, company_id) values ($1, $2)
         on conflict do nothing`,
        [p.id, top[0].id],
      );
    }
  }
  await client.query("commit");

  console.log(`\n  ${plan.filter((p) => p.needsRole || p.needsScope).length} account(s) updated.`);

  // The scope is on one company. Prove it reaches all twenty-two.
  const { rows: check } = await client.query(
    `select u.email,
            (select count(*)::int
               from public.user_company_scopes s
               join public.company_closure cl on cl.ancestor_id = s.company_id
               join public.companies c on c.id = cl.descendant_id and not c.is_archived
              where s.user_id = u.id) as reaches
       from auth.users u where u.email = any($1) order by u.email`,
    [Object.keys(INTENDED)],
  );
  console.log(`\n  companies reachable through the tree:`);
  for (const r of check) console.log(`    ${r.email.padEnd(30)} ${r.reaches}`);
  console.log();
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error("failed:", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
