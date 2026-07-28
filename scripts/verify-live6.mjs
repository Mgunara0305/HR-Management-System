/**
 * Phase 4 live verification: payroll workspace, configuration, loans,
 * payslip self-service and the employee payroll tab over HTTP with real
 * GoTrue sessions — plus the confidentiality boundaries that matter most in
 * this phase (managers and IT see no pay data; employees see only their own).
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

const RUN = "f1000004-0000-0000-0000-000000000001";

// ---------------------------------------------------------------------------
console.log("# Payroll manager (Blessing) — the processing role");
const pay = await signIn("payroll@zimgroup.example");
check("payroll manager authenticates", !!pay);

const runs = await get("/payroll", pay);
check("payroll run list renders", runs.status === 200 && /Reference/.test(runs.html));
check("run list shows the seeded June run", /PR-2026-06|2026-06/.test(runs.html));
check("run list shows a lifecycle status", /draft|calculated|locked|paid/i.test(runs.html));

const run = await get(`/payroll/${RUN}`, pay);
check("run workspace renders", run.status === 200);
check("control totals are shown", /Control totals/.test(run.html));
check("reconciliation card is shown", /Reconciliation/.test(run.html));
check("employee results are listed", /Employee results/.test(run.html));
check("results reference real employees", /ACA-\d{4}/.test(run.html));
// Strip UUIDs and ISO dates first — their digit groups are not account
// numbers, and matching them would make this check meaningless.
const withoutIds = run.html
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "")
  .replace(/\d{4}-\d{2}-\d{2}/g, "");
check(
  "no full bank account numbers appear in the workspace",
  !/\b\d{8,}\b/.test(withoutIds),
  (withoutIds.match(/\b\d{8,}\b/g) ?? []).slice(0, 3).join(","),
);
check(
  "bank details are shown in masked form",
  /•|\*{3,}|•/.test(run.html) || !/bank/i.test(run.html),
);
check("approval history is shown", /Approval history/.test(run.html));

const cfg = await get("/payroll/configuration", pay);
check("configuration page renders", cfg.status === 200);
check(
  "statutory rules are listed with provenance",
  /statutory/i.test(cfg.html) && /source|reference/i.test(cfg.html),
);
check(
  "placeholder rates are labelled as such",
  /placeholder|illustrative|not.{0,20}legal/i.test(cfg.html),
);
check("earning and deduction types are listed", /earning/i.test(cfg.html) && /deduction/i.test(cfg.html));

const loans = await get("/payroll/loans", pay);
check("loans page renders", loans.status === 200);
check("the seeded active loan is visible", /active|outstanding|balance/i.test(loans.html));

// ---------------------------------------------------------------------------
console.log("# Employee (Nyasha) — own payslips only");
const emp = await signIn("employee@zimgroup.example");

const mine = await get("/my/payslips", emp);
check("payslip self-service renders", mine.status === 200 && /payslip/i.test(mine.html));
check("own pay details are shown", /My pay details/i.test(mine.html));

const empRuns = await get("/payroll", emp);
check(
  "employee sees no payroll runs",
  empRuns.status !== 200 || !/ACA-\d{4}/.test(empRuns.html),
);
const empCfg = await get("/payroll/configuration", emp);
check(
  "employee cannot reach payroll configuration",
  empCfg.status !== 200 || !/tax band/i.test(empCfg.html),
);
const empRun = await get(`/payroll/${RUN}`, emp);
check(
  "employee cannot open a payroll run",
  empRun.status !== 200 || !/Control totals/.test(empRun.html),
);

// ---------------------------------------------------------------------------
console.log("# Manager (Farai) — hierarchy does not extend to pay");
const mgr = await signIn("manager@zimgroup.example");

const mgrRuns = await get("/payroll", mgr);
check(
  "manager sees no payroll runs",
  mgrRuns.status !== 200 || !/Control totals/.test(mgrRuns.html),
);
const mgrEmp = await get("/employees/33333333-3333-3333-3333-000000000004/payroll", mgr);
check(
  "manager cannot see a direct report's salary tab",
  mgrEmp.status !== 200 || !/basic salary/i.test(mgrEmp.html),
);

// ---------------------------------------------------------------------------
console.log("# Company HR (Rudo) — people data yes, payroll processing no");
const hr = await signIn("hr.acacia@zimgroup.example");

const hrEmp = await get("/employees/33333333-3333-3333-3333-000000000004/payroll", hr);
check("HR can open the employee payroll tab", hrEmp.status === 200);
check("compensation history is shown to HR", /salary|compensation/i.test(hrEmp.html));

const hrRuns = await get("/payroll", hr);
check(
  "company HR is not offered payroll processing",
  !/Calculate|Submit for approval/i.test(hrRuns.html),
);

// ---------------------------------------------------------------------------
console.log("# IT administrator (Kudzai) — nothing financial");
const it = await signIn("itadmin@zimgroup.example");

const itRuns = await get("/payroll", it);
check(
  "IT administrator sees no payroll data",
  itRuns.status !== 200 || !/ACA-\d{4}/.test(itRuns.html),
);
const itSlips = await get("/my/payslips", it);
check(
  "IT administrator has no payslips",
  itSlips.status !== 200 || !/Net pay/.test(itSlips.html) || /No employee record|no payslip/i.test(itSlips.html),
);

// ---------------------------------------------------------------------------
console.log("# Auditor — read-only");
const aud = await signIn("auditor@zimgroup.example");
const audRuns = await get("/payroll", aud);
check(
  "auditor is offered no processing controls",
  !/Calculate payroll|Submit for approval|Approve run/i.test(audRuns.html),
);

// ---------------------------------------------------------------------------
console.log("# Anonymous");
const anonRuns = await get("/payroll", null);
check("anonymous is redirected away from payroll", anonRuns.status !== 200);
const anonSlips = await get("/my/payslips", null);
check("anonymous is redirected away from payslips", anonSlips.status !== 200);

// ---------------------------------------------------------------------------
console.log("# Navigation");
const nav = await get("/dashboard", pay);
check("payroll appears in navigation for the payroll role", /\/payroll/.test(nav.html));
const navEmp = await get("/dashboard", emp);
check(
  "payroll does not appear in navigation for an employee",
  !/href="\/payroll"/.test(navEmp.html),
);
check("payslips appear in employee navigation", /\/my\/payslips/.test(navEmp.html));

console.log(`\n# Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
