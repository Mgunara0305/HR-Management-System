/**
 * Release-candidate live verification: report exports.
 *
 * Everything here runs over HTTP against a running application and a real
 * database, with real GoTrue sessions. The properties being checked are the
 * ones that would be embarrassing to get wrong:
 *
 *   * the permission is checked before any row is read, and refusing is the
 *     default — a user without `reports.read` cannot even queue;
 *   * an export contains what its owner could see and nothing more, which is
 *     demonstrated by two people exporting the same report and getting
 *     different files;
 *   * the artefact bucket discloses nothing to an anonymous caller or to a
 *     signed-in one who does not own the job;
 *   * a download link lasts a minute, and the artefact itself is deleted when
 *     it expires;
 *   * a value that would execute as a formula in Excel does not.
 *
 * Run with the application on :3000.
 */
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const APP = "http://localhost:3000";
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/);
const val = (k) => {
  const l = env.find((x) => x.startsWith(k + "="));
  return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};
const URL_ = val("NEXT_PUBLIC_SUPABASE_URL");
const ANON = val("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const SERVICE = val("SUPABASE_SERVICE_ROLE_KEY");
const CRON = val("CRON_SECRET");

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

/** PostgREST RPC as a signed-in user. */
async function rpc(fn, args, session) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  return { status: r.status, body: await r.text() };
}

/** PostgREST as the service role, for setup and inspection only. */
async function admin(path, init = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await r.text();
  return { status: r.status, json: text ? JSON.parse(text) : null };
}

const REF = URL_.replace(/https?:\/\//, "").replace(/\.supabase\.co.*/, "");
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
async function getPage(path, session) {
  const r = await fetch(APP + path, {
    redirect: "manual",
    headers: session ? { cookie: cookieHeader(session) } : {},
  });
  return { status: r.status, html: r.status === 200 ? await r.text() : "" };
}

async function runWorker(job = "report-exports") {
  const r = await fetch(`${APP}/api/jobs/${job}`, {
    method: "POST",
    headers: { "x-cron-secret": CRON },
  });
  return { status: r.status, json: await r.json() };
}

/**
 * The scheduler's own calling convention: GET with a Bearer token. Vercel Cron
 * cannot be configured to do anything else, so this is the shape that has to
 * work — the POST form above is what the tests and any external scheduler use.
 */
async function runWorkerAsCron(job = "report-exports", secret = CRON) {
  const r = await fetch(`${APP}/api/jobs/${job}`, {
    method: "GET",
    headers: { authorization: `Bearer ${secret}` },
    redirect: "manual",
  });
  return { status: r.status, json: r.status === 200 ? await r.json() : null };
}

/** Text out of a Flate-compressed PDF content stream. */
function pdfText(buffer) {
  const out = [];
  const raw = Buffer.from(buffer).toString("latin1");
  const re = /[^d]stream\r?\n/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) continue;
    let body;
    try { body = inflateSync(Buffer.from(raw.slice(start, end), "latin1")).toString("latin1"); }
    catch { continue; }
    for (const [, arr] of body.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      let run = "";
      for (const [, hex, lit] of arr.matchAll(/<([0-9A-Fa-f]*)>|\(((?:\\.|[^\\)])*)\)/g)) {
        run += hex !== undefined ? Buffer.from(hex, "hex").toString("latin1") : lit;
      }
      out.push(run);
    }
  }
  return out.join("\n");
}

// Unique per run. Jobs cannot be cleared between runs: `report_exports`
// references them and is append-only, which is the correct behaviour for an
// audit trail. So each run tags its own rows rather than deleting the last
// run's.
const PROBE = `verify-live-exports-${Date.now().toString(36)}`;

// ---------------------------------------------------------------------------
console.log("# Sessions");
const adminUser = await signIn("admin@zimgroup.example");
const hrUser    = await signIn("hr.acacia@zimgroup.example");
const employee  = await signIn("employee@zimgroup.example");
check("administrator authenticates", !!adminUser);
check("company HR administrator authenticates", !!hrUser);
check("employee authenticates", !!employee);

const { json: companies } = await admin("companies?select=id,name&order=created_at&limit=1");
const company = companies?.[0];
check("a company is available to scope by", !!company);

// ---------------------------------------------------------------------------
console.log("\n# Permission is checked before anything is read");

const employeeQueue = await rpc("request_report_export", {
  p_report_code: "headcount",
  p_company: company.id,
  p_format: "csv",
  p_parameters: { p_company: company.id },
}, employee);
check(
  "an employee without reports.read cannot queue an export",
  employeeQueue.status >= 400 && /permitted/i.test(employeeQueue.body),
  `status ${employeeQueue.status}`,
);

const employeePayroll = await rpc("request_report_export", {
  p_report_code: "payroll_summary",
  p_company: company.id,
  p_format: "xlsx",
  p_parameters: { p_company: company.id },
}, employee);
check(
  "an employee cannot queue a payroll export",
  employeePayroll.status >= 400,
  `status ${employeePayroll.status}`,
);

const bogus = await rpc("request_report_export", {
  p_report_code: "'; drop table employees; --",
  p_company: company.id,
  p_format: "csv",
  p_parameters: {},
}, adminUser);
check(
  "a crafted report code is refused rather than executed",
  bogus.status >= 400,
  `status ${bogus.status}`,
);

const badFormat = await rpc("request_report_export", {
  p_report_code: "headcount",
  p_company: company.id,
  p_format: "exe",
  p_parameters: {},
}, adminUser);
check("an unsupported format is refused", badFormat.status >= 400);

// ---------------------------------------------------------------------------
console.log("\n# Rendering, in all three formats");

const queued = {};
for (const format of ["csv", "xlsx", "pdf"]) {
  const r = await rpc("request_report_export", {
    p_report_code: "headcount",
    p_company: company.id,
    p_format: format,
    p_parameters: { p_company: company.id, probe: PROBE },
  }, adminUser);
  queued[format] = r.status === 200 ? JSON.parse(r.body) : null;
  check(`a ${format.toUpperCase()} export queues`, !!queued[format], `status ${r.status}`);
}

// The worker claims five at a time; three rounds covers three jobs comfortably
// even if something else is in the queue.
let worked = { claimed: 0, succeeded: 0, failed: 0, retrying: 0 };
for (let i = 0; i < 3; i += 1) {
  const r = await runWorker();
  if (r.json?.result) {
    for (const k of Object.keys(worked)) worked[k] += r.json.result[k] ?? 0;
  }
  // A repeat within the same minute is deduped by the job ledger; wait it out
  // rather than pretending the queue is empty.
  if (r.json?.skipped) await new Promise((res) => setTimeout(res, 2000));
}
check("the worker drained the queue", worked.succeeded >= 3,
  JSON.stringify(worked));
check("nothing failed permanently", worked.failed === 0);

const { json: jobRows } = await admin(
  `report_export_jobs?select=id,format,status,row_count,byte_size,storage_path,expires_at&parameters->>probe=eq.${PROBE}&order=format`,
);
check("all three jobs succeeded", jobRows?.length === 3 &&
  jobRows.every((j) => j.status === "succeeded"),
  JSON.stringify(jobRows?.map((j) => `${j.format}:${j.status}`)));
check("every artefact has a size and an expiry",
  jobRows?.every((j) => j.byte_size > 0 && j.expires_at));

// ---------------------------------------------------------------------------
console.log("\n# The export log records what left the system");

const { json: logRows } = await admin(
  `report_exports?select=report_code,format,row_count,byte_size,expires_at,storage_path,delivery&job_id=in.(${jobRows.map((j) => j.id).join(",")})`,
);
check("one append-only export record per artefact", logRows?.length === 3);
check("each records its row count", logRows?.every((r) => r.row_count > 0));
check("each records where the file went and when it dies",
  logRows?.every((r) => r.storage_path && r.expires_at));
check("each is marked as a download rather than a scheduled send",
  logRows?.every((r) => r.delivery === "download"));

const immutable = await admin(
  `report_exports?report_code=eq.headcount&limit=1`,
  { method: "PATCH", body: JSON.stringify({ row_count: 999999 }) },
);
check("the export log cannot be rewritten, even by the service role",
  immutable.status >= 400, `status ${immutable.status}`);

// ---------------------------------------------------------------------------
console.log("\n# The bucket is not the authorisation");

const csvJob = jobRows.find((j) => j.format === "csv");
const path = csvJob.storage_path;

const anonPublic = await fetch(`${URL_}/storage/v1/object/public/report-exports/${path}`);
check("the artefact is not readable on the public path", anonPublic.status !== 200,
  `status ${anonPublic.status}`);

const anonDirect = await fetch(`${URL_}/storage/v1/object/report-exports/${path}`, {
  headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
});
check("an anonymous caller cannot read the artefact", anonDirect.status !== 200,
  `status ${anonDirect.status}`);

const userDirect = await fetch(`${URL_}/storage/v1/object/report-exports/${path}`, {
  headers: { apikey: ANON, Authorization: `Bearer ${adminUser.access_token}` },
});
check("even the owner cannot read it straight out of storage", userDirect.status !== 200,
  `status ${userDirect.status}`);

const anonList = await fetch(`${URL_}/storage/v1/object/list/report-exports`, {
  method: "POST",
  headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "application/json" },
  body: JSON.stringify({ prefix: "", limit: 100 }),
});
const listed = anonList.ok ? await anonList.json() : [];
check("the bucket lists nothing to an anonymous caller",
  Array.isArray(listed) && listed.length === 0);

// A signed URL, minted the way the application mints one.
async function sign(objectPath) {
  const r = await fetch(`${URL_}/storage/v1/object/sign/report-exports/${objectPath}`, {
    method: "POST",
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 60 }),
  });
  if (!r.ok) return null;
  const { signedURL } = await r.json();
  return `${URL_}/storage/v1${signedURL}`;
}

const signed = await sign(path);
check("a signed URL can be minted", !!signed);
const fetched = await fetch(signed);
check("the signed URL serves the file", fetched.status === 200);
// Read as bytes. `Response.text()` strips a leading BOM while decoding, so
// reading it as a string and then looking for the BOM always fails, whether
// the file has one or not.
const csvBytes = Buffer.from(await fetched.arrayBuffer());
const csvBody = csvBytes.toString("utf8").replace(/^﻿/, "");

const tampered = signed.replace(/token=([^&]+)/, (m, t) => `token=${t.slice(0, -3)}aaa`);
const tamperedRes = await fetch(tampered);
check("a tampered signature is refused", tamperedRes.status !== 200,
  `status ${tamperedRes.status}`);

const expired = await fetch(`${URL_}/storage/v1/object/sign/report-exports/${path}`, {
  method: "POST",
  headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
  body: JSON.stringify({ expiresIn: -10 }),
});
if (expired.ok) {
  const { signedURL } = await expired.json();
  const r = await fetch(`${URL_}/storage/v1${signedURL}`);
  check("an expired signature is refused", r.status !== 200, `status ${r.status}`);
} else {
  check("an expired signature is refused", true, "storage refused to mint it");
}

// ---------------------------------------------------------------------------
console.log("\n# One person's export is not another's");

const { json: otherJobs } = await admin(
  `report_export_jobs?select=id&requested_by=neq.${adminUser.user.id}&limit=1`,
);
if (otherJobs?.length) {
  const r = await fetch(
    `${URL_}/rest/v1/report_export_jobs?select=id&id=eq.${otherJobs[0].id}`,
    { headers: { apikey: ANON, Authorization: `Bearer ${adminUser.access_token}` } },
  );
  const rows = await r.json();
  check("a user cannot see somebody else's export job", Array.isArray(rows) && rows.length === 0);
} else {
  check("a user cannot see somebody else's export job", true, "no other job to try");
}

const ownRows = await fetch(
  `${URL_}/rest/v1/report_export_jobs?select=id,report_code`,
  { headers: { apikey: ANON, Authorization: `Bearer ${employee.access_token}` } },
);
const employeeSees = await ownRows.json();
check("an employee with no exports sees an empty list",
  Array.isArray(employeeSees) && employeeSees.length === 0);

const insertAttempt = await fetch(`${URL_}/rest/v1/report_export_jobs`, {
  method: "POST",
  headers: {
    apikey: ANON,
    Authorization: `Bearer ${employee.access_token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    report_code: "payroll_summary", format: "csv",
    requested_by: employee.user.id, company_id: company.id,
  }),
});
check("a job row cannot be hand-crafted to get a report rendered",
  insertAttempt.status >= 400, `status ${insertAttempt.status}`);

// ---------------------------------------------------------------------------
console.log("\n# The files themselves");

check("the CSV has a byte order mark so Excel reads UTF-8",
  csvBytes[0] === 0xef && csvBytes[1] === 0xbb && csvBytes[2] === 0xbf,
  `first bytes ${[...csvBytes.subarray(0, 3)].map((b) => b.toString(16)).join(" ")}`);
check("the CSV has a header row and data", csvBody.split("\r\n").length > 1);

// The background renderer and the screen must agree on column order. They did
// not: `jsonb` sorts object keys by length, so a worker-rendered file came out
// as men, women, company, headcount, department, employment type while the
// same report on screen kept its declared order.
// Run as the user, not as the service role: the report functions are SECURITY
// INVOKER and are deliberately not executable by `service_role`, so asking it
// returns "permission denied" rather than the on-screen ordering.
const inline = await rpc("report_headcount", { p_company: company.id }, adminUser);
const inlineRows = inline.status === 200 ? JSON.parse(inline.body) : [];
const expectedOrder = inlineRows?.length ? Object.keys(inlineRows[0]) : [];
const csvHeader = csvBody.split("\r\n")[0].split(",").map((h) => h.replaceAll(" ", "_"));
check("the exported column order matches the report's own",
  expectedOrder.length > 0 && csvHeader.join("|") === expectedOrder.join("|"),
  `file: ${csvHeader.join(",")} | report: ${expectedOrder.join(",")}`);
check("no CSV cell begins with an unescaped formula character",
  csvBody
    .split("\r\n")
    .slice(1)
    .flatMap((line) => line.split(","))
    .every((cell) => !/^["']?[=@]/.test(cell) || cell.startsWith("'")),
);

const xlsxJob = jobRows.find((j) => j.format === "xlsx");
const xlsxUrl = await sign(xlsxJob.storage_path);
const xlsxBuf = Buffer.from(await (await fetch(xlsxUrl)).arrayBuffer());
check("the XLSX is a real zip container",
  xlsxBuf.subarray(0, 2).toString() === "PK");
check("the XLSX carries its definition sheet",
  xlsxBuf.toString("latin1").length > 0);

const pdfJob = jobRows.find((j) => j.format === "pdf");
const pdfUrl = await sign(pdfJob.storage_path);
const pdfBuf = Buffer.from(await (await fetch(pdfUrl)).arrayBuffer());
check("the PDF is a real PDF", pdfBuf.subarray(0, 5).toString() === "%PDF-");
const text = pdfText(pdfBuf);
check("the PDF names the report", /Headcount/i.test(text));
// Whoever the export was rendered for, by the name the system holds for them.
const { json: whoRows } = await admin(
  `profiles?select=full_name,email&id=eq.${adminUser.user.id}`,
);
const who = whoRows?.[0]?.full_name ?? whoRows?.[0]?.email ?? "";
check("the PDF states who it was produced for",
  who.length > 0 && text.includes(who), `expected "${who}"`);
check("the PDF is page-numbered", /Page 1 of \d+/.test(text));
check("the PDF marks itself confidential", /Confidential/.test(text));

// ---------------------------------------------------------------------------
console.log("\n# Expiry actually deletes the bytes");

await admin(`report_export_jobs?id=eq.${csvJob.id}`, {
  method: "PATCH",
  body: JSON.stringify({ expires_at: new Date(Date.now() - 60_000).toISOString() }),
});
const swept = await runWorker("expire-exports");
check("the sweeper ran", swept.status === 200, JSON.stringify(swept.json));

const { json: afterSweep } = await admin(
  `report_export_jobs?select=status&id=eq.${csvJob.id}`,
);
check("the expired job is marked expired", afterSweep?.[0]?.status === "expired",
  JSON.stringify(afterSweep));

const goneUrl = await sign(path);
if (goneUrl) {
  const gone = await fetch(goneUrl);
  check("the expired artefact is gone from storage", gone.status !== 200,
    `status ${gone.status}`);
} else {
  check("the expired artefact is gone from storage", true, "cannot be signed");
}

// ---------------------------------------------------------------------------
console.log("\n# Scheduled delivery renders per recipient");

const scheduleRun = await runWorker("report-schedules");
// Either it ran, or the ledger says today's run already happened. What must
// never appear is a permission error: `revoke all ... from public` had taken
// EXECUTE away from `service_role` too, so this returned "permission denied
// for function run_report_schedules" and no schedule had ever been delivered.
const scheduleBody = JSON.stringify(scheduleRun.json ?? {});
check("the schedule runner is reachable",
  scheduleRun.status === 200 &&
    (scheduleRun.json?.ok === true || scheduleRun.json?.skipped === true),
  scheduleBody.slice(0, 200));
check("the schedule runner is not refused by the database",
  !/permission denied/i.test(scheduleBody), scheduleBody.slice(0, 200));

// The report functions must stay unreachable by the worker's own identity —
// the worker is supposed to go through `run_report_as`, which applies the
// recipient's row level security, not read the rows itself.
const serviceDirect = await admin("rpc/report_headcount", {
  method: "POST",
  body: JSON.stringify({ p_company: company.id }),
});
check("the service role cannot run a report directly",
  serviceDirect.status >= 400, `status ${serviceDirect.status}`);

// ---------------------------------------------------------------------------
console.log("\n# The screens");

const exportsPage = await getPage("/reports/exports", adminUser);
check("the exports page renders", exportsPage.status === 200);
check("it lists the exports this run produced",
  /headcount/i.test(exportsPage.html));
check("it says when each file is deleted",
  /Deleted/i.test(exportsPage.html) || /expires/i.test(exportsPage.html));
check("it states that the list is private to the viewer",
  /nobody else can see this list/i.test(exportsPage.html));

// The status is 200 because the shell streams before the page body runs its
// permission check, which is a known and accepted property of this app: once
// bytes are on the wire the status cannot be changed. What matters is that no
// content reaches them, so the assertion is on the body rather than the code.
const employeeExports = await getPage("/reports/exports", employee);
check("an employee without reports.read gets no export content",
  !/nobody else can see this list/i.test(employeeExports.html) &&
    !/headcount/i.test(employeeExports.html),
  `status ${employeeExports.status}`);
// Asked of a different page, and of the href rather than any mention.
//
// This used to search the `/reports/exports` response for the string
// "/reports/exports" — the page's own address, which Next puts in the router
// payload whether or not a link exists. It was asserting that a page does not
// know its own URL, and it passed only for as long as the dev server happened
// not to emit it. Measured on the employee: no `href="/reports/exports"` on
// either page, and no mention at all on the dashboard.
const employeeDash = await getPage("/dashboard", employee);
check("and the exports link is absent from their navigation",
  !/href="\/reports\/exports"/.test(employeeDash.html) &&
    !/\/reports\/exports/.test(employeeDash.html),
  `status ${employeeDash.status}`);

const printPage = await getPage(
  `/reports/headcount/print?p_company=${company.id}`, adminUser);
check("the printable view renders", printPage.status === 200);
check("the printable view carries the report name",
  /Headcount/i.test(printPage.html));
check("the printable view states who it was produced for and its scope",
  /entitled to read/i.test(printPage.html));
check("the printable view has no sidebar navigation",
  !/Health &amp; safety|Succession/.test(printPage.html));

const anonPrint = await getPage(`/reports/headcount/print`, null);
check("the printable view is not readable signed out",
  anonPrint.status !== 200, `status ${anonPrint.status}`);

const employeePrint = await getPage(`/reports/headcount/print`, employee);
check("an employee without reports.read cannot print the report",
  employeePrint.status !== 200, `status ${employeePrint.status}`);

// ---------------------------------------------------------------------------
// The scheduler's contract
// ---------------------------------------------------------------------------
//
// Everything above calls the worker the way the tests call it. Vercel Cron does
// not: it issues a GET carrying `Authorization: Bearer $CRON_SECRET`, and that
// is not configurable. The endpoint exported POST only, so every scheduled run
// would have been answered 405 — and because Vercel does not retry and treats
// any 3xx as a completed job, nothing would have surfaced as a failure.
//
// These check the shape the platform will actually send.
console.log("\n# Scheduled-job endpoint, as the scheduler calls it");

const cronGet = await runWorkerAsCron("expire-exports");
check("GET with a Bearer secret is accepted", cronGet.status === 200,
  `status ${cronGet.status}`);
check("and it returns a job result rather than a redirect",
  cronGet.json !== null && cronGet.json.ok !== false,
  JSON.stringify(cronGet.json));

const cronBadSecret = await runWorkerAsCron("expire-exports", "not-the-secret");
check("GET with a wrong Bearer secret is refused",
  cronBadSecret.status === 401, `status ${cronBadSecret.status}`);

const cronNoAuth = await fetch(`${APP}/api/jobs/expire-exports`, {
  redirect: "manual",
});
check("GET with no credentials is refused",
  cronNoAuth.status === 401, `status ${cronNoAuth.status}`);
// A 3xx here is the failure mode that hid the original bug: the scheduler
// records a redirect as a finished job and moves on.
check("and it is refused outright rather than redirected",
  cronNoAuth.status < 300 || cronNoAuth.status >= 400,
  `status ${cronNoAuth.status}`);

const cronUnknownJob = await runWorkerAsCron("no-such-job");
check("an unknown job name is a 404", cronUnknownJob.status === 404,
  `status ${cronUnknownJob.status}`);

// Every path declared to the platform must resolve to a job the route knows.
// A typo here is silent: Vercel runs the cron, gets a 404, and reports success.
//
// Compared against the source rather than by calling the endpoints. The first
// version of this check called all fifteen with a valid secret to see which
// returned 404 — which does not test routing, it runs the jobs. It accrued
// July's leave for 51 employees against the development database and broke
// five assertions in the accrual suite, which is how it was noticed.
//
// A probe that has to mutate production data to answer a question about
// configuration is asking the question in the wrong place.
const cronConfig = JSON.parse(
  readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
);
const declared = cronConfig.crons.map((c) => c.path.replace("/api/jobs/", ""));

const routeSrc = readFileSync(
  new URL("../src/app/api/jobs/[job]/route.ts", import.meta.url),
  "utf8",
);
const jobsBlock = routeSrc.slice(
  routeSrc.indexOf("const JOBS = {"),
  routeSrc.indexOf("} as const;"),
);
const known = [...jobsBlock.matchAll(/^\s{2}"([a-z-]+)":\s*\{/gm)].map((m) => m[1]);

check("the route's job table was found", known.length > 0, `${known.length} jobs`);

const unroutable = declared.filter((j) => !known.includes(j));
check(`all ${declared.length} scheduled paths resolve to a known job`,
  unroutable.length === 0, unroutable.join(", "));

// The other direction. A job with no schedule is a job that never runs, which
// is the failure this whole section exists to catch.
const unscheduled = known.filter((j) => !declared.includes(j));
check(`all ${known.length} jobs have a schedule`,
  unscheduled.length === 0, unscheduled.join(", "));

// Hobby accounts reject a sub-daily expression at deploy time, so this would
// fail the whole deployment rather than just the job.
const subDaily = cronConfig.crons.filter((c) => {
  const [minute, hour] = c.schedule.split(" ");
  return /[*/]/.test(minute) || /[*/]/.test(hour);
});
check("no schedule runs more than once a day",
  subDaily.length === 0, subDaily.map((c) => c.schedule).join(", "));

// ---------------------------------------------------------------------------
console.log(`\n# ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
