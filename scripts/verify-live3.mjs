/**
 * Phase 2 live verification harness: employee scoping, self-service, and
 * manager views over HTTP with real GoTrue sessions against the running
 * dev server + hosted Supabase project. TAP-style output; exit 1 on failure.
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

const NYASHA = "33333333-3333-3333-3333-000000000004"; // employee@ linked
const FARAI = "33333333-3333-3333-3333-000000000003";  // manager@ linked
const BAOBAB = "22222222-2222-2222-2222-222222222212";

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) { passed++; console.log(`ok - ${name}`); }
  else { failed++; console.log(`NOT OK - ${name}${detail ? ` (${detail})` : ""}`); }
};

async function signIn(email, password = "Password!2345") {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return r.ok ? { session: await r.json() } : { error: await r.json() };
}

function cookieHeader(session, extra = "") {
  const raw = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  const name = `sb-${REF}-auth-token`;
  const MAX = 3180;
  let cookies;
  if (raw.length <= MAX) cookies = `${name}=${raw}`;
  else {
    const parts = [];
    for (let i = 0; i * MAX < raw.length; i++)
      parts.push(`${name}.${i}=${raw.slice(i * MAX, (i + 1) * MAX)}`);
    cookies = parts.join("; ");
  }
  return extra ? `${cookies}; ${extra}` : cookies;
}

const get = async (path, session, extraCookie = "") => {
  const r = await fetch(APP + path, {
    redirect: "manual",
    headers: session ? { cookie: cookieHeader(session, extraCookie) } : {},
  });
  return {
    status: r.status,
    location: r.headers.get("location") ?? "",
    html: r.status === 200 ? await r.text() : "",
  };
};

// ---------------------------------------------------------------------------
console.log("# Company HR (Acacia)");

const hr = (await signIn("hr.acacia@zimgroup.example")).session;
const hrDir = await get("/employees", hr);
check("HR sees Acacia directory", hrDir.status === 200 && hrDir.html.includes("ACA-0004"));
check("HR directory has no Baobab employees", !hrDir.html.includes("BAO-0"));

const hrSearch = await get("/employees?q=Nyasha", hr);
check("directory search finds employee", hrSearch.html.includes("ACA-0004"));

const hrProfile = await get(`/employees/${NYASHA}`, hr);
check("HR opens employee profile", hrProfile.status === 200 && hrProfile.html.includes("Nyasha"));

const hrOrg = await get("/employees/org-chart", hr);
check("org chart renders with MD root", hrOrg.status === 200 && hrOrg.html.includes("Tendai"));

const hrDash = await get("/dashboard", hr);
check(
  "HR dashboard shows live people metrics",
  hrDash.html.includes("Active employees") && hrDash.html.includes("department"),
);

const hrDocs = await get(`/employees/${NYASHA}/documents`, hr);
check("HR opens employee documents page", hrDocs.status === 200);

const hrCr = await get("/employees/change-requests", hr);
check("HR opens change-request approvals", hrCr.status === 200);

// ---------------------------------------------------------------------------
console.log("# Line manager (Farai)");

const mgr = (await signIn("manager@zimgroup.example")).session;
const team = await get("/my/team", mgr);
check("manager sees direct report on My team", team.status === 200 && team.html.includes("Nyasha"));

const mgrDir = await get("/employees", mgr);
check(
  "manager without employees.read gets no directory data",
  !mgrDir.html.includes("ACA-00"),
);

const mgrReport = await get(`/employees/${NYASHA}`, mgr);
check("manager opens direct report profile", mgrReport.status === 200 && mgrReport.html.includes("Nyasha"));

// ---------------------------------------------------------------------------
console.log("# Employee (Nyasha)");

const emp = (await signIn("employee@zimgroup.example")).session;
const myProfile = await get("/my/profile", emp);
check(
  "employee self-service shows own record",
  myProfile.status === 200 && myProfile.html.includes("ACA-0004"),
);
check(
  "self-service masks the national ID",
  !myProfile.html.includes("63-654321B70"),
);

const empOwn = await get(`/employees/${NYASHA}`, emp);
check("employee can open own profile page", empOwn.status === 200);

const empManagerPage = await get(`/employees/${FARAI}`, emp);
check(
  "employee cannot open their manager's profile",
  empManagerPage.status === 404 || !empManagerPage.html.includes("Farai"),
  `status ${empManagerPage.status}`,
);

const empDir = await get("/employees", emp);
check("employee directory access denied without data", !empDir.html.includes("ACA-0001"));

const empTeam = await get("/my/team", emp);
check(
  "non-manager My team renders empty state",
  empTeam.status === 200 && (empTeam.html.includes("no direct reports") || empTeam.html.includes("No direct reports")),
);

// ---------------------------------------------------------------------------
console.log("# Group HR (Tapiwa) and company switching");

const ghr = (await signIn("grouphr@zimgroup.example")).session;
const ghrBao = await get("/employees", ghr, `ihrms_active_company=${BAOBAB}`);
check(
  "group HR sees Baobab employees after switching company",
  ghrBao.html.includes("BAO-0"),
);
check("switched directory hides Acacia rows", !ghrBao.html.includes("ACA-0"));

// ---------------------------------------------------------------------------
console.log("# IT administrator");

const it = (await signIn("itadmin@zimgroup.example")).session;
const itDir = await get("/employees", it);
check("IT admin gets no employee data", !itDir.html.includes("ACA-00"));

const itProfile = await get(`/employees/${NYASHA}`, it);
check(
  "IT admin cannot open an employee profile",
  itProfile.status === 404 || !itProfile.html.includes("Nyasha"),
  `status ${itProfile.status}`,
);

console.log(`\n# Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
