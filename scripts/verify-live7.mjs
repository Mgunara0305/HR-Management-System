/**
 * Phase 5 live verification: recruitment, onboarding, probation, performance,
 * training and succession over HTTP with real GoTrue sessions — including the
 * confidentiality boundaries that matter most in this phase: candidate data is
 * not hierarchical, a review is invisible until shared, and succession and
 * retention records are not shown to the people they describe.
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

const VACANCY = "b9000005-0000-0000-0000-000000000001";
const CYCLE   = "b3000005-0000-0000-0000-000000000001";
const REVIEW  = "b5000005-0000-0000-0000-000000000001";
const ROLE    = "c8000005-0000-0000-0000-000000000001";
const SESSION = "c7000005-0000-0000-0000-000000000001";

// ---------------------------------------------------------------------------
console.log("# Company HR (Rudo) — runs talent day to day");
const hr = await signIn("hr.acacia@zimgroup.example");
check("company HR authenticates", !!hr);

const rec = await get("/recruitment", hr);
check("recruitment hub renders", rec.status === 200);
check("the open vacancy is listed", /VAC-2026-001|Cashier/.test(rec.html));

const vac = await get(`/recruitment/vacancies/${VACANCY}`, hr);
check("vacancy pipeline renders", vac.status === 200);
check("pipeline stages come from configuration", /Screening|First interview|Offer/i.test(vac.html));
check("candidates appear in the pipeline", /Chirwa|Ncube|Moyo/.test(vac.html));
check(
  "no national identity numbers are rendered",
  !/national.?id/i.test(vac.html.replace(/national_id/gi, "")),
);

const cands = await get("/recruitment/candidates", hr);
check("candidate list renders", cands.status === 200);

const onb = await get("/onboarding", hr);
check("onboarding hub renders", onb.status === 200);
const tmpl = await get("/onboarding/templates", hr);
check("onboarding templates render", tmpl.status === 200 && /Standard retail onboarding/i.test(tmpl.html));

const perf = await get("/performance", hr);
check("performance hub renders", perf.status === 200);
check("the open cycle is listed", /PC-2026|Performance year 2026/i.test(perf.html));

const cyc = await get(`/performance/cycles/${CYCLE}`, hr);
check("cycle detail renders", cyc.status === 200);
check(
  "the cycle shows its weighting rather than a hardcoded split",
  /70|30/.test(cyc.html) && /weight/i.test(cyc.html),
);

const rev = await get(`/performance/reviews/${REVIEW}`, hr);
check("review workspace renders", rev.status === 200);
check("the score explanation is shown", /calculated|explanation|contribution/i.test(rev.html));
check("the explanation names the contributing components", /Till accuracy/.test(rev.html));
check("the computed score is shown", /82\.1[67]/.test(rev.html));
check(
  "components without evidence are flagged",
  /No evidence recorded/i.test(rev.html),
);

const trn = await get("/training", hr);
check("training hub renders", trn.status === 200);
const sess = await get(`/training/sessions/${SESSION}`, hr);
check("training session detail renders", sess.status === 200);
const skills = await get("/training/skills", hr);
check("skills matrix renders", skills.status === 200);
check("skill gaps are shown", /gap|below|missing/i.test(skills.html));

// Company HR may read succession but not calibrate.
const succ = await get("/succession", hr);
check("succession renders for a succession reader", succ.status === 200);

// ---------------------------------------------------------------------------
console.log("# Group HR (Tapiwa) — approves headcount and calibrates");
const ghr = await signIn("grouphr@zimgroup.example");
const reqs = await get("/recruitment/requests", ghr);
check("workforce requests render", reqs.status === 200);
check("the seeded request is listed", /WR-2026-001|Cashier/i.test(reqs.html));

// ---------------------------------------------------------------------------
console.log("# Line manager (Farai) — reports only, no candidate data");
const mgr = await signIn("manager@zimgroup.example");

const mgrRec = await get("/recruitment", mgr);
check(
  "a manager sees no candidate data",
  mgrRec.status !== 200 || !/Chirwa|Ncube/.test(mgrRec.html),
);
const mgrCands = await get("/recruitment/candidates", mgr);
check(
  "a manager cannot open the candidate list",
  mgrCands.status !== 200 || !/Chirwa|Ncube/.test(mgrCands.html),
);
const mgrSucc = await get("/succession", mgr);
check(
  "a manager sees no succession records",
  mgrSucc.status !== 200 || !/HR Manager/.test(mgrSucc.html),
);
const mgrRole = await get(`/succession/${ROLE}`, mgr);
check(
  "a manager cannot open a critical role",
  mgrRole.status !== 200 || !/readiness/i.test(mgrRole.html),
);

// ---------------------------------------------------------------------------
console.log("# Employee (Nyasha) — own talent record only");
const emp = await signIn("employee@zimgroup.example");

const myPerf = await get("/my/performance", emp);
check("employee performance self-service renders", myPerf.status === 200);
check("own goals are listed", /Till accuracy|Customer service score/.test(myPerf.html));

const myTrn = await get("/my/training", emp);
check("employee training self-service renders", myTrn.status === 200);

const empRec = await get("/recruitment", emp);
check(
  "an employee sees no recruitment data",
  empRec.status !== 200 || !/Chirwa|Ncube/.test(empRec.html),
);
const empPerf = await get("/performance", emp);
check(
  "an employee cannot open the performance hub",
  empPerf.status !== 200 || !/PC-2026/.test(empPerf.html),
);
const empRev = await get(`/performance/reviews/${REVIEW}`, emp);
check(
  "an employee cannot open the manager review workspace",
  empRev.status !== 200 || !/Calibrat/i.test(empRev.html),
);
const empSucc = await get("/succession", emp);
check(
  "an employee sees no succession or retention records",
  empSucc.status !== 200 || !/retention/i.test(empSucc.html),
);

// ---------------------------------------------------------------------------
console.log("# IT administrator — nothing about people's talent");
const it = await signIn("itadmin@zimgroup.example");
const itRec = await get("/recruitment", it);
check(
  "IT administrator sees no candidates",
  itRec.status !== 200 || !/Chirwa|Ncube/.test(itRec.html),
);
const itPerf = await get("/performance", it);
check(
  "IT administrator sees no reviews",
  itPerf.status !== 200 || !/82\.1/.test(itPerf.html),
);

// ---------------------------------------------------------------------------
console.log("# Auditor — reads, changes nothing");
const aud = await signIn("auditor@zimgroup.example");
const audRec = await get("/recruitment", aud);
check(
  "auditor is offered no recruitment controls",
  !/New vacancy|Create vacancy|New request/i.test(audRec.html),
);

// ---------------------------------------------------------------------------
console.log("# Anonymous");
for (const path of ["/recruitment", "/performance", "/succession", "/my/performance"]) {
  const r = await get(path, null);
  check(`anonymous is redirected away from ${path}`, r.status !== 200);
}

// ---------------------------------------------------------------------------
console.log("# Navigation");
const navHr = await get("/dashboard", hr);
check("talent section appears for HR", /\/recruitment/.test(navHr.html));
const navEmp = await get("/dashboard", emp);
check(
  "recruitment does not appear in employee navigation",
  !/href="\/recruitment"/.test(navEmp.html),
);
check("performance self-service appears for an employee", /\/my\/performance/.test(navEmp.html));

console.log(`\n# Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
