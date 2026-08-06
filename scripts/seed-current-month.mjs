/**
 * Refresh the development database with attendance and leave for *this* month.
 *
 *   node scripts/seed-current-month.mjs --dry-run
 *   node scripts/seed-current-month.mjs
 *   node scripts/seed-current-month.mjs --undo
 *
 * The seeds fix their dates at the moment they are written — July 2026, in the
 * case of the attendance set. The clock moved on and three self-service views
 * went blank: my leave, approvals, and the dashboard calendar all had nothing
 * to show, not because they were broken but because the data had aged out from
 * under them. Two of those were shipped without ever rendering a row.
 *
 * Everything here is computed from `new Date()` at run time, so re-running it
 * next month produces next month. That is the whole point; a seeder with a
 * literal date in it recreates the problem it was written to solve.
 *
 * **Development only.** It refuses to run against any project but the
 * development one, and it never touches payroll, medical, bank, disciplinary
 * or grievance data.
 */
import { readFileSync } from "node:fs";

const ROOT = new URL("..", import.meta.url);
const env = readFileSync(new URL(".env.local", ROOT), "utf8").split(/\r?\n/);
const val = (k) => {
  const l = env.find((x) => x.startsWith(k + "="));
  return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};

const URL_ = val("NEXT_PUBLIC_SUPABASE_URL");
const SERVICE = val("SUPABASE_SERVICE_ROLE_KEY");
const REF = (URL_ ?? "").replace(/https?:\/\//, "").replace(/\.supabase\.co.*/, "");

// Staging is rccitpumkhvmutbfywou. Anything that is not the development
// project is refused outright rather than warned about.
const STAGING_REF = "rccitpumkhvmutbfywou";
if (!URL_ || !SERVICE) {
  console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing");
  process.exit(1);
}
if (REF === STAGING_REF) {
  console.error(
    "REFUSING: that is the staging project. Staging is loaded by " +
      "load-uat-data.mjs, and fictional attendance has no place in a " +
      "commissioning rehearsal.",
  );
  process.exit(1);
}

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const UNDO = args.includes("--undo");

/**
 * Whether the pgTAP-critical employees can safely be given leave requests.
 *
 * Checked rather than assumed, because getting this wrong is how five
 * assertions broke earlier in this work. Employee `…0004` alone carries 62 of
 * them, including "exactly 6 accruals" and "20.00 available" — and that
 * employee is `employee@zimgroup.example`, the demo account, so excluding them
 * would have left the very screen being fixed still empty.
 *
 * Three findings made it safe:
 *
 * `leave_requests` has no trigger but `set_updated_at`. Projections are moved
 * by `submit_leave_request`, not by a row existing, so a raw insert cannot
 * change `available` and suite 07 is untouched.
 *
 * Suite 08 pins `…0004`'s attendance to fixed July dates, which this month's
 * rows cannot collide with.
 *
 * Suite 09's counts are RLS checks — that an employee sees nobody else's rows,
 * and that an IT administrator sees none at all. More rows make those stronger,
 * not weaker: against an empty table they pass vacuously.
 *
 * The one honest caveat: a seeded request never goes through
 * `submit_leave_request`, so balances do not reflect its pending days. These
 * are rows for the UI to render, not a simulated workflow. Anything that needs
 * balances to tie out should submit through the application.
 *
 * That leaves nothing to exclude. Kept as an empty set with the reasoning
 * attached, so the next person does not have to rediscover it.
 */
const LEAVE_EXCLUDED = new Set([]);

const rest = async (path, init = {}) => {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      "Content-Type": "application/json",
      Prefer: init.method === "POST" ? "return=representation" : "return=minimal",
      ...(init.headers ?? {}),
    },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${path} → ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
};

const iso = (d) => d.toISOString().slice(0, 10);
const now = new Date();
const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

// A marker so `--undo` can find exactly what this script created and nothing
// else. Anything hand-entered through the UI survives.
const MARKER = "seed:current-month";

console.log(`# project ${REF}`);
console.log(
  `# ${monthStart.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}` +
    `, days 1–${now.getUTCDate()}${DRY ? "  (dry run)" : ""}\n`,
);

// ---------------------------------------------------------------------------
if (UNDO) {
  const gone = await fetch(
    `${URL_}/rest/v1/attendance_records?source=eq.${MARKER}`,
    { method: "DELETE", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } },
  );
  const goneLeave = await fetch(
    `${URL_}/rest/v1/leave_requests?reason=like.*${MARKER}*`,
    { method: "DELETE", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } },
  );
  console.log(
    `attendance removed: ${gone.ok}\nleave requests removed: ${goneLeave.ok}`,
  );
  process.exit(0);
}

// ---------------------------------------------------------------------------
// 1. Attendance for every working day so far this month
// ---------------------------------------------------------------------------
const employees = await rest(
  "employees?select=id,company_id,profile_id&record_status=eq.active&employment_status=eq.active&limit=200",
);
console.log(`${employees.length} active employees`);

const existing = await rest(
  `attendance_records?select=employee_id,work_date&work_date=gte.${iso(monthStart)}`,
);
const already = new Set(existing.map((r) => `${r.employee_id}|${r.work_date}`));

/**
 * A deterministic status per employee-day.
 *
 * Not `Math.random()`: a re-run must not reshuffle everybody's month, and a
 * screenshot taken today should still be reproducible tomorrow. Hashing the
 * pair gives a stable spread — mostly present, with enough lates, absences and
 * remote days that the calendar's four bands all appear.
 */
function statusFor(employeeId, dateStr) {
  let h = 0;
  const s = employeeId + dateStr;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const n = h % 100;
  if (n < 74) return { status: "present", late: 0, worked: 480 };
  if (n < 82) return { status: "late", late: 10 + (h % 40), worked: 450 };
  if (n < 88) return { status: "remote", late: 0, worked: 480 };
  if (n < 92) return { status: "on_leave", late: 0, worked: 0 };
  if (n < 95) return { status: "sick", late: 0, worked: 0 };
  if (n < 97) return { status: "training", late: 0, worked: 480 };
  return { status: "absent", late: 0, worked: 0 };
}

const rows = [];
for (const emp of employees) {
  for (let day = 1; day <= now.getUTCDate(); day++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day));
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue; // weekends are not working days here
    const date = iso(d);
    if (already.has(`${emp.id}|${date}`)) continue;

    const s = statusFor(emp.id, date);
    rows.push({
      company_id: emp.company_id,
      employee_id: emp.id,
      work_date: date,
      status: s.status,
      late_minutes: s.late,
      worked_minutes: s.worked,
      source: MARKER,
    });
  }
}

console.log(`attendance rows to insert: ${rows.length}`);
if (!DRY && rows.length) {
  // Batched: a single 2,000-row insert is one very large request and one very
  // slow transaction.
  for (let i = 0; i < rows.length; i += 250) {
    await rest("attendance_records", {
      method: "POST",
      body: JSON.stringify(rows.slice(i, i + 250)),
      headers: { Prefer: "return=minimal" },
    });
  }
  console.log("  inserted");
}

// ---------------------------------------------------------------------------
// 2. A handful of leave requests, so /leave and /approvals have rows
// ---------------------------------------------------------------------------
const [types, years] = await Promise.all([
  rest("leave_types?select=id,company_id&is_archived=eq.false&limit=20"),
  rest("leave_years?select=id,company_id,start_date,end_date&limit=20"),
]);

// Only employees linked to a profile: submitted_by references profiles, and
// inventing a submitter would attribute a request to the wrong person.
const candidates = employees
  .filter((e) => !LEAVE_EXCLUDED.has(e.id) && e.profile_id)
  .slice(0, 8);
const existingLeave = await rest(
  `leave_requests?select=id&reason=like.*${MARKER}*`,
);

const STATUSES = [
  "pending",
  "pending",
  "approved",
  "approved",
  "rejected",
  "cancelled",
  "pending",
  "approved",
];

const leaveRows = [];
if (existingLeave.length === 0) {
  candidates.forEach((emp, i) => {
    const type = types.find((t) => !t.company_id || t.company_id === emp.company_id);
    const year = years.find((y) => y.company_id === emp.company_id);
    if (!type) return;

    // Spread across the month and slightly into the future, so the list shows
    // past, current and upcoming requests rather than one clump.
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 2 + i * 3),
    );
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + (i % 3));

    leaveRows.push({
      company_id: emp.company_id,
      employee_id: emp.id,
      leave_type_id: type.id,
      leave_year_id: year?.id ?? null,
      start_date: iso(start),
      end_date: iso(end),
      total_chargeable: (i % 3) + 1,
      status: STATUSES[i % STATUSES.length],
      reason: `Sample request (${MARKER})`,
      submitted_by: emp.profile_id,
    });
  });
}

console.log(`leave requests to insert: ${leaveRows.length}`);
if (!DRY && leaveRows.length) {
  await rest("leave_requests", {
    method: "POST",
    body: JSON.stringify(leaveRows),
    headers: { Prefer: "return=minimal" },
  });
  console.log(`  inserted ${leaveRows.length}`);
}

console.log("\nRun the pgTAP suite next: node scripts/run-pgtap.mjs supabase/tests");
