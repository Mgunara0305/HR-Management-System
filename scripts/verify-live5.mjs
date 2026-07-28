/**
 * Phase 3 live verification: leave, attendance, approvals, rosters, and
 * reports pages over HTTP with real GoTrue sessions, plus per-role scoping.
 */
import { readFileSync } from "node:fs";

const APP = "http://localhost:3000";
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/);
const val = (k) => {
  const l = env.find((x) => x.startsWith(k + "="));
  return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};
const URL_ = val("NEXT_PUBLIC_SUPABASE_URL");
const ANON = val("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const REF = URL_.replace(/https?:\/\//, "").replace(/\.supabase\.co.*/, "");

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) { passed++; console.log(`ok - ${name}`); }
  else { failed++; console.log(`NOT OK - ${name}${detail ? ` (${detail})` : ""}`); }
};

async function signIn(email) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Password!2345" }),
  });
  return r.ok ? await r.json() : null;
}
function cookieHeader(session) {
  const raw = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  const name = `sb-${REF}-auth-token`;
  const MAX = 3180;
  if (raw.length <= MAX) return `${name}=${raw}`;
  const parts = [];
  for (let i = 0; i * MAX < raw.length; i++)
    parts.push(`${name}.${i}=${raw.slice(i * MAX, (i + 1) * MAX)}`);
  return parts.join("; ");
}
const get = async (path, session) => {
  const r = await fetch(APP + path, {
    redirect: "manual",
    headers: session ? { cookie: cookieHeader(session) } : {},
  });
  return { status: r.status, html: r.status === 200 ? await r.text() : "" };
};

// ---------------------------------------------------------------------------
console.log("# Employee self-service (Nyasha)");
const emp = await signIn("employee@zimgroup.example");
check("employee authenticates", !!emp);

const leave = await get("/leave", emp);
check("leave page renders balances", leave.status === 200 && leave.html.includes("Annual leave"));
check("balance shows ledger-derived figures", /Available/i.test(leave.html));
check("request wizard is offered", /Request leave/i.test(leave.html));

const att = await get("/attendance", emp);
check("attendance page renders", att.status === 200);
check("timesheet shows derived statuses", /late|present|missing/i.test(att.html));
check("TOIL balance visible", /time off in lieu|TOIL/i.test(att.html));

const cal = await get("/leave/calendar", emp);
check("leave calendar renders", cal.status === 200);

const adminLeaveAsEmp = await get("/leave/admin", emp);
check(
  "employee denied leave administration (no accrual controls)",
  !adminLeaveAsEmp.html.includes("Run accrual") && !adminLeaveAsEmp.html.includes("Reconcil"),
);
const approvalsAsEmp = await get("/approvals", emp);
check(
  "employee sees no approval queues",
  !approvalsAsEmp.html.includes("Pending leave") || approvalsAsEmp.html.includes("no approval"),
);

// ---------------------------------------------------------------------------
console.log("# Manager (Farai)");
const mgr = await signIn("manager@zimgroup.example");
const approvals = await get("/approvals", mgr);
check("manager approvals inbox renders", approvals.status === 200);
check("inbox shows leave tab", /Leave/i.test(approvals.html));

const mgrCal = await get("/leave/calendar", mgr);
check("manager calendar renders team view", mgrCal.status === 200);

// ---------------------------------------------------------------------------
console.log("# HR administrator (Rudo)");
const hr = await signIn("hr.acacia@zimgroup.example");

const leaveAdmin = await get("/leave/admin", hr);
check("leave admin renders", leaveAdmin.status === 200);
check("policies with 2.5-day rule listed", /2\.5/.test(leaveAdmin.html));
check("accrual runner present", /accrual/i.test(leaveAdmin.html));
check("reconciliation present", /reconcil/i.test(leaveAdmin.html));

const attAdmin = await get("/attendance/admin?date=2026-07-22", hr);
check("attendance admin daily register renders", attAdmin.status === 200);
check("late day visible in register", /late/i.test(attAdmin.html));

const rosters = await get("/attendance/rosters", hr);
check("rosters page renders with shift templates", rosters.status === 200 && /Day shift/i.test(rosters.html));

const reports = await get("/reports/time", hr);
check("time reports hub renders balances", reports.status === 200 && /Available|balance/i.test(reports.html));

const otReport = await get("/reports/time?report=overtime", hr);
check("overtime report renders (payroll interface)", otReport.status === 200);

// Cross-company: group HR switching handled in Phase 2 harness; here verify
// HR sees no Baobab employee names in the balances report.
check(
  "no sibling-company employees in HR reports",
  !reports.html.includes("BAO-"),
);

// ---------------------------------------------------------------------------
console.log("# IT administrator (Kudzai)");
const it = await signIn("itadmin@zimgroup.example");
const itLeave = await get("/leave", it);
check(
  "IT admin gets empty self-service (no employee record)",
  itLeave.status === 200 && /No employee record/i.test(itLeave.html),
);
const itReports = await get("/reports/time", it);
check(
  "IT admin denied time reports data",
  !itReports.html.includes("ACA-"),
);

// ---------------------------------------------------------------------------
console.log("# Dashboard time section");
const dash = await get("/dashboard", hr);
check(
  "dashboard shows Time & leave today",
  /Time &(amp;)? leave today/i.test(dash.html),
);
check("dashboard shows present/late counts", /Present today/i.test(dash.html));

console.log(`\n# Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
