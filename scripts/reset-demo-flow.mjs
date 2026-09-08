/**
 * Put the demonstration company back to empty.
 *
 *   node scripts/reset-demo-flow.mjs            # development
 *   node scripts/reset-demo-flow.mjs --staging
 *
 * The training video creates a branch, a department, a grade, a position and
 * one employee while the camera is running. Codes are unique per company, so a
 * second take fails with "already exists" unless the first take is undone. This
 * is that undo.
 *
 * Scoped to one company and to the exact records the demo creates — it takes no
 * arguments for what to delete, because a reset script that accepts a target is
 * a deletion script wearing a friendly name.
 */
import pg from "pg";

import { resolveTarget } from "./lib/db-target.mjs";
import { DEMO } from "./lib/demo-flow.mjs";

const target = resolveTarget();
const client = new pg.Client({
  connectionString: target.url,
  ssl: { rejectUnauthorized: false },
  keepAlive: true,
});
client.on("error", (e) => console.error("connection:", e.message));
await client.connect();

try {
  const { rows: co } = await client.query(
    `select id, name from public.companies where name = $1 and not is_archived`,
    [DEMO.company],
  );
  if (!co[0]) {
    console.log(`${DEMO.company} not found on ${target.label} — nothing to reset.`);
    process.exit(0);
  }
  const companyId = co[0].id;
  console.log(`\n# Resetting ${co[0].name} on ${target.label}\n`);

  await client.query("begin");

  /**
   * Run a statement that is allowed to fail without poisoning the rest.
   *
   * A plain `.catch()` is not enough: the first failure aborts the whole
   * transaction in Postgres, and every statement after it returns 25P02
   * "current transaction is aborted". That is exactly what happened — one
   * missing table turned into four bogus "kept" lines and a reset that reset
   * nothing while reporting success.
   */
  const attempt = async (sql, params) => {
    await client.query("savepoint s");
    try {
      const r = await client.query(sql, params);
      await client.query("release savepoint s");
      return { ok: true, rowCount: r.rowCount };
    } catch (e) {
      await client.query("rollback to savepoint s");
      return { ok: false, message: e.message.split("\n")[0] };
    }
  };

  // The employee first: positions and departments cannot go while somebody is
  // assigned to them.
  const { rows: emp } = await client.query(
    `select id from public.employees
      where company_id = $1 and first_name = $2 and surname = $3`,
    [companyId, DEMO.employee.first, DEMO.employee.surname],
  );

  if (emp.length) {
    const ids = emp.map((e) => e.id);

    // Employee rows cannot be deleted — the delete cascades into an
    // append-only table and is refused, which is correct and is the same
    // constraint that keeps the demonstration companies alive.
    //
    // So archive them and release the email and phone instead. Without that
    // the duplicate check on step 1 sees the previous take's contact details
    // and refuses to save, and the next recording sits on step 1 with no
    // visible error at all.
    await attempt(
      `update public.employees
          set record_status = 'archived', work_email = null, phone = null
        where id = any($1)`,
      [ids],
    );
    // Children first, by hand, because this is a short and known list — the
    // fixpoint in remove-demo-companies exists for the 96-table case.
    for (const t of [
      "employee_assignments",
      "employee_contracts",
      "employee_history",
      "employee_bank_accounts",
      "employee_compensation",
      "employee_statutory_details",
      "employee_family_members",
      "employee_qualifications",
      "employee_skills",
      "leave_ledger",
      "leave_balance_projections",
    ]) {
      await attempt(`delete from public.${t} where employee_id = any($1)`, [ids]);
    }
    const r = await attempt(`delete from public.employees where id = any($1)`, [ids]);
    if (r.ok && r.rowCount) console.log(`  removed ${r.rowCount} employee(s)`);
    else console.log(`  archived ${ids.length} employee(s) — they cannot be deleted`);
  }

  // Any draft registrations left behind by an abandoned take.
  await attempt(
    `delete from public.employee_registration_drafts where company_id = $1`,
    [companyId],
  );

  for (const [table, column, value] of [
    ["positions", "code", DEMO.position.code],
    ["job_grades", "code", DEMO.grade.code],
    ["departments", "code", DEMO.department.code],
    ["branches", "code", DEMO.branch.code],
  ]) {
    const r = await attempt(
      `delete from public.${table} where company_id = $1 and ${column} = $2`,
      [companyId, value],
    );
    if (r.ok && r.rowCount) console.log(`  removed ${r.rowCount} from ${table}`);
    else if (!r.ok) console.log(`  ${table}: kept (${r.message})`);
  }

  await client.query("commit");
  console.log(`\n  ready for another take\n`);
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error("failed:", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
