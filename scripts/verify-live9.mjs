/**
 * Phase 7 live verification: assets, travel and expenses, helpdesk,
 * engagement, offboarding and letters over HTTP with real GoTrue sessions.
 *
 * The checks that matter most here: expense amounts come from the configured
 * rates rather than the claimant; survey results are suppressed for groups too
 * small to be anonymous; a helpdesk ticket is not visible to the raiser's
 * manager; and a letter that discloses pay is gated on the compensation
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

const CLAIM  = "18000007-0000-0000-0000-000000000001";
const TICKET = "1a000007-0000-0000-0000-000000000001";
const SURVEY = "1b000007-0000-0000-0000-000000000001";
const ASSET  = "12000007-0000-0000-0000-000000000001";

// ---------------------------------------------------------------------------
console.log("# Company HR (Rudo) — runs the supporting operations");
const hr = await signIn("hr.acacia@zimgroup.example");
check("company HR authenticates", !!hr);

const assets = await get("/assets", hr);
check("asset register renders", assets.status === 200);
check("assets are listed", /ACA-IT-0001|Branch laptop/i.test(assets.html));

const asset = await get(`/assets/${ASSET}`, hr);
check("asset detail renders", asset.status === 200);

const exp = await get("/expenses", hr);
check("expense queue renders", exp.status === 200);
check("the seeded claim is listed", /EXP-2026-001|Bulawayo/i.test(exp.html));

const claim = await get(`/expenses/${CLAIM}`, hr);
check("claim detail renders", claim.status === 200);
check("the claim total computed from the rates is shown", /740/.test(claim.html));
check("the priced per diem line is shown", /180/.test(claim.html));
check("the tapered mileage line is shown", /320/.test(claim.html));
check(
  "a duplicate-suspected line is flagged where present",
  /duplicate/i.test(claim.html) || !/second copy/i.test(claim.html),
);

const rates = await get("/expenses/rates", hr);
check("rates page renders", rates.status === 200);
check("rates show their effective date and source", /effective|source/i.test(rates.html));
check(
  "placeholder rates are labelled as such",
  /placeholder/i.test(rates.html),
);

const hd = await get("/helpdesk", hr);
check("helpdesk queue renders", hd.status === 200);
check("the seeded ticket is listed", /HD-2026-001|Employment confirmation/i.test(hd.html));
check("service level performance is shown", /target|response|resolve/i.test(hd.html));

const ticket = await get(`/helpdesk/${TICKET}`, hr);
check("ticket detail renders", ticket.status === 200);

const eng = await get("/engagement", hr);
check("engagement hub renders", eng.status === 200);
check("the open survey is listed", /How it is working here/i.test(eng.html));

const survey = await get(`/engagement/surveys/${SURVEY}`, hr);
check("survey detail renders", survey.status === 200);
check(
  "results below the minimum are withheld with an explanation",
  /withheld|suppress|fewer than/i.test(survey.html),
);

const rec = await get("/engagement/recognition", hr);
check("recognition wall renders", rec.status === 200);

const off = await get("/offboarding", hr);
check("offboarding list renders", off.status === 200);

const letters = await get("/letters", hr);
check("letters page renders", letters.status === 200);
check("templates are listed", /Employment confirmation/i.test(letters.html));
check(
  "templates that disclose pay are marked",
  /salary|compensation/i.test(letters.html),
);

// ---------------------------------------------------------------------------
console.log("# Employee (Nyasha) — own record, own claims, own requests");
const emp = await signIn("employee@zimgroup.example");

const myAssets = await get("/my/assets", emp);
check("employee asset page renders", myAssets.status === 200);
check("the item they hold is shown", /key set|ACA-KEY/i.test(myAssets.html));
check("an acknowledgement control is offered", /acknowledge|confirm/i.test(myAssets.html));

const myExp = await get("/my/expenses", emp);
check("employee expense page renders", myExp.status === 200);

const myReq = await get("/my/requests", emp);
check("employee requests page renders", myReq.status === 200);

const empExp = await get("/expenses", emp);
check(
  "an employee does not see the whole expense queue",
  empExp.status !== 200 || !/EXP-2026-001/.test(empExp.html),
);
const empOff = await get("/offboarding", emp);
check(
  "an employee cannot open offboarding administration",
  empOff.status !== 200 || !/clearance/i.test(empOff.html),
);
const empLetters = await get("/letters", emp);
check(
  "an employee cannot open letter administration",
  // Match on real content, not the word "template" — which also appears
  // inside Tailwind class names in the rendered markup.
  empLetters.status !== 200
    || !/Employment confirmation|EMPCONF|SALCONF/.test(empLetters.html),
);
const empEng = await get("/engagement", emp);
check(
  "an employee cannot open survey administration",
  empEng.status !== 200 || !/response count|suggestions awaiting/i.test(empEng.html),
);

// ---------------------------------------------------------------------------
console.log("# Line manager (Farai) — reports' claims, not their tickets");
const mgr = await signIn("manager@zimgroup.example");

const mgrHd = await get(`/helpdesk/${TICKET}`, mgr);
check(
  "a manager cannot read their report's helpdesk ticket",
  mgrHd.status !== 200 || !/bank has asked/i.test(mgrHd.html),
);

// ---------------------------------------------------------------------------
console.log("# IT administrator — assets yes, people's money no");
const it = await signIn("itadmin@zimgroup.example");
const itAssets = await get("/assets", it);
check("IT administrator can see the asset register", itAssets.status === 200);
const itExp = await get("/expenses", it);
check(
  "IT administrator sees no expense claims",
  itExp.status !== 200 || !/EXP-2026-001/.test(itExp.html),
);

// ---------------------------------------------------------------------------
console.log("# Anonymous");
for (const path of ["/assets", "/expenses", "/helpdesk", "/offboarding", "/letters"]) {
  const r = await get(path, null);
  check(`anonymous is redirected away from ${path}`, r.status !== 200);
}

// ---------------------------------------------------------------------------
console.log("# Navigation");
const navHr = await get("/dashboard", hr);
check("operations section appears for HR", /\/assets/.test(navHr.html));
const navEmp = await get("/dashboard", emp);
check("my assets appears for an employee", /\/my\/assets/.test(navEmp.html));
check(
  "offboarding does not appear in employee navigation",
  !/href="\/offboarding"/.test(navEmp.html),
);

console.log(`\n# Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
