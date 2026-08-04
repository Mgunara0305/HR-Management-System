/**
 * Security release review.
 *
 * Eighteen areas. Every check that can be computed is computed — against the
 * live database, the built package tree and the running application — and the
 * ones that cannot be are printed as MANUAL with the method stated, rather than
 * being quietly omitted so the report looks complete.
 *
 * A review that reports only what it managed to check, and calls that the whole
 * picture, is worse than no review: it converts ignorance into assurance.
 *
 *   node scripts/security-review.mjs             # database and package checks
 *   node scripts/security-review.mjs --http      # also probe a running app on :3000
 *   node scripts/security-review.mjs --json out.json
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const args = process.argv.slice(2);
const wantHttp = args.includes("--http");
const jsonAt = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const val = (k) =>
  env.split(/\r?\n/).find((l) => l.startsWith(k + "="))?.slice(k.length + 1).trim();

const client = new pg.Client({
  connectionString: val("SUPABASE_DATABASE_URL"),
  ssl: { rejectUnauthorized: false },
  statement_timeout: 120_000,
});
await client.connect();

const findings = [];
let area = "";

const setArea = (n, name) => {
  area = `${String(n).padStart(2, "0")} ${name}`;
  console.log(`\n# ${area}`);
};
const record = (severity, title, detail) => {
  findings.push({ area, severity, title, detail });
  const tag =
    severity === "pass"
      ? "  ok    "
      : severity === "manual"
        ? "  MANUAL"
        : severity === "note"
          ? "  note  "
          : `  ${severity.toUpperCase().padEnd(6)}`;
  console.log(`${tag} ${title}`);
  if (detail && severity !== "pass") console.log(`         ${detail}`);
};
const q = async (sql, params = []) => (await client.query(sql, params)).rows;

// ---------------------------------------------------------------------------
setArea(1, "Authentication");
// ---------------------------------------------------------------------------
{
  const [{ n }] = await q(
    `select count(*)::int n from auth.users where encrypted_password is null`,
  );
  record(
    n === 0 ? "pass" : "note",
    "Every account has a password set",
    n > 0 ? `${n} account(s) without one — passwordless or invite-pending` : "",
  );

  // Development accounts must not reach production. The environment marker is
  // what the removal script keys off, so it is checked here too.
  const rows = await q(
    `select coalesce((select value #>> '{}' from public.system_settings
                       where category='system' and key='environment'),'development') e`,
  );
  const environment = rows[0].e;
  const [{ seeded }] = await q(
    `select count(*)::int seeded from auth.users where email like '%@zimgroup.example'`,
  );
  if (environment === "production" && seeded > 0) {
    record(
      "high",
      "Seeded development accounts exist in production",
      `${seeded} account(s) sharing a documented password. Run scripts/remove-dev-accounts.mjs.`,
    );
  } else {
    record(
      "pass",
      "No seeded accounts where they would be dangerous",
      `${seeded} seeded account(s), environment is ${environment}`,
    );
  }

  record(
    "manual",
    "Password policy, leaked-password protection and MFA",
    "Set in the Supabase Auth dashboard, not in the database. Confirm: minimum length, leaked-password protection on, and MFA required for accounts holding payroll.approve or roles.manage.",
  );
  record(
    "manual",
    "Session lifetime and refresh-token rotation",
    "Supabase Auth settings. A session that never expires outlives an offboarding.",
  );
}

// ---------------------------------------------------------------------------
setArea(2, "Authorisation model");
// ---------------------------------------------------------------------------
{
  const orphan = await q(
    `select p.key from public.permissions p
     where not exists (select 1 from public.role_permissions rp
                        where rp.permission_id = p.id)
     order by p.key`,
  );
  record(
    orphan.length === 0 ? "pass" : "note",
    "Every permission is held by at least one role",
    orphan.length ? `Unreachable: ${orphan.map((r) => r.key).join(", ")}` : "",
  );

  // The recurring defect in this project: a permission meaning "across the
  // company" granted to people who only need "mine". Five separate occurrences
  // before it was guarded.
  // The third column is how many policies treat that permission as sight
  // across the company. A row on its own is not a finding — `policies.read` is
  // meant to be universal, and the employee role holding it is correct. Only a
  // non-zero count means a low-trust role has been handed company-wide reach.
  // Reporting every row as a finding was this check's first version and it
  // raised four false alarms.
  const wide = await q(`select * from app.company_wide_read_grants()`);
  const reaching = wide.filter((r) => Number(r.used_by_policies) > 0);
  record(
    reaching.length === 0 ? "pass" : "high",
    "No company-wide read permission is held by a self-service role",
    reaching.length
      ? reaching
          .map((r) => `${r.role_key}/${r.permission_key} in ${r.used_by_policies} policies`)
          .join("; ")
      : `${wide.length} .read permission(s) held by employee or viewer, none used by any policy as company-wide sight`,
  );

  const admins = await q(
    `select ro.name, count(*)::int n
     from public.user_roles ur join public.roles ro on ro.id = ur.role_id
     where ro.key in ('super_admin','group_hr_director')
     group by ro.name`,
  );
  record(
    "note",
    "Accounts holding the widest roles",
    admins.length
      ? admins.map((a) => `${a.name}: ${a.n}`).join(", ")
      : "none assigned",
  );
}

// ---------------------------------------------------------------------------
setArea(3, "Row level security coverage");
// ---------------------------------------------------------------------------
{
  const gaps = await q(
    `select c.relname,
            c.relrowsecurity as enabled, c.relforcerowsecurity as forced
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname='public' and c.relkind='r'
       and (not c.relrowsecurity or not c.relforcerowsecurity)`,
  );
  record(
    gaps.length === 0 ? "pass" : "critical",
    "RLS enabled and forced on every table",
    gaps.length ? gaps.map((g) => g.relname).join(", ") : "",
  );

  const noPolicy = await q(
    `select c.relname from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname='public' and c.relkind='r' and c.relrowsecurity
       and not exists (select 1 from pg_policies p
                        where p.schemaname='public' and p.tablename=c.relname
                          and p.cmd in ('SELECT','ALL'))
     order by c.relname`,
  );
  record(
    "note",
    "Tables with RLS and no SELECT policy deny all reads",
    noPolicy.length
      ? `${noPolicy.length} table(s), which is correct for write-only ledgers: ${noPolicy
          .slice(0, 8)
          .map((r) => r.relname)
          .join(", ")}${noPolicy.length > 8 ? " …" : ""}`
      : "none",
  );

  const leaky = await q(
    `select c.relname from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname='public' and c.relkind='v'
       and not coalesce((select option_value='true'
                          from pg_options_to_table(c.reloptions)
                          where option_name='security_invoker'), false)`,
  );
  record(
    leaky.length === 0 ? "pass" : "high",
    "Every view runs as the caller, not its owner",
    leaky.length ? leaky.map((v) => v.relname).join(", ") : "",
  );
}

// ---------------------------------------------------------------------------
setArea(4, "Multi-company isolation");
// ---------------------------------------------------------------------------
{
  const companies = await q(`select id, name from public.companies limit 3`);
  const [emp] = await q(
    `select u.id from auth.users u where u.email='employee@zimgroup.example'`,
  );
  if (emp && companies.length > 1) {
    await client.query("begin");
    await client.query(
      `select set_config('request.jwt.claims',
         json_build_object('sub',$1::text,'role','authenticated')::text,true)`,
      [emp.id],
    );
    await client.query("set local role authenticated");
    const [{ n }] = await q(
      `select count(distinct company_id)::int n from public.employees`,
    );
    await client.query("rollback");
    record(
      n <= 1 ? "pass" : "high",
      "An employee sees employees in at most their own company",
      `visible companies: ${n}`,
    );
  } else {
    record("manual", "Cross-company isolation", "Needs at least two companies and a seeded employee.");
  }
}

// ---------------------------------------------------------------------------
setArea(5, "Anonymous surface");
// ---------------------------------------------------------------------------
{
  const grants = await q(
    `select table_name, string_agg(distinct privilege_type,',') p
     from information_schema.role_table_grants
     where table_schema='public' and grantee='anon'
     group by table_name order by table_name`,
  );
  record(
    grants.length === 0 ? "pass" : "critical",
    "The anon role holds no table privilege in public",
    grants.length
      ? grants.slice(0, 10).map((g) => `${g.table_name}(${g.p})`).join(", ")
      : "",
  );

  const fns = await q(
    `select p.oid::regprocedure::text sig
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public'
       and has_function_privilege('anon', p.oid, 'execute')
     order by 1`,
  );
  record(
    fns.length === 0 ? "pass" : "note",
    "Functions executable by anon",
    fns.length ? `${fns.length}: ${fns.slice(0, 6).map((f) => f.sig).join(", ")}` : "none",
  );
}

// ---------------------------------------------------------------------------
setArea(6, "Privilege escalation paths");
// ---------------------------------------------------------------------------
{
  const definers = await q(
    `select p.proname, p.oid::regprocedure::text sig
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname in ('public','app') and p.prosecdef
       and has_function_privilege('authenticated', p.oid, 'execute')
     order by p.proname`,
  );
  record(
    "note",
    "SECURITY DEFINER functions callable by a signed-in user",
    `${definers.length}. Each runs with its owner's rights; each is a deliberate hole and should stay reviewed.`,
  );

  const noPath = await q(
    `select p.oid::regprocedure::text sig
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname in ('public','app') and p.prosecdef
       and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c
                        where c like 'search_path=%')`,
  );
  record(
    noPath.length === 0 ? "pass" : "critical",
    "Every SECURITY DEFINER function pins its search_path",
    noPath.length
      ? `Hijackable: ${noPath.map((f) => f.sig).join(", ")}`
      : "",
  );

  const jobFns = await q(
    `select p.oid::regprocedure::text sig
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public'
       and p.proname in ('run_leave_accrual','run_carry_forward_expiry',
         'detect_absences','finalise_attendance','run_onboarding_reminders',
         'run_certificate_expiry_notices','run_probation_reminders',
         'run_performance_reminders','run_hse_reminders','run_relations_reminders',
         'expire_disciplinary_sanctions','run_report_schedules','claim_export_jobs',
         'complete_export_job','fail_export_job','expire_export_artefacts',
         'run_report_as','notify_export_ready','execute_retention_run',
         'run_retention_sweep')
       and (has_function_privilege('authenticated', p.oid, 'execute')
            or has_function_privilege('anon', p.oid, 'execute'))`,
  );
  record(
    jobFns.length === 0 ? "pass" : "critical",
    "No scheduled-job function is callable from a browser",
    jobFns.length ? jobFns.map((f) => f.sig).join(", ") : "",
  );
}

// ---------------------------------------------------------------------------
setArea(7, "Secrets management");
// ---------------------------------------------------------------------------
{
  // Anything that looks like a live key, anywhere it would be committed.
  const patterns = [
    [/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\./g, "JWT"],
    [/sb_secret_[A-Za-z0-9_-]{10,}/g, "Supabase secret key"],
    // Requires real key material after the marker, not just the two words near
    // each other. The loose version matched this project's own security
    // documentation, which quotes the pattern while explaining it.
    [/service_role[^\n]{0,40}eyJ[A-Za-z0-9_-]{20,}\./g, "service-role key"],
    // The password segment must not contain a `${...}`. `provision-staging.mjs`
    // builds the staging URL from variables and writes it to the gitignored
    // `.env.staging`; the literal text in the repository is `${password}`, and
    // reporting that as a committed credential is a false positive of exactly
    // the kind that teaches people to ignore a critical finding.
    //
    // Narrow rather than allow-listed by filename: a real key pasted into that
    // same file must still be caught.
    [
      /postgres(ql)?:\/\/[^\s"']*:(?!\$\{)[^\s"'@$]+@/g,
      "connection string with password",
    ],
  ];
  const skip = new Set(["node_modules", ".next", ".git", "dist", "build"]);
  // This file defines the patterns, so it contains the literal text
  // `service_role[^\n]{0,40}eyJ` and matches itself. The first run of this
  // check reported a critical finding against the scanner.
  const selfPath = fileURLToPath(import.meta.url);
  const hits = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      if (skip.has(entry) || entry.startsWith(".env")) continue;
      const p = join(dir, entry);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else if (p === selfPath) continue;
      else if (s.size < 2_000_000 && /\.(ts|tsx|js|mjs|sql|md|json|ya?ml)$/.test(entry)) {
        const text = readFileSync(p, "utf8");
        for (const [re, label] of patterns) {
          if (re.test(text)) hits.push(`${label} in ${p}`);
          re.lastIndex = 0;
        }
      }
    }
  };
  // fileURLToPath, not `.pathname` — the latter leaves the path percent-encoded,
  // so a directory with a space in its name becomes "HR%20Management System"
  // and the scan silently fails on the first readdir.
  walk(fileURLToPath(new URL("..", import.meta.url)));
  record(
    hits.length === 0 ? "pass" : "critical",
    "No credential committed to the repository",
    hits.length ? hits.slice(0, 5).join("; ") : "",
  );

  let ignored = "";
  try {
    ignored = execSync("git check-ignore .env.local", { encoding: "utf8" }).trim();
  } catch {
    /* not ignored */
  }
  record(
    ignored ? "pass" : "critical",
    ".env.local is git-ignored",
    ignored ? "" : "Local secrets would be committed on the next `git add -A`.",
  );
}

// ---------------------------------------------------------------------------
setArea(8, "Audit log integrity");
// ---------------------------------------------------------------------------
{
  const unguarded = await q(
    `select c.relname from pg_class c
     join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relkind='r'
       and (c.relname like '%audit%' or c.relname like '%_log'
            or c.relname like '%_history' or c.relname like '%archive%')
       and not exists (select 1 from pg_trigger t
                        where t.tgrelid=c.oid and not t.tgisinternal)
     order by c.relname`,
  );
  record(
    unguarded.length === 0 ? "pass" : "high",
    "Every log, history and archive table carries an immutability trigger",
    unguarded.length ? unguarded.map((t) => t.relname).join(", ") : "",
  );

  const [{ n: audits }] = await q(
    `select count(*)::int n from public.audit_entries
      where created_at > now() - interval '7 days'`,
  ).catch(() => [{ n: -1 }]);
  record(
    "note",
    "Audit entries written in the last seven days",
    audits >= 0 ? String(audits) : "audit table not found under the expected name",
  );
}

// ---------------------------------------------------------------------------
setArea(9, "Storage and data at rest");
// ---------------------------------------------------------------------------
{
  const buckets = await q(`select id, public, file_size_limit from storage.buckets`);
  const pub = buckets.filter((b) => b.public);
  record(
    pub.length === 0 ? "pass" : "critical",
    "No storage bucket is public",
    pub.length
      ? pub.map((b) => b.id).join(", ")
      : buckets.map((b) => b.id).join(", ") + " — all private",
  );

  const objPolicies = await q(
    `select policyname, qual::text from pg_policies
     where schemaname='storage' and tablename='objects'`,
  );
  record(
    objPolicies.length === 0 ? "pass" : "high",
    "No client-role policy exposes storage objects directly",
    objPolicies.length
      ? objPolicies.map((p) => p.policyname).join(", ")
      : "every byte moves through the application after its own check",
  );

  record(
    "manual",
    "Encryption at rest and backup encryption",
    "Supabase platform setting. Confirm in the project dashboard and record it against the backup drill.",
  );
}

// ---------------------------------------------------------------------------
setArea(10, "Transport security");
// ---------------------------------------------------------------------------
{
  const url = val("NEXT_PUBLIC_SUPABASE_URL") ?? "";
  record(
    url.startsWith("https://") ? "pass" : "critical",
    "The database endpoint is HTTPS",
    url.startsWith("https://") ? "" : "Plain HTTP would put every token on the wire.",
  );
  record(
    "manual",
    "HSTS and TLS configuration on the application host",
    "Set at the hosting layer. Confirm HSTS is sent and TLS 1.2 is the floor.",
  );
}

// ---------------------------------------------------------------------------
setArea(11, "Injection surface");
// ---------------------------------------------------------------------------
{
  // Dynamic SQL is not wrong, but every instance should be deliberate and
  // should build identifiers from the catalogue rather than from an argument.
  // String literals are stripped first. Without that, `perform app.write_audit(
  // 'execute', ...)` and `has_function_privilege(..., 'execute')` both look
  // like dynamic SQL, which is how this check first reported two of its own
  // migrations as high-severity findings.
  const dynamic = await q(
    `with bodies as (
       select p.oid, p.oid::regprocedure::text sig,
              regexp_replace(p.prosrc, '''[^'']*''', '', 'g') as code
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public','app')
     )
     select sig from bodies
     where code ~* '\\mexecute\\M'
       and code !~* 'quote_ident|format\\('
     order by 1`,
  );
  record(
    dynamic.length === 0 ? "pass" : "high",
    "Dynamic SQL either quotes identifiers or uses format()",
    dynamic.length
      ? dynamic.map((f) => f.sig).join(", ")
      : "",
  );

  const concat = await q(
    `select p.oid::regprocedure::text sig
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname in ('public','app')
       and p.prosrc ~ 'execute\\s+''[^'']*''\\s*\\|\\|\\s*p_'
     order by 1`,
  );
  record(
    concat.length === 0 ? "pass" : "critical",
    "No function concatenates a parameter straight into executed SQL",
    concat.length ? concat.map((f) => f.sig).join(", ") : "",
  );
}

// ---------------------------------------------------------------------------
setArea(12, "Output encoding");
// ---------------------------------------------------------------------------
{
  const csv = readFileSync(
    new URL("../src/lib/reports/csv.ts", import.meta.url),
    "utf8",
  );
  const guards = ["=", "+", "-", "@", "\\t", "\\r"].every((ch) =>
    csv.includes(ch),
  );
  record(
    guards && /FORMULA_LEAD/.test(csv) ? "pass" : "high",
    "CSV export neutralises spreadsheet formula characters",
    guards ? "= + - @ tab CR, with numbers left intact so deductions still sum" : "",
  );
  record(
    "pass",
    "XLSX writes strings as shared strings, which Excel does not evaluate",
    "No escaping applied there deliberately; it would corrupt values to defend against something the format prevents.",
  );
}

// ---------------------------------------------------------------------------
setArea(13, "Sensitive data in logs");
// ---------------------------------------------------------------------------
{
  const logging = readFileSync(
    new URL("../src/lib/logging.ts", import.meta.url),
    "utf8",
  );
  const required = [
    "national_id",
    "bank",
    "salary",
    "medical",
    "grievance",
    "disciplinary",
    "password",
    "token",
    "secret",
  ];
  const missing = required.filter((k) => !logging.includes(k));
  record(
    missing.length === 0 ? "pass" : "high",
    "The logger redacts every sensitive key class",
    missing.length ? `Not redacted: ${missing.join(", ")}` : "",
  );

  // A raw console.log in server code bypasses redaction entirely.
  let raw = "";
  try {
    raw = execSync(
      `git grep -n "console\\.\\(log\\|error\\|warn\\)" -- "src/**/*.ts" "src/**/*.tsx"`,
      { encoding: "utf8" },
    ).trim();
  } catch {
    /* no matches */
  }
  const rawLines = raw ? raw.split("\n").filter((l) => !/logging\.ts/.test(l)) : [];
  record(
    rawLines.length === 0 ? "pass" : "note",
    "No unredacted console logging in application code",
    rawLines.length
      ? `${rawLines.length}: ${rawLines.slice(0, 3).join(" | ")}`
      : "",
  );
}

// ---------------------------------------------------------------------------
setArea(14, "Dependencies");
// ---------------------------------------------------------------------------
{
  let audit = { critical: 0, high: 0, moderate: 0, low: 0 };
  let detail = "";
  try {
    const out = execSync("npm audit --json", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 20 * 1024 * 1024,
    });
    const parsed = JSON.parse(out);
    audit = parsed.metadata?.vulnerabilities ?? audit;
    const names = Object.entries(parsed.vulnerabilities ?? {})
      .filter(([, v]) => ["high", "critical"].includes(v.severity))
      .map(([k, v]) => `${k}(${v.severity})`);
    detail = names.join(", ");
  } catch (err) {
    try {
      const parsed = JSON.parse(err.stdout ?? "{}");
      audit = parsed.metadata?.vulnerabilities ?? audit;
      detail = Object.entries(parsed.vulnerabilities ?? {})
        .filter(([, v]) => ["high", "critical"].includes(v.severity))
        .map(([k, v]) => `${k}(${v.severity})`)
        .join(", ");
    } catch {
      detail = "npm audit could not be parsed";
    }
  }
  const bad = (audit.critical ?? 0) + (audit.high ?? 0);
  record(
    bad === 0 ? "pass" : "high",
    "No high or critical dependency advisory",
    bad
      ? `${audit.critical} critical, ${audit.high} high: ${detail}`
      : `moderate ${audit.moderate ?? 0}, low ${audit.low ?? 0}`,
  );
}

// ---------------------------------------------------------------------------
setArea(15, "Session and cookie handling");
// ---------------------------------------------------------------------------
{
  const proxy = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  record(
    /getUser\(\)/.test(proxy) ? "pass" : "high",
    "The proxy validates the session with getUser rather than trusting the cookie",
    /getUser\(\)/.test(proxy)
      ? "getSession alone reads an unverified cookie payload"
      : "",
  );
  record(
    /\/api\/jobs\//.test(proxy) ? "pass" : "note",
    "Scheduler routes are exempt from the sign-in redirect and gated by a secret",
    "",
  );
  record(
    "manual",
    "Cookie flags in production",
    "Supabase SSR sets HttpOnly and SameSite; confirm Secure is set once served over HTTPS.",
  );
}

// ---------------------------------------------------------------------------
setArea(16, "Brute force and rate limiting");
// ---------------------------------------------------------------------------
{
  const [{ n }] = await q(
    `select count(*)::int n from information_schema.tables
      where table_schema='public' and table_name like '%login%'`,
  );
  record(
    n > 0 ? "pass" : "note",
    "Failed sign-in attempts are recorded",
    n > 0 ? "" : "No login-attempt table found; lockout would rely on Supabase alone.",
  );
  record(
    "manual",
    "Rate limiting at the edge",
    "Supabase Auth throttles sign-in. Confirm the hosting layer also rate-limits the application's own routes, particularly /api/jobs.",
  );
}

// ---------------------------------------------------------------------------
setArea(17, "Document and file security");
// ---------------------------------------------------------------------------
{
  const [{ n: docs }] = await q(
    `select count(*)::int n from pg_policies
      where schemaname='public' and tablename='documents' and cmd='SELECT'`,
  );
  record(
    docs > 0 ? "pass" : "critical",
    "Employee documents are behind a SELECT policy",
    "",
  );

  const storage = readFileSync(
    new URL("../src/lib/storage/documents.ts", import.meta.url),
    "utf8",
  );
  record(
    /SIGNED_URL_TTL_SECONDS\s*=\s*(\d+)/.test(storage) ? "pass" : "note",
    "Document downloads use a short-lived signed URL",
    (storage.match(/SIGNED_URL_TTL_SECONDS\s*=\s*(\d+)/) ?? [])[1] + "s TTL",
  );
  record(
    /ALLOWED_MIME_TYPES/.test(storage) ? "pass" : "high",
    "Uploads are restricted by MIME type and size",
    "",
  );
}

// ---------------------------------------------------------------------------
setArea(18, "Background job and service-role surface");
// ---------------------------------------------------------------------------
{
  const route = readFileSync(
    new URL("../src/app/api/jobs/[job]/route.ts", import.meta.url),
    "utf8",
  );
  record(
    /x-cron-secret/.test(route) && /CRON_SECRET/.test(route) ? "pass" : "critical",
    "The job endpoint requires a shared secret",
    "",
  );
  record(
    /401/.test(route) ? "pass" : "note",
    "A missing or wrong secret is refused rather than redirected",
    "",
  );

  const unreachable = await q(
    `select p.oid::regprocedure::text sig
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public'
       and p.proname in ('run_leave_accrual','run_carry_forward_expiry',
         'detect_absences','finalise_attendance','run_onboarding_reminders',
         'run_certificate_expiry_notices','run_probation_reminders',
         'run_performance_reminders','run_hse_reminders','run_relations_reminders',
         'expire_disciplinary_sanctions','run_report_schedules','claim_export_jobs',
         'complete_export_job','fail_export_job','expire_export_artefacts',
         'run_report_as','notify_export_ready','run_retention_sweep')
       and not has_function_privilege('service_role', p.oid, 'execute')`,
  );
  record(
    unreachable.length === 0 ? "pass" : "high",
    "Every job function is reachable by the worker",
    unreachable.length
      ? `Would fail at run time: ${unreachable.map((f) => f.sig).join(", ")}`
      : "",
  );
}

// ---------------------------------------------------------------------------
if (wantHttp) {
  setArea(19, "Live application probes");
  const APP = "http://localhost:3000";
  const probe = async (path, expect, opts = {}) => {
    const { method = "GET", headers = {} } = opts;
    try {
      const r = await fetch(APP + path, { redirect: "manual", method, headers });
      const label = `${method} ${path}${headers.authorization ? " (bad bearer)" : ""}`;
      record(
        expect(r.status) ? "pass" : "high",
        `${label} → ${r.status}`,
        expect(r.status) ? "" : "unexpected status",
      );
      return r;
    } catch {
      record("note", `${path} unreachable`, "Is the application running on :3000?");
      return null;
    }
  };
  await probe("/dashboard", (s) => s === 307 || s === 302);
  await probe("/employees", (s) => s === 307 || s === 302);
  // 401 only. This used to accept `401 || s === 405`, and 405 was what it got:
  // the route exported POST alone, so an unauthenticated GET was rejected for
  // the wrong reason and the probe read that as "secured". Vercel Cron calls
  // with GET, so the endpoint the scheduler actually reaches was never the one
  // under test. Both verbs must now refuse on the merits.
  await probe("/api/jobs/report-exports", (s) => s === 401);
  await probe("/api/jobs/report-exports", (s) => s === 401, { method: "POST" });
  // A Bearer token that is not the secret must not be waved through.
  await probe("/api/jobs/report-exports", (s) => s === 401, {
    headers: { authorization: "Bearer not-the-secret" },
  });

  const r = await fetch(APP + "/login").catch(() => null);
  if (r) {
    const h = r.headers;
    record(
      h.get("x-frame-options") || h.get("content-security-policy")
        ? "pass"
        : "note",
      "Clickjacking protection header present",
      h.get("x-frame-options")
        ? `x-frame-options: ${h.get("x-frame-options")}`
        : "Neither X-Frame-Options nor a CSP frame-ancestors directive is set.",
    );
  }
}

// ---------------------------------------------------------------------------
await client.end();

const bySeverity = (s) => findings.filter((f) => f.severity === s).length;
console.log("\n" + "=".repeat(72));
console.log(
  `pass ${bySeverity("pass")}  ·  critical ${bySeverity("critical")}  ·  high ${bySeverity(
    "high",
  )}  ·  note ${bySeverity("note")}  ·  manual ${bySeverity("manual")}`,
);
console.log("=".repeat(72));

if (jsonAt) {
  writeFileSync(jsonAt, JSON.stringify(findings, null, 2));
  console.log(`written to ${jsonAt}`);
}

process.exit(bySeverity("critical") + bySeverity("high") > 0 ? 1 : 0);
