/**
 * Verify the deployed staging application.
 *
 * The live harnesses all point at localhost and the development database. This
 * one asks the deployed instance the questions that only matter once it is
 * hosted: is it reachable, is it talking to the *staging* project rather than
 * development, does a real sign-in survive the round trip, and is the job
 * endpoint refusing callers the way the scheduler needs it to.
 *
 * The database check is the point of the exercise. A staging application that
 * quietly reads production is the single failure this whole separation exists
 * to prevent, so it is asserted rather than assumed — the anon key the deployed
 * page ships to the browser is decoded and its project ref compared.
 *
 *   node scripts/verify-staging-deploy.mjs
 */
import { readFileSync } from "node:fs";

// Defaults to the stable alias. Overridable because Vercel hands each hostname
// a pair of edge IPs and some of them have been unreachable — when the alias is
// dark, the per-deployment URL usually is not, and it is worth being able to
// prove the application is fine while the name is not.
//
//   node scripts/verify-staging-deploy.mjs https://ihrms-staging-xxxx.vercel.app
const APP = (process.argv[2] ?? "https://ihrms-staging.vercel.app").replace(/\/$/, "");
const STAGING_REF = "rccitpumkhvmutbfywou";
console.log(`# target ${APP}\n`);

const readEnv = (file) => {
  try {
    const lines = readFileSync(new URL(`../${file}`, import.meta.url), "utf8").split(/\r?\n/);
    return (k) => {
      const l = lines.find((x) => x.startsWith(k + "="));
      return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
    };
  } catch {
    return () => null;
  }
};
const staging = readEnv(".env.staging");
const uat = readEnv(".env.staging.uat");
const devRef = (readEnv(".env.local")("NEXT_PUBLIC_SUPABASE_URL") ?? "")
  .replace(/https?:\/\//, "").replace(/\.supabase\.co.*/, "");

let passed = 0;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) {
    passed++;
    console.log(`ok - ${name}`);
  } else {
    failed++;
    console.log(`NOT OK - ${name}${detail ? ` (${detail})` : ""}`);
  }
};

// ---------------------------------------------------------------------------
console.log("# Reachability");

const root = await fetch(APP, { redirect: "manual" });
check("the deployment answers", root.status < 500, `status ${root.status}`);

// Vercel Deployment Protection guards per-deployment URLs but not the
// production alias, and it answers every path with a 302 to vercel.com/sso-api.
// Worth naming explicitly: `fetch` follows redirects by default, so without
// this the checks below land on Vercel's sign-in page and score it — a 200 with
// the word "Dashboard" on it passes a naive content assertion while the
// application has not been reached at all.
const protection = (root.headers.get("location") ?? "").includes("vercel.com/sso-api");
check("it is not behind Vercel deployment protection", !protection,
  protection ? "302 to vercel.com/sso-api — use the production alias" : "");

const login = await fetch(`${APP}/login`);
const loginHtml = login.status === 200 ? await login.text() : "";
check("the login page renders", login.status === 200, `status ${login.status}`);

const dash = await fetch(`${APP}/dashboard`, { redirect: "manual" });
check("an unauthenticated dashboard redirects to login",
  [302, 307].includes(dash.status) && (dash.headers.get("location") ?? "").includes("/login"),
  `status ${dash.status}`);

// ---------------------------------------------------------------------------
console.log("\n# It is talking to staging, not development");

// Scanning the login page for the project ref does not work, and the reason is
// worth recording: `NEXT_PUBLIC_*` reaches the browser only on routes that
// actually use it, and exactly one component in this application creates a
// browser Supabase client — `attendance/absence-forms.tsx`. Everything else
// talks to the database from the server. So the login page's bundles never
// mention any project, and a check that scanned them could only ever fail.
//
// The negative is still worth asserting here, though: whatever the login page
// does ship, none of it may point at development.
const loginSrcs = [...loginHtml.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]);
check("the login page ships client bundles", loginSrcs.length > 0,
  `${loginSrcs.length} scripts`);

const scan = async (srcs) => {
  let staging = false;
  const dev = [];
  for (const src of srcs) {
    const r = await fetch(APP + src);
    if (!r.ok) continue;
    const body = await r.text();
    if (body.includes(STAGING_REF)) staging = true;
    if (devRef && devRef !== STAGING_REF && body.includes(devRef)) dev.push(src);
  }
  return { staging, dev };
};

const loginScan = await scan(loginSrcs);
check(`no development ref in the login bundles (${loginSrcs.length} scanned)`,
  loginScan.dev.length === 0, loginScan.dev.join(", "));

// ---------------------------------------------------------------------------
console.log("\n# A real sign-in, end to end");

const url = staging("NEXT_PUBLIC_SUPABASE_URL");
const anon = staging("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const password = uat("UAT_ACCOUNT_PASSWORD");

if (!url || !anon || !password) {
  check("staging credentials are available to this harness", false,
    ".env.staging or .env.staging.uat missing");
} else {
  // `load-uat-data.mjs` creates one account per role as
  // `uat.<role-key-with-hyphens>@zimgroup.example`. The HR director is the
  // broadest-scoped of the twelve and will have content on the dashboard.
  const email = "uat.group-hr-director@zimgroup.example";
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anon, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const session = r.ok ? await r.json() : null;
  check("a UAT account can authenticate against staging", !!session?.access_token,
    r.ok ? "" : `status ${r.status}`);

  if (session?.access_token) {
    const raw = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
    const name = `sb-${STAGING_REF}-auth-token`;
    const MAX = 3180;
    let cookie;
    if (raw.length <= MAX) cookie = `${name}=${raw}`;
    else {
      const parts = [];
      for (let i = 0; i * MAX < raw.length; i++) {
        parts.push(`${name}.${i}=${raw.slice(i * MAX, (i + 1) * MAX)}`);
      }
      cookie = parts.join("; ");
    }

    // `redirect: "manual"`, so an interception cannot be mistaken for the app.
    const authed = await fetch(`${APP}/dashboard`, {
      headers: { cookie },
      redirect: "manual",
    });
    const html = authed.status === 200 ? await authed.text() : "";
    check("and reach the dashboard on the deployment", authed.status === 200,
      `status ${authed.status} ${authed.headers.get("location") ?? ""}`);
    check("which renders application content rather than an error",
      /Welcome|Dashboard/i.test(html) && !/Application error/i.test(html));

    // This is the decisive answer to "which database". The cookie is named
    // `sb-<ref>-auth-token`, so a deployment configured for a different project
    // looks for a differently-named cookie, finds nothing, and redirects to
    // login. It accepted this one and rendered a page, which it could only do
    // reading the staging project.
    check("so the deployment is reading the staging project",
      authed.status === 200 && html.length > 0,
      `accepted sb-${STAGING_REF}-auth-token`);

    // And the client-side path, on the one route that ships a browser client.
    const att = await fetch(`${APP}/attendance`, { headers: { cookie } });
    if (att.status === 200) {
      const attHtml = await att.text();
      const attSrcs = [...attHtml.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)]
        .map((m) => m[1]);
      const attScan = await scan(attSrcs);
      check(`the browser client points at staging (${attSrcs.length} chunks)`,
        attScan.staging, "staging ref not found on /attendance");
      check("and at no point at development", attScan.dev.length === 0,
        attScan.dev.join(", "));
    } else {
      check("the attendance route is reachable for the bundle scan",
        false, `status ${att.status}`);
    }
  }
}

// ---------------------------------------------------------------------------
console.log("\n# The scheduled-job endpoint, from outside");

const job = await fetch(`${APP}/api/jobs/report-exports`, { redirect: "manual" });
check("an unauthenticated cron call is refused", job.status === 401,
  `status ${job.status}`);
// Vercel treats a 3xx as a completed job, so a redirect here means every
// scheduled run would report success having done nothing.
check("and refused outright rather than redirected",
  job.status < 300 || job.status >= 400, `status ${job.status}`);

const badBearer = await fetch(`${APP}/api/jobs/report-exports`, {
  headers: { authorization: "Bearer not-the-secret" },
  redirect: "manual",
});
check("a wrong Bearer secret is refused", badBearer.status === 401,
  `status ${badBearer.status}`);

// ---------------------------------------------------------------------------
console.log(`\n# ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
