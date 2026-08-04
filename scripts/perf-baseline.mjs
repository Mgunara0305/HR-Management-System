/**
 * Route performance baseline.
 *
 * Measures the routes named in the UI refresh brief against a **local
 * production build**, signed in as a real user. Localhost removes the network,
 * so what is left is application time: server rendering, data fetching and the
 * bytes sent. The staging round trip was 209–244ms in the load tests and would
 * otherwise swamp every figure here.
 *
 *   npm run build && npx next start -p 3100
 *   node scripts/perf-baseline.mjs --label before
 *   node scripts/perf-baseline.mjs --label after --compare before
 *
 * Writes docs/perf/<label>.json. `--compare` prints a before/after table.
 *
 * TTFB is the number that matters for the complaint in the brief — "slow when
 * moving from one module to another" is time spent on the server before
 * anything can be painted. Total-vs-TTFB separates that from transfer size.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const APP = process.env.PERF_APP ?? "http://localhost:3100";
const args = process.argv.slice(2);
const arg = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : null;
};
const label = arg("label") ?? "run";
const compare = arg("compare");
const SAMPLES = Number(arg("samples") ?? 7);

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/);
const val = (k) => {
  const l = env.find((x) => x.startsWith(k + "="));
  return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};
const SUPABASE_URL = val("NEXT_PUBLIC_SUPABASE_URL");
const ANON = val("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const REF = SUPABASE_URL.replace(/https?:\/\//, "").replace(/\.supabase\.co.*/, "");

// The routes the brief names, plus the shell-heavy ones that show layout cost.
const ROUTES = [
  ["Dashboard", "/dashboard"],
  ["Employee directory", "/employees"],
  ["Employee profile", null],           // resolved from the directory below
  ["Leave", "/leave"],
  ["Leave calendar", "/leave/calendar"],
  ["Attendance", "/attendance"],
  ["Approvals", "/approvals"],
  ["Payroll", "/payroll"],
  ["Performance", "/performance"],
  ["Recruitment", "/recruitment"],
  ["Reports", "/reports"],
  ["AI assistant", "/assistant"],
  ["Notifications", "/notifications"],
  ["Settings", "/settings"],
  ["Users and access", "/admin/users"],
  ["Org chart", "/employees/org-chart"],
];

async function signIn(email, password = "Password!2345") {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!r.ok) throw new Error(`sign-in failed: ${r.status}`);
  return r.json();
}

function cookieHeader(session) {
  const raw = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  const name = `sb-${REF}-auth-token`;
  const MAX = 3180;
  if (raw.length <= MAX) return `${name}=${raw}`;
  const parts = [];
  for (let i = 0; i * MAX < raw.length; i++) {
    parts.push(`${name}.${i}=${raw.slice(i * MAX, (i + 1) * MAX)}`);
  }
  return parts.join("; ");
}

/** TTFB measured by reading the first chunk, not by waiting for the body. */
async function timed(path, cookie) {
  const started = performance.now();
  const res = await fetch(APP + path, { headers: { cookie }, redirect: "manual" });
  let ttfb = performance.now() - started;
  let bytes = 0;
  if (res.body) {
    const reader = res.body.getReader();
    let first = true;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (first) {
        ttfb = performance.now() - started;
        first = false;
      }
      bytes += value.byteLength;
    }
  }
  return { status: res.status, ttfb, total: performance.now() - started, bytes };
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const session = await signIn("admin@zimgroup.example");
const cookie = cookieHeader(session);

// Resolve a real employee id so the profile route is measured on real data.
const emp = await fetch(
  `${SUPABASE_URL}/rest/v1/employees?select=id&limit=1`,
  { headers: { apikey: ANON, Authorization: `Bearer ${session.access_token}` } },
).then((r) => (r.ok ? r.json() : []));
const employeeId = emp?.[0]?.id;

console.log(`# ${label} — ${APP}, ${SAMPLES} samples after 1 warm-up\n`);
console.log(
  "route".padEnd(22) + "status".padEnd(8) + "TTFB p50".padStart(10) +
  "total p50".padStart(11) + "KB".padStart(9),
);
console.log("-".repeat(60));

const results = {};
for (const [name, staticPath] of ROUTES) {
  const path = staticPath ?? (employeeId ? `/employees/${employeeId}` : null);
  if (!path) continue;

  await timed(path, cookie);                       // warm-up, discarded
  const runs = [];
  for (let i = 0; i < SAMPLES; i++) runs.push(await timed(path, cookie));

  const ok = runs[0].status;
  const ttfb = median(runs.map((r) => r.ttfb));
  const total = median(runs.map((r) => r.total));
  const kb = runs[0].bytes / 1024;
  results[name] = { path, status: ok, ttfb, total, kb };

  console.log(
    name.padEnd(22) + String(ok).padEnd(8) +
    `${ttfb.toFixed(0)}ms`.padStart(10) +
    `${total.toFixed(0)}ms`.padStart(11) +
    kb.toFixed(0).padStart(9),
  );
}

const dir = new URL("../docs/perf/", import.meta.url);
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
writeFileSync(new URL(`${label}.json`, dir), JSON.stringify(results, null, 2));
console.log(`\nwritten to docs/perf/${label}.json`);

if (compare) {
  const prev = JSON.parse(readFileSync(new URL(`${compare}.json`, dir), "utf8"));
  console.log(`\n# ${compare} → ${label} (TTFB p50)\n`);
  console.log("route".padEnd(22) + compare.padStart(10) + label.padStart(10) + "change".padStart(12));
  console.log("-".repeat(54));
  for (const [name, now] of Object.entries(results)) {
    const was = prev[name];
    if (!was) continue;
    const delta = ((now.ttfb - was.ttfb) / was.ttfb) * 100;
    console.log(
      name.padEnd(22) +
      `${was.ttfb.toFixed(0)}ms`.padStart(10) +
      `${now.ttfb.toFixed(0)}ms`.padStart(10) +
      `${delta > 0 ? "+" : ""}${delta.toFixed(0)}%`.padStart(12),
    );
  }
}
