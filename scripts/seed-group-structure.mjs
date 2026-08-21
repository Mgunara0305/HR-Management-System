/**
 * Establish the Ensign Holdings group structure.
 *
 *   node scripts/seed-group-structure.mjs --dry-run
 *   node scripts/seed-group-structure.mjs --apply
 *
 * Idempotent: matched on company code, so a second run updates names and
 * parentage rather than creating duplicates.
 *
 * ## Why this is a script and not a migration
 *
 * Company records are operational data that HR maintains through
 * `/organisation/companies`. A migration that inserted them would fight the
 * screen — the next person to correct a registration number would have their
 * edit reverted by the next environment rebuild, or the migration would have
 * to be edited to match the database, which is the tail wagging the dog.
 * Migrations own the *shape*; migration 112 added `parent_company_id` and the
 * closure. This owns the *content*, once.
 *
 * It writes nothing but companies. No employees, no payroll, no statutory
 * rates — those need real data and authority this script does not have.
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

// ---------------------------------------------------------------------------
// The group, as given. Codes are derived once here and are the idempotency
// key, so they must not be edited casually afterwards.
// ---------------------------------------------------------------------------
const GROUP = {
  code: "ENSIGN",
  name: "Ensign Holdings",
  children: [
    {
      code: "TARAND",
      name: "Tarand Investments",
      children: [
        { code: "FLORAGAS", name: "Flora Gas" },
        { code: "FLORASOL", name: "Flora Solar and Tech" },
        { code: "GEAFRICA", name: "Global Energies Africa" },
        { code: "NEWIMP", name: "New Impetus" },
        { code: "MOUNTPLUS", name: "Mountplus" },
      ],
    },
    {
      code: "REDEEM",
      name: "Redeem Resources Africa",
      children: [
        { code: "CTMINING", name: "Continental Treasures Mining" },
        { code: "CTTRADING", name: "Continental Treasures Trading" },
        { code: "REDEEMEX", name: "Redeem Resources Explosives" },
        {
          code: "ECOMATT",
          name: "Ecomatt Foods",
          children: [
            { code: "ECOMBUTCH", name: "Ecomatt Butcheries" },
            { code: "SBALI", name: "Sbali Chitsano" },
            { code: "ECOMFARM", name: "Ecomatt Farm" },
          ],
        },
      ],
    },
    {
      code: "GRANITE",
      name: "Granite Haven",
      children: [
        { code: "GHHARD", name: "Granite Haven Hardware" },
        { code: "GHBAKERY", name: "Granite Haven Bakery" },
        { code: "GHCONST", name: "Granite Haven Construction" },
        { code: "GHBOREHOLE", name: "Granite Haven Borehole Drilling" },
        { code: "GHSHOPS", name: "Granite Haven Shops" },
      ],
    },
    { code: "PRUMAC", name: "Prumac Connect" },
  ],
};

const flatten = (node, parent = null, depth = 0, out = []) => {
  out.push({ code: node.code, name: node.name, parent, depth });
  for (const child of node.children ?? []) flatten(child, node.code, depth + 1, out);
  return out;
};
const ROWS = flatten(GROUP);

// ---------------------------------------------------------------------------
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const dbUrl = env
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_DATABASE_URL="))
  ?.slice("SUPABASE_DATABASE_URL=".length)
  .trim();
if (!dbUrl) {
  console.error("SUPABASE_DATABASE_URL missing in .env.local");
  process.exit(1);
}

const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  // The organisation is the legal top of the tree and already exists under a
  // placeholder name. Rename rather than replace: every company points at it.
  const { rows: orgs } = await client.query(
    `select id, name from public.organisations order by created_at limit 1`,
  );
  if (orgs.length === 0) {
    console.error("No organisation row exists. Run the base migrations first.");
    process.exit(1);
  }
  const org = orgs[0];

  const { rows: existing } = await client.query(
    `select id, code, name, parent_company_id from public.companies`,
  );
  const byCode = new Map(existing.map((c) => [c.code, c]));

  console.log(`\n# Ensign Holdings group structure`);
  console.log(`  organisation: ${org.name}${org.name === GROUP.name ? "" : ` → ${GROUP.name}`}`);
  console.log(`  ${ROWS.length} companies in the structure`);
  console.log(`  ${existing.length} companies currently in the database\n`);

  for (const row of ROWS) {
    const found = byCode.get(row.code);
    const indent = "  " + "    ".repeat(row.depth);
    const verb = !found ? "create" : found.name !== row.name ? "rename" : "keep  ";
    console.log(`${indent}${verb}  ${row.name}${row.parent ? "" : "   (group holding)"}`);
  }

  const untouched = existing.filter((c) => !ROWS.some((r) => r.code === c.code));
  if (untouched.length) {
    console.log(`\n  Not in the structure and left alone (${untouched.length}):`);
    for (const c of untouched) console.log(`    ${c.name}  [${c.code}]`);
  }

  if (DRY) {
    console.log("\ndry run — nothing written. Re-run with --apply\n");
    process.exit(0);
  }

  await client.query("begin");

  if (org.name !== GROUP.name) {
    await client.query(
      `update public.organisations set name = $2, legal_name = coalesce(legal_name, $2) where id = $1`,
      [org.id, GROUP.name],
    );
  }

  // Two passes: every row must exist before any parent can point at it.
  for (const row of ROWS) {
    await client.query(
      `insert into public.companies (organisation_id, code, name, default_currency_code, timezone)
       values ($1, $2, $3,
               coalesce((select default_currency_code from public.companies limit 1), 'USD'),
               coalesce((select timezone from public.organisations where id = $1), 'Africa/Harare'))
       on conflict (organisation_id, code) do update set name = excluded.name`,
      [org.id, row.code, row.name],
    );
  }

  for (const row of ROWS) {
    await client.query(
      `update public.companies c
          set parent_company_id = case
            when $2::text is null then null
            else (select p.id from public.companies p
                   where p.organisation_id = c.organisation_id and p.code = $2)
          end
        where c.organisation_id = $1 and c.code = $3`,
      [org.id, row.parent, row.code],
    );
  }

  await client.query("commit");

  const { rows: tree } = await client.query(
    `select c.code, c.name, cl.depth
       from public.companies c
       join public.company_closure cl
         on cl.descendant_id = c.id
        and cl.ancestor_id = (select id from public.companies where code = 'ENSIGN')
      order by cl.depth, c.name`,
  );
  console.log(`\n  written. ${tree.length} companies sit under Ensign Holdings:`);
  for (const t of tree) console.log(`    ${"    ".repeat(t.depth)}${t.name}`);

  const { rows: check } = await client.query(
    `select count(*)::int as n from public.company_closure`,
  );
  console.log(`\n  closure rows: ${check[0].n}\n`);
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error("failed:", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
