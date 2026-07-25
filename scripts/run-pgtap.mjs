/**
 * pgTAP runner for the hosted development database.
 * Substitutes for `supabase test db` when Docker is unavailable: installs
 * pgTAP, executes each SQL test file, and prints the TAP lines. Each file
 * manages its own transaction (begin … rollback), so nothing persists.
 * Usage: node scripts/run-pgtap.mjs [fileGlobDir]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const dir = process.argv[2] ?? "supabase/tests";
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

const files = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

let totalOk = 0;
let totalNotOk = 0;
let hardErrors = 0;

for (const file of files) {
  const sql = readFileSync(join(dir, file), "utf8");
  const client = new pg.Client({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
  });
  console.log(`\n=== ${file} ===`);
  try {
    await client.connect();
    await client.query(
      "create extension if not exists pgtap with schema extensions;",
    );
    const result = await client.query(sql);
    const results = Array.isArray(result) ? result : [result];
    for (const r of results) {
      for (const row of r.rows ?? []) {
        const line = String(Object.values(row)[0] ?? "");
        if (!line) continue;
        console.log(line);
        if (/^not ok/.test(line)) totalNotOk++;
        else if (/^ok /.test(line)) totalOk++;
      }
    }
  } catch (err) {
    hardErrors++;
    console.error(`ERROR in ${file}: ${err.message}`);
  } finally {
    await client.end();
  }
}

console.log(
  `\nSummary: ${totalOk} passed, ${totalNotOk} failed, ${hardErrors} file errors`,
);
if (totalNotOk > 0 || hardErrors > 0) process.exitCode = 1;
