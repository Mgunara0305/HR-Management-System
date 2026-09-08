/**
 * Run a SQL file against the database in SUPABASE_DATABASE_URL (.env.local).
 * Prints notices and a completion status only — never result data.
 * Usage: node scripts/run-sql.mjs <path-to-sql-file>
 */
import { readFileSync } from "node:fs";
import pg from "pg";

import { resolveTarget } from "./lib/db-target.mjs";

const file = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!file) {
  console.error("usage: node scripts/run-sql.mjs <file.sql>");
  process.exit(1);
}

const target = resolveTarget();

const sql = readFileSync(file, "utf8");
const client = new pg.Client({
  connectionString: target.url,
  ssl: { rejectUnauthorized: false },
});

client.on("notice", (n) => console.log("NOTICE:", n.message));

try {
  await client.connect();
  await client.query(sql);
  console.log(`OK: executed ${file} against ${target.label} (${target.project})`);
} catch (err) {
  console.error(`FAILED: ${err.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
