/**
 * Remove the demonstration companies and everything belonging to them.
 *
 *   node scripts/remove-demo-companies.mjs --dry-run
 *   node scripts/remove-demo-companies.mjs --export <file.json>
 *   node scripts/remove-demo-companies.mjs --apply --confirm
 *
 * This is **not** `remove-dev-accounts.mjs` and does not touch user accounts.
 * It removes three fictional companies — Acacia Retail, Baobab Logistics and
 * Mopani Foods — and every row scoped to them, so the only companies left are
 * the real Ensign Holdings group.
 *
 * ## Guards
 *
 * Refuses on a production environment, and refuses to remove any company that
 * is not on the fixed list below. The list is a constant rather than an
 * argument on purpose: a script that takes "which companies to delete" from
 * the command line is one typo away from deleting a real one.
 *
 * `--apply` also requires `--confirm`, and always writes the export first.
 * Deletion here is not recoverable from anything but that file or a database
 * restore.
 *
 * ## How the deletion is ordered
 *
 * By fixpoint rather than by a hand-maintained table order. Each pass tries
 * every company-scoped table inside a savepoint; a foreign-key violation just
 * means "not yet", and the pass repeats until a full round deletes nothing.
 * A hand-written order over this many tables is wrong the moment somebody adds
 * a table, and wrong silently.
 */
import { writeFileSync } from "node:fs";
import pg from "pg";

import { resolveTarget } from "./lib/db-target.mjs";

const DRY = process.argv.includes("--dry-run") || !process.argv.includes("--apply");
const CONFIRMED = process.argv.includes("--confirm");
const exportIdx = process.argv.indexOf("--export");
const EXPORT_TO =
  exportIdx >= 0 ? process.argv[exportIdx + 1] : null;

/** Fixed. Not a command-line argument, deliberately. */
const DEMO_CODES = ["ACACIA", "BAOBAB", "MOPANI"];
const DEMO_NAMES = ["Acacia Retail", "Baobab Logistics", "Mopani Foods"];

/**
 * Tables this script will not touch, and the reason the companies themselves
 * survive.
 *
 * `audit_logs` and `policy_acknowledgements` carry a `forbid_change` trigger:
 * they are append-only, no update or delete path exists, and that is the whole
 * point of them. The demonstration companies have 101 audit rows and one
 * acknowledgement between them, and `audit_logs.company_id` is a foreign key
 * to `companies` with no delete action — so **the company rows cannot be
 * deleted** while that trigger stands.
 *
 * The trigger stands. An audit log an administrator can delete is not an audit
 * log, and the correct behaviour for a record of "who changed what" is to
 * outlive the thing it describes. Deleting a company is exactly the event you
 * would later want the trail for.
 *
 * So this removes every operational row it can — people, attendance, leave,
 * payroll, documents metadata — and then **archives** the three company
 * shells, which takes them out of the switcher and out of every screen. The
 * audit trail remains, unreachable through the interface and intact for
 * anybody who asks for it.
 */
const IMMUTABLE = ["audit_logs", "policy_acknowledgements"];

const target = resolveTarget();

const client = new pg.Client({
  connectionString: target.url,
  ssl: { rejectUnauthorized: false },
  // The pooler drops a long-running session. Keepalives make that less likely,
  // and the listener below turns a dropped connection into a reported failure
  // instead of an unhandled 'error' event that terminates the process.
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  statement_timeout: 120_000,
});
client.on("error", (err) => {
  console.error("");
  console.error(`connection to ${target.label} failed: ${err.message}`);
  console.error("Nothing was committed — the transaction dies with the session.");
  console.error("");
  process.exitCode = 1;
});
await client.connect();

try {
  // ------------------------------------------------------------- guards ----
  const { rows: envRows } = await client.query(
    `select coalesce((select value #>> '{}' from public.system_settings
                       where category = 'system' and key = 'environment'), 'development') as env`,
  );
  if (envRows[0].env === "production") {
    console.error("Refusing to run against a production environment.");
    process.exit(1);
  }

  const { rows: targets } = await client.query(
    `select id, code, name from public.companies where code = any($1)`,
    [DEMO_CODES],
  );
  const unexpected = targets.filter((t) => !DEMO_NAMES.includes(t.name));
  if (unexpected.length) {
    console.error(
      "Refusing: a company on the demo code list is not named as expected —",
      unexpected.map((u) => `${u.code}="${u.name}"`).join(", "),
    );
    process.exit(1);
  }
  if (targets.length === 0) {
    console.log("Nothing to do: none of the demonstration companies exist.");
    process.exit(0);
  }
  const ids = targets.map((t) => t.id);

  // Never touch anything in the real group.
  const { rows: keep } = await client.query(
    `select count(*)::int as n from public.companies where code <> all($1)`,
    [DEMO_CODES],
  );

  // ------------------------------------------------------------- survey ----
  const { rows: scoped } = await client.query(
    `select c.table_name
       from information_schema.columns c
       join information_schema.tables t
         on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = 'public' and c.column_name = 'company_id'
        and t.table_type = 'BASE TABLE'
      order by 1`,
  );

  const counts = [];
  for (const { table_name } of scoped) {
    const { rows } = await client.query(
      `select count(*)::int as n from public.${table_name} where company_id = any($1)`,
      [ids],
    );
    if (rows[0].n > 0 && !IMMUTABLE.includes(table_name)) {
      counts.push({ table: table_name, rows: rows[0].n });
    }
  }
  counts.sort((a, b) => b.rows - a.rows);
  const total = counts.reduce((s, c) => s + c.rows, 0);

  console.log(`\n# Demonstration companies\n`);
  for (const t of targets) console.log(`  ${t.name}  [${t.code}]`);
  console.log(`\n  ${keep[0].n} companies in the real group will not be touched.`);
  console.log(`\n  ${total.toLocaleString()} rows across ${counts.length} tables:\n`);
  for (const c of counts) {
    console.log(`    ${String(c.rows).padStart(7)}  ${c.table}`);
  }

  // Accounts keep working, but their scoping does not survive the companies
  // it points at. Worth saying out loud rather than discovering later.
  const { rows: affected } = await client.query(
    `select count(distinct user_id)::int as n from (
       select user_id from public.user_roles where company_id = any($1)
       union
       select user_id from public.user_company_scopes where company_id = any($1)
     ) x`,
    [ids],
  );
  console.log(
    `\n  ${affected[0].n} user account(s) hold a role or scope in these companies.`,
  );
  console.log(
    `  Those rows go with them. The accounts survive but will have no company`,
  );
  console.log(`  access until they are scoped to the real group.`);

  if (DRY) {
    console.log(`\ndry run — nothing written.`);
    console.log(`Re-run with:  --apply --confirm\n`);
    process.exit(0);
  }

  if (!CONFIRMED) {
    console.error("\n--apply requires --confirm. Nothing has been changed.\n");
    process.exit(1);
  }

  // The export carries employee_bank_accounts and employee_compensation rows.
  // They are fictional, and they are still exactly the shape of the data this
  // project is most careful about — so the destination has to be named, and it
  // has to sit outside the repository. This defaulted to
  // "demo-companies-export.json" in the working directory for one run, which
  // put a bank-account dump one `git add -A` away from being committed.
  if (!EXPORT_TO) {
    console.error("\n--apply requires --export <path>, outside this repository.\n");
    process.exit(1);
  }
  const inRepo = !/^([A-Za-z]:)?[\\/]/.test(EXPORT_TO);
  if (inRepo) {
    console.error(`\nRefusing to write the export to a relative path: ${EXPORT_TO}`);
    console.error("It contains bank and compensation rows. Give an absolute path outside the project.\n");
    process.exit(1);
  }

  // ------------------------------------------------------------- export ----
  //
  // Batched into a handful of round trips rather than one per table.
  //
  // Staging is reached through Supabase's **session pooler**, which drops a
  // connection that stays busy too long. Ninety-six sequential selects was
  // enough to lose it, and the client emitted an unhandled 'error' event that
  // killed the process outright — after the survey printed, which made it look
  // like the deletion had started. It had not. This is the same problem, and
  // the same fix, as the export phase of `backup-restore-drill.mjs`.
  console.log(`\n# Exporting before deleting`);
  const dump = { exportedAt: new Date().toISOString(), companies: targets, tables: {} };
  const BATCH = 12;
  for (let i = 0; i < counts.length; i += BATCH) {
    const slice = counts.slice(i, i + BATCH);
    const sql = slice
      .map(
        (c) =>
          `select '${c.table}' as t, coalesce(json_agg(x), '[]'::json) as rows
             from (select * from public.${c.table} where company_id = any($1)) x`,
      )
      .join("\n union all\n");
    const { rows } = await client.query(sql, [ids]);
    for (const r of rows) dump.tables[r.t] = r.rows;
  }
  writeFileSync(EXPORT_TO, JSON.stringify(dump, null, 1), "utf8");
  console.log(`  ${total.toLocaleString()} rows written to ${EXPORT_TO}`);

  // ------------------------------------------------------------- delete ----
  console.log(`\n# Deleting`);
  await client.query("begin");

  const remaining = new Map(counts.map((c) => [c.table, c.rows]));
  const removed = new Map();
  const lastError = new Map();
  let pass = 0;

  while (remaining.size > 0) {
    pass++;
    let progress = false;
    for (const table of [...remaining.keys()]) {
      await client.query("savepoint del");
      try {
        const res = await client.query(
          `delete from public.${table} where company_id = any($1)`,
          [ids],
        );
        await client.query("release savepoint del");
        removed.set(table, (removed.get(table) ?? 0) + res.rowCount);
        remaining.delete(table);
        if (res.rowCount > 0) progress = true;
      } catch (err) {
        // Something still references these rows — usually another table that a
        // later pass will clear. The message is kept rather than swallowed: if
        // the loop stalls, the reason it stalled is the only useful output,
        // and an empty catch turns a five-minute diagnosis into a hunt.
        lastError.set(table, err.message);
        await client.query("rollback to savepoint del");
      }
    }
    if (!progress) break;
  }

  const deleted = [...removed.values()].reduce((a, b) => a + b, 0);
  console.log(`  ${deleted.toLocaleString()} rows removed in ${pass} passes`);

  if (remaining.size > 0) {
    console.log(`\n  ${remaining.size} table(s) kept their rows:`);
    for (const [t, n] of remaining) {
      console.log(`    ${t} (${n})`);
      const why = lastError.get(t);
      if (why) console.log(`      ${why.split("\n")[0]}`);
    }
  }

  // Archive rather than delete. See IMMUTABLE above: the audit trail holds a
  // foreign key to these rows and refuses to be deleted, so `delete from
  // companies` cannot succeed and should not be made to.
  const res = await client.query(
    `update public.companies set is_archived = true where id = any($1)`,
    [ids],
  );
  await client.query("commit");

  console.log(`\n  ${res.rowCount} companies archived — hidden from the switcher`);
  console.log(`  and every screen, with their audit trail intact.`);

  const { rows: left } = await client.query(
    `select count(*)::int as n from public.companies where not is_archived`,
  );
  console.log(`\n  ${left[0].n} companies remain visible — the Ensign Holdings group.\n`);
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error("failed:", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
