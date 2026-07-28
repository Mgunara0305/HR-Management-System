/**
 * Phase 6 live verification: policies and acknowledgement, discipline,
 * grievances, whistleblowing and health and safety over HTTP with real GoTrue
 * sessions.
 *
 * The confidentiality checks are the point of this harness. A line manager
 * must not reach a disciplinary case or a grievance through the hierarchy; the
 * subject of a grievance must not reach it at all; whistleblowing must be
 * visible only to its handlers; and injury detail must stay behind the medical
 * permission.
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

const CASE      = "e4000006-0000-0000-0000-000000000001";
const GRIEVANCE = "e8000006-0000-0000-0000-000000000001";
const INCIDENT  = "ea000006-0000-0000-0000-000000000001";

// ---------------------------------------------------------------------------
console.log("# Company HR (Rudo) — runs discipline and grievances");
const hr = await signIn("hr.acacia@zimgroup.example");
check("company HR authenticates", !!hr);

const pol = await get("/policies", hr);
check("policy library renders", pol.status === 200);
check("published policies are listed", /Code of conduct|Health and safety policy/i.test(pol.html));

const disc = await get("/relations/discipline", hr);
check("disciplinary case list renders", disc.status === 200);
check("the seeded case is listed", /DC-2026-001/.test(disc.html));

const cas = await get(`/relations/discipline/${CASE}`, hr);
check("case detail renders", cas.status === 200);
check("allegations are shown", /late arrival|allegation/i.test(cas.html));
check(
  "the record shows whether the allegation was put to the employee",
  /notified|put to the employee|notice/i.test(cas.html),
);
check("the hearing is shown", /hearing/i.test(cas.html));

const gr = await get("/relations/grievances", hr);
check("grievance list renders", gr.status === 200);
check("the seeded grievance is listed", /GR-2026-001|workload/i.test(gr.html));

const grd = await get(`/relations/grievances/${GRIEVANCE}`, hr);
check("grievance detail renders", grd.status === 200);

const saf = await get("/safety", hr);
check("safety hub renders", saf.status === 200);
check("statistics are shown", /incident|near miss/i.test(saf.html));
check(
  "the near-miss figure carries its interpretation note",
  /good reporting|indicative/i.test(saf.html),
);

const inc = await get(`/safety/incidents/${INCIDENT}`, hr);
check("incident detail renders", inc.status === 200);
check("root cause is shown", /root cause|system/i.test(inc.html));
check(
  "injury detail is restricted from company HR",
  !/laceration|index finger/i.test(inc.html),
);

const insp = await get("/safety/inspections", hr);
check("inspections render", insp.status === 200);
const ppe = await get("/safety/ppe", hr);
check("PPE register renders", ppe.status === 200);

// Company HR must not reach whistleblowing.
const wbHr = await get("/relations/whistleblowing", hr);
check(
  "company HR cannot open whistleblowing reports",
  wbHr.status !== 200 || !/WB-|anonymous report/i.test(wbHr.html),
);

// ---------------------------------------------------------------------------
console.log("# Group HR (Tapiwa) — receives whistleblowing, hears appeals");
const ghr = await signIn("grouphr@zimgroup.example");
const wb = await get("/relations/whistleblowing", ghr);
check("whistleblowing list renders for its handler", wb.status === 200);

// ---------------------------------------------------------------------------
console.log("# Line manager (Farai) — no access through the hierarchy");
const mgr = await signIn("manager@zimgroup.example");

const mgrDisc = await get("/relations/discipline", mgr);
check(
  "a manager cannot open the disciplinary case list",
  mgrDisc.status !== 200 || !/DC-2026-001/.test(mgrDisc.html),
);
const mgrCase = await get(`/relations/discipline/${CASE}`, mgr);
check(
  "a manager cannot open their report's disciplinary case",
  mgrCase.status !== 200 || !/late arrival/i.test(mgrCase.html),
);
const mgrGr = await get(`/relations/grievances/${GRIEVANCE}`, mgr);
check(
  "a manager cannot open a grievance they do not handle",
  mgrGr.status !== 200 || !/desired outcome/i.test(mgrGr.html),
);
const mgrWb = await get("/relations/whistleblowing", mgr);
check(
  "a manager cannot open whistleblowing",
  mgrWb.status !== 200 || !/WB-/.test(mgrWb.html),
);

// Safety is deliberately open.
const mgrSaf = await get("/safety", mgr);
check("a manager can see safety information", mgrSaf.status === 200);
const mgrInc = await get(`/safety/incidents/${INCIDENT}`, mgr);
check(
  "a manager sees the incident but not the injury detail",
  mgrInc.status !== 200 || !/laceration|index finger/i.test(mgrInc.html),
);

// ---------------------------------------------------------------------------
console.log("# Employee (Nyasha) — own record, and a way to raise a concern");
const emp = await signIn("employee@zimgroup.example");

const myPol = await get("/my/policies", emp);
check("employee policy page renders", myPol.status === 200);
check(
  "outstanding acknowledgements are shown",
  /acknowledge|outstanding|read and understood/i.test(myPol.html),
);

const conc = await get("/my/concerns", emp);
check("the raise-a-concern page renders", conc.status === 200);
check("a grievance route is offered", /grievance/i.test(conc.html));
check("an anonymous route is offered", /anonymous/i.test(conc.html));
check(
  "following up an anonymous report is possible",
  /reference/i.test(conc.html) && /code/i.test(conc.html),
);

const mySaf = await get("/my/safety", emp);
check("employee safety page renders", mySaf.status === 200);

const empDisc = await get("/relations/discipline", emp);
check(
  "an employee cannot open the disciplinary case list",
  empDisc.status !== 200 || !/DC-2026-001/.test(empDisc.html),
);
const empWb = await get("/relations/whistleblowing", emp);
check(
  "an employee cannot open whistleblowing administration",
  empWb.status !== 200 || !/WB-/.test(empWb.html),
);
const empGr = await get("/relations/grievances", emp);
check(
  "an employee cannot open the grievance queue",
  empGr.status !== 200 || !/GR-2026-001/.test(empGr.html),
);

// Every employee must be able to report a safety concern.
const rep = await get("/safety/report", emp);
check("an employee can open the safety report form", rep.status === 200);
check("near misses are explicitly invited", /near miss/i.test(rep.html));

// ---------------------------------------------------------------------------
console.log("# IT administrator — no employee-relations data");
const it = await signIn("itadmin@zimgroup.example");
const itDisc = await get("/relations/discipline", it);
check(
  "IT administrator sees no disciplinary cases",
  itDisc.status !== 200 || !/DC-2026-001/.test(itDisc.html),
);
const itWb = await get("/relations/whistleblowing", it);
check(
  "IT administrator sees no whistleblowing reports",
  itWb.status !== 200 || !/WB-/.test(itWb.html),
);

// ---------------------------------------------------------------------------
console.log("# Anonymous");
for (const path of ["/policies", "/relations/discipline", "/safety", "/my/concerns"]) {
  const r = await get(path, null);
  check(`anonymous is redirected away from ${path}`, r.status !== 200);
}

// ---------------------------------------------------------------------------
console.log("# Navigation");
const navHr = await get("/dashboard", hr);
check("relations section appears for HR", /\/relations\/discipline/.test(navHr.html));
const navEmp = await get("/dashboard", emp);
check(
  "disciplinary does not appear in employee navigation",
  !/href="\/relations\/discipline"/.test(navEmp.html),
);
check("policies appear for an employee", /\/my\/policies/.test(navEmp.html));
check("raising a concern appears for an employee", /\/my\/concerns/.test(navEmp.html));

console.log(`\n# Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
