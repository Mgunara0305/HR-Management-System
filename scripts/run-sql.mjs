/**
 * Run a SQL file against the database in SUPABASE_DATABASE_URL (.env.local).
 * Prints notices and a completion status only — never result data.
 * Usage: node scripts/run-sql.mjs <path-to-sql-file>
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const file = process.argv[2];
if (!file) {
  console.error("usage: node scripts/run-sql.mjs <file.sql>");
  process.exit(1);
}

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

const sql = readFileSync(file, "utf8");
const client = new pg.Client({
  connectionString: dbUrl,
  ssl: { rejectUnauthorized: false },
});

client.on("notice", (n) => console.log("NOTICE:", n.message));

try {
  await client.connect();
  await client.query(sql);
  console.log(`OK: executed ${file}`);
} catch (err) {
  console.error(`FAILED: ${err.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
