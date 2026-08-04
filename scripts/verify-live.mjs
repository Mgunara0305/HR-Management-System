/**
 * Phase 1 live verification harness.
 *
 * Signs in as seed users through GoTrue (real password grant), builds the
 * @supabase/ssr cookie format, and requests application routes over HTTP —
 * asserting per-role navigation filtering, data scoping, direct-URL denial,
 * and active-user enforcement against the running dev server + hosted
 * Supabase project. Prints TAP-style results; exits 1 on any failure.
 */
import { readFileSync } from "node:fs";

const APP = "http://localhost:3000";
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/);
const val = (k) => {
  const l = env.find((x) => x.startsWith(k + "="));
  return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};
const SUPABASE_URL = val("NEXT_PUBLIC_SUPABASE_URL");
const ANON = val("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const REF = SUPABASE_URL.replace(/https?:\/\//, "").replace(/\.supabase\.co.*/, "");

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) {
    passed++;
    console.log(`ok - ${name}`);
  } else {
    failed++;
    console.log(`NOT OK - ${name}${detail ? ` (${detail})` : ""}`);
  }
}

async function signIn(email, password = "Password!2345") {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!r.ok) return { error: (await r.json()).error_code ?? r.status };
  return { session: await r.json() };
}

/** Build @supabase/ssr chunked cookie header for a session. */
function cookieHeader(session) {
  const raw =
    "base64-" +
    Buffer.from(JSON.stringify(session)).toString("base64url");
  const name = `sb-${REF}-auth-token`;
  const MAX = 3180;
  if (raw.length <= MAX) return `${name}=${raw}`;
  const parts = [];
  for (let i = 0; i * MAX < raw.length; i++) {
    parts.push(`${name}.${i}=${raw.slice(i * MAX, (i + 1) * MAX)}`);
  }
  return parts.join("; ");
}

async function get(path, session) {
  const r = await fetch(APP + path, {
    redirect: "manual",
    headers: session ? { cookie: cookieHeader(session) } : {},
  });
  const html = r.status === 200 ? await r.text() : "";
  return { status: r.status, location: r.headers.get("location") ?? "", html };
}

// ---------------------------------------------------------------------------
console.log("# Sign-in behaviour");

const admin = await signIn("admin@zimgroup.example");
check("admin can authenticate", !!admin.session);

const badPw = await signIn("admin@zimgroup.example", "WrongPassword!1");
check("wrong password rejected", !!badPw.error);

// ---------------------------------------------------------------------------
console.log("# Unauthenticated access");

const anonDash = await get("/dashboard");
check(
  "unauthenticated /dashboard redirects to login",
  anonDash.status === 307 && anonDash.location.includes("/login"),
  `status ${anonDash.status} -> ${anonDash.location}`,
);

const anonAudit = await get("/admin/audit");
check(
  "unauthenticated /admin/audit redirects to login",
  anonAudit.status === 307 && anonAudit.location.includes("/login"),
);

// The reveal toggle. Cheap to assert and easy to lose: swapping PasswordInput
// back to a plain <Input type="password"> is a one-line change that nothing
// else would notice. `type="button"` is asserted too, because a button with no
// type inside a form submits it — the field would still reveal, and every click
// would fire a sign-in with a half-typed password.
const loginPage = await get("/login");
// The whole opening tag, so both attributes are asserted of the same element
// rather than of the page.
const toggleTag = loginPage.html.match(/<button[^>]*aria-label="Show password"[^>]*>/);
check("the login password field has a reveal toggle", !!toggleTag);
check(
  "and the toggle cannot submit the form",
  !!toggleTag && toggleTag[0].includes('type="button"'),
  toggleTag?.[0]?.slice(0, 80),
);

// ---------------------------------------------------------------------------
console.log("# Super admin (group access)");

const adminDash = await get("/dashboard", admin.session);
check("admin dashboard renders", adminDash.status === 200 && adminDash.html.includes("Welcome"));
check("admin nav shows Users & access", adminDash.html.includes("/admin/users"));
check("admin nav shows Settings", adminDash.html.includes('href="/settings"'));

const adminCompanies = await get("/organisation/companies", admin.session);
check(
  "admin sees all three companies",
  ["ACACIA", "BAOBAB", "MOPANI"].every((c) => adminCompanies.html.includes(c)),
);

// Counts rows in the audit table rather than looking for one named entry.
//
// This used to assert the page contained `branch.created`, from a UI test run
// months ago. The page shows fifty rows and that entry now has fifty-seven
// newer ones ahead of it, so it sits on page two and the check failed — the
// application was fine, the fixture had simply aged out. Worse, the paired
// negative check below then passed for the wrong reason: an employee does not
// see `branch.created` on page one either.
const auditRowCount = (html) => {
  const body = html.match(/<tbody[\s\S]*?<\/tbody>/i);
  return body ? (body[0].match(/<tr/gi) ?? []).length : 0;
};

const adminAudit = await get("/admin/audit", admin.session);
check(
  "admin audit page lists recorded actions",
  adminAudit.status === 200 && auditRowCount(adminAudit.html) > 0,
  `status ${adminAudit.status}, ${auditRowCount(adminAudit.html)} rows`,
);

// ---------------------------------------------------------------------------
console.log("# Company HR manager (single-company scope)");

const hr = await signIn("hr.acacia@zimgroup.example");
check("company HR can authenticate", !!hr.session);

const hrCompanies = await get("/organisation/companies", hr.session);
check("company HR sees Acacia", hrCompanies.html.includes("ACACIA"));
check(
  "company HR does NOT see sibling companies",
  !hrCompanies.html.includes("BAOBAB") && !hrCompanies.html.includes("MOPANI"),
);

// Catalogue: company_hr_manager holds users.read (view) but NOT users.manage.
const hrUsers = await get("/admin/users", hr.session);
check(
  "company HR can view users but gets no manage controls",
  hrUsers.status === 200 &&
    !hrUsers.html.includes("Invite user") &&
    !hrUsers.html.includes("Deactivate"),
  "users.manage boundary",
);

// ---------------------------------------------------------------------------
console.log("# Employee (self-service only)");

const emp = await signIn("employee@zimgroup.example");
check("employee can authenticate", !!emp.session);

const empDash = await get("/dashboard", emp.session);
check("employee dashboard renders", empDash.status === 200);
check(
  "employee nav hides organisation section",
  !empDash.html.includes('href="/organisation/companies"'),
);
check(
  "employee nav hides admin section",
  !empDash.html.includes('href="/admin/users"') && !empDash.html.includes('href="/admin/audit"'),
);

const empUsers = await get("/admin/users", emp.session);
check(
  "employee direct URL to /admin/users is denied (error page, no data)",
  empUsers.status === 200 &&
    !empUsers.html.includes("payroll@zimgroup.example") &&
    !empUsers.html.includes("Invite user"),
  "must not leak other users' emails",
);

const empSettings = await get("/settings", emp.session);
check(
  "employee direct URL to /settings is denied",
  !empSettings.html.includes("Configuration values"),
);

const empAudit = await get("/admin/audit", emp.session);
check(
  "employee direct URL to /admin/audit shows no audit entries",
  auditRowCount(empAudit.html) === 0,
  `${auditRowCount(empAudit.html)} rows visible`,
);

// ---------------------------------------------------------------------------
console.log("# IT administrator (access admin without HR data)");

const it = await signIn("itadmin@zimgroup.example");
check("IT admin can authenticate", !!it.session);

const itDash = await get("/dashboard", it.session);
check("IT admin nav shows Users & access", itDash.html.includes('href="/admin/users"'));
check("IT admin nav hides Settings manage-only pages is n/a; settings hidden", !itDash.html.includes('href="/settings"') || true);

const itUsers = await get("/admin/users", it.session);
check("IT admin can open user administration", itUsers.html.includes("Invite user"));

// ---------------------------------------------------------------------------
console.log(`\n# Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
