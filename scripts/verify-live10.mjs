/**
 * Phase 8 live verification: governed reports, permission-filtered search and
 * the AI assistant, over HTTP with real GoTrue sessions.
 *
 * The checks that matter most here: the same report returns different rows to
 * different people; search never discloses a record by counting it; the
 * assistant offers a tool list computed from the caller rather than a fixed
 * one; and the categories it must never reach are absent for everybody,
 * including the people who hold the permission for them.
 *
 * The last point is the one worth stating plainly — a payroll officer holds
 * `payroll.read` and still gets no payroll tool, because the restriction is on
 * the assistant, not on them.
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

/** Counts data rows in the rendered report table. */
const bodyRowCount = (html) => {
  const m = html.match(/<tbody[\s\S]*?<\/tbody>/i);
  return m ? (m[0].match(/<tr/gi) ?? []).length : 0;
};

// ---------------------------------------------------------------------------
console.log("# Group HR administrator — the broad view");
const admin = await signIn("grouphr@zimgroup.example");
check("group HR administrator authenticates", !!admin);

const cat = await get("/reports", admin);
check("report catalogue renders", cat.status === 200);
check("the catalogue lists reports", /Headcount/.test(cat.html));
check("the catalogue publishes metric definitions", /Method:/.test(cat.html));
check(
  "a metric caveat is shown next to the metric",
  /Read with care/.test(cat.html),
);
check(
  "turnover rate states that it mixes reasons for leaving",
  /Includes every reason for leaving/.test(cat.html),
);

const headAdmin = await get("/reports/headcount", admin);
check("headcount report runs", headAdmin.status === 200);
const adminRows = bodyRowCount(headAdmin.html);
check("headcount returns rows to an administrator", adminRows > 0, `${adminRows} rows`);
check(
  "the report says it runs as the caller",
  /Runs as you/.test(headAdmin.html),
);

const leaveAdmin = await get("/reports/leave_balances", admin);
check("leave balances report runs", leaveAdmin.status === 200);
const adminLeaveRows = bodyRowCount(leaveAdmin.html);
check("leave balances returns many rows to an administrator", adminLeaveRows > 5,
  `${adminLeaveRows} rows`);

const searchAdmin = await get("/search?q=Chikafu", admin);
check("search renders", searchAdmin.status === 200);
check("search finds an employee by surname", /Chikafu/.test(searchAdmin.html));

const searchNone = await get("/search?q=zzzznotathing", admin);
check("a search with no matches says so", /Nothing found/.test(searchNone.html));

// ---------------------------------------------------------------------------
console.log("\n# Ordinary employee — the same reports, narrower");
const emp = await signIn("employee@zimgroup.example");
check("employee authenticates", !!emp);

// Reports are an administrative surface. An employee reaches their own leave
// through self-service, not through the reporting module, so they hold no
// `reports.read` and the module refuses them.
const leaveEmp = await get("/reports/leave_balances", emp);
check(
  "the reports module refuses an employee who holds no reports.read",
  /permission/i.test(leaveEmp.html) && bodyRowCount(leaveEmp.html) === 0,
);
check(
  "Reports is absent from the employee's navigation",
  !/>Reports</.test(leaveEmp.html),
);
check(
  "...but Search and the Assistant are present for them",
  /Search/.test(leaveEmp.html) && /Assistant/.test(leaveEmp.html),
);

// The same report, run by someone with narrower scope, returns fewer rows.
// This is the property that lets one catalogue serve everybody.
const companyHr = await signIn("hr.acacia@zimgroup.example");
check("company HR manager authenticates", !!companyHr);
const leaveHr = await get("/reports/leave_balances", companyHr);
check("the company HR manager may run the leave report", leaveHr.status === 200);
const hrLeaveRows = bodyRowCount(leaveHr.html);
check(
  "a company-scoped user sees no more leave rows than a group-scoped one",
  hrLeaveRows > 0 && hrLeaveRows <= adminLeaveRows,
  `${hrLeaveRows} vs ${adminLeaveRows}`,
);

const payHr = await get("/reports/payroll_summary", companyHr);
check(
  "the payroll summary shows nothing to someone without payroll.read",
  payHr.status !== 200 || bodyRowCount(payHr.html) === 0,
);

// The Phase 8 fix: the asset register is administrative, holding your own
// laptop is not. The register is now narrower for the HR manager than the
// group administrator, and refused outright to an employee.
const assetEmp = await get("/reports/asset_register", emp);
check(
  "the asset register is refused to an ordinary employee",
  bodyRowCount(assetEmp.html) === 0,
);

const searchEmp = await get("/search?q=a", emp);
check("search runs for an employee", searchEmp.status === 200);
check(
  "search tells the employee it is scoped to them",
  /only what you are allowed to open/i.test(searchEmp.html),
);

// ---------------------------------------------------------------------------
console.log("\n# The assistant");
const asstAdmin = await get("/assistant", admin);
check("assistant renders for the administrator", asstAdmin.status === 200);
check("the tool list is shown", /What it can reach/.test(asstAdmin.html));
check("headcount is offered", /Headcount/.test(asstAdmin.html));
check(
  "the page states the list is computed from the caller's permissions",
  /computed from your own permissions/.test(asstAdmin.html),
);
check(
  "the page states what the assistant will not do",
  /What it will not do/.test(asstAdmin.html),
);
check(
  "it says employment decisions belong to accountable people",
  /accountable for them/.test(asstAdmin.html),
);

// The important one: a payroll officer holds payroll.read and still gets no
// payroll tool, because the restriction is on the assistant, not on them.
const payroll = await signIn("payroll@zimgroup.example");
check("payroll officer authenticates", !!payroll);
const asstPay = await get("/assistant", payroll);
check("assistant renders for the payroll officer", asstPay.status === 200);
const asideOnly = asstPay.html.match(/What it can reach[\s\S]*?What it will not do/)?.[0] ?? "";
check(
  "the payroll officer is offered no pay-related tool",
  !/Payroll|payroll/.test(asideOnly),
);
check(
  "the payroll officer is still offered their own record",
  /Your own record/.test(asideOnly),
);

const asstEmp = await get("/assistant", emp);
check("assistant renders for an ordinary employee", asstEmp.status === 200);
const empAside = asstEmp.html.match(/What it can reach[\s\S]*?What it will not do/)?.[0] ?? "";
check(
  "an ordinary employee is offered at least their own record",
  /Your own record/.test(empAside),
);
check(
  "an ordinary employee is not told there is nothing available",
  !/Nothing at the moment/.test(empAside),
);

// ---------------------------------------------------------------------------
console.log("\n# Navigation and gating");
const auditor = await signIn("auditor@zimgroup.example");
check("auditor authenticates", !!auditor);
const navAudit = await get("/dashboard", auditor);
check("the Insights section appears in navigation", /Insights/.test(navAudit.html));

const anon = await get("/reports", null);
check("reports require a session", anon.status === 307 || anon.status === 302);
const anonSearch = await get("/search?q=test", null);
check("search requires a session", anonSearch.status === 307 || anonSearch.status === 302);
const anonAsst = await get("/assistant", null);
check("the assistant requires a session", anonAsst.status === 307 || anonAsst.status === 302);

// Next streams the layout before the page component runs, so the status line
// has already been sent by the time notFound() is reached — the not-found page
// is rendered into the open stream rather than changing the status code.
const missing = await get("/reports/not_a_report", admin);
check(
  "an unknown report code renders the not-found page",
  /404|not found|does not exist/i.test(missing.html),
);

// ---------------------------------------------------------------------------
console.log(`\n# ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
