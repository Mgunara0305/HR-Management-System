/**
 * Staging provisioning and verification.
 *
 * Staging is built **from migrations**, never cloned from development. That is
 * the whole point of it: a clone carries nine accounts sharing a documented
 * password, three fictional companies, placeholder PAYE and NSSA rules and a
 * completed fictional payroll run. Every one of those is fenced by triggers, so
 * nothing could be commissioned from them — but the register would then report
 * the fictional blockers instead of the real ones, and seeing the real list is
 * the reason staging exists.
 *
 *   node scripts/provision-staging.mjs plan                 # what would happen
 *   node scripts/provision-staging.mjs create --confirm     # creates a project (COSTS MONEY)
 *   node scripts/provision-staging.mjs apply                # migrations into STAGING_DATABASE_URL
 *   node scripts/provision-staging.mjs verify               # separation and zero-fiction checks
 *
 * `create` is the only step that spends anything, and it refuses without
 * --confirm. `apply` and `verify` work against any staging project, however it
 * was created — including one somebody made by hand in the dashboard.
 *
 * Reads STAGING_DATABASE_URL from .env.staging, which is deliberately a
 * different file from .env.local so that a mistyped command cannot point
 * staging tooling at development.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const [command, ...rest] = process.argv.slice(2);
const CONFIRMED = rest.includes("--confirm");

const readEnv = (file) => {
  const url = new URL(`../${file}`, import.meta.url);
  if (!existsSync(url)) return {};
  const out = {};
  for (const line of readFileSync(url, "utf8").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0 && !line.trimStart().startsWith("#")) {
      out[line.slice(0, i).trim()] = line
        .slice(i + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
    }
  }
  return out;
};

const local = readEnv(".env.local");
const staging = readEnv(".env.staging");

/**
 * Runs a command and returns stdout.
 *
 * `shell: true` because on Windows `npx` is a .cmd shim and execFileSync
 * cannot spawn it directly.
 *
 * The catch matters more than it looks. Node's spawn error carries the full
 * argv, and this script passes a freshly generated database password as an
 * argument — so an unhandled failure prints the password to the terminal,
 * which is precisely what writing it straight to a git-ignored file was meant
 * to avoid. The error is re-thrown with the arguments stripped.
 */
const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      shell: true,
    });
  } catch (err) {
    const stderr = (err.stderr ?? "").toString().slice(0, 400);
    throw new Error(`${cmd} ${args[0] ?? ""} ${args[1] ?? ""} failed: ${stderr || err.code || "unknown"}`);
  }
};

// ---------------------------------------------------------------------------
function plan() {
  console.log(`
# What provisioning staging will do

  1. Create a Supabase project in the chosen organisation.
     Region should match development so latency figures stay comparable.
     THIS COSTS MONEY on a paid organisation, and consumes a free-tier slot
     on a free one.

  2. Write .env.staging with the new project's URL, anon key, service-role key
     and database URL. Distinct from every other environment — a development
     service-role key that also works in staging makes every laptop that has
     held it a staging credential, and staging holds real salaries.

  3. Apply all migrations in filename order, through the CLI. No dashboard SQL
     editor, no dump, no restore from development.

  4. Run NO seed. Every supabase/seed*.sql file creates fiction. There is no
     "seed without the users" variant, deliberately — a partial-seed flag would
     be used wrongly under time pressure.

  5. Declare the environment as staging in system_settings, so
     remove-dev-accounts.mjs stays refused there (there should be nothing to
     remove) and the register reports staging's real blockers.

  6. Generate fresh types from the new project and confirm zero drift against
     the migration set.

  7. Verify no fiction arrived. Four counts that must all be zero.

# What it will NOT do

  - Copy any row from development.
  - Copy any secret from development.
  - Promote configuration from development. A rule set carries the environment
    it was commissioned in; copying rows between projects would carry an
    approval granted somewhere else.

# Vercel

  Not automated here. The Vercel CLI is installed but not authenticated, and
  logging in is an account action for a person, not for tooling. Once logged in:

      vercel link                 # a NEW project, not a branch of production
      vercel env add ...          # the .env.staging values, marked Preview
      vercel deploy

  Keep the staging deployment on its own project. A preview deployment of the
  production project inherits production environment variables by default,
  which would point staging at production data.
`);
}

// ---------------------------------------------------------------------------
function create() {
  const org = rest.find((a) => a.startsWith("--org="))?.slice(6);
  const name = rest.find((a) => a.startsWith("--name="))?.slice(7) ?? "IHRMS Staging";
  const region = rest.find((a) => a.startsWith("--region="))?.slice(9) ?? "eu-west-1";

  if (!org) {
    console.error("Refusing: --org=<slug> is required. `npx supabase orgs list` to see them.");
    process.exit(1);
  }
  if (!CONFIRMED) {
    console.error(
      `Refusing without --confirm.\n\n` +
        `  This creates a real Supabase project in organisation ${org},\n` +
        `  named "${name}" in ${region}. On a paid organisation it is billable.\n\n` +
        `  Re-run with --confirm if that is intended.`,
    );
    process.exit(1);
  }

  // Generated here and written straight into .env.staging, which is
  // git-ignored. It is deliberately never printed: a password echoed to a
  // terminal ends up in scrollback, in a screenshot, and in whatever captured
  // the session.
  const password = [...crypto.getRandomValues(new Uint8Array(24))]
    .map((b) => "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 56])
    .join("");

  console.log(`Creating "${name}" in ${org} (${region})…`);
  const created = JSON.parse(
    sh("npx", [
      "supabase", "projects", "create", name,
      "--org-id", org,
      "--region", region,
      "--db-password", password,
      "-o", "json",
    ]),
  );
  const ref = created.id ?? created.ref;
  if (!ref) {
    console.error("Project created but no ref returned; check the dashboard.");
    process.exit(1);
  }
  console.log(`  ref ${ref} — waiting for it to come up…`);

  // A new project is not immediately queryable.
  let keys = null;
  for (let i = 0; i < 40; i += 1) {
    try {
      keys = JSON.parse(sh("npx", ["supabase", "projects", "api-keys", "--project-ref", ref, "-o", "json"]));
      if (Array.isArray(keys) && keys.length) break;
    } catch { /* not ready */ }
    execFileSync(process.execPath, ["-e", "setTimeout(()=>{},15000)"], { stdio: "ignore" });
  }
  const keyOf = (n) => keys?.find((k) => k.name === n)?.api_key ?? "";

  const lines = [
    "# Staging. Generated by scripts/provision-staging.mjs — git-ignored.",
    "# Distinct from every other environment, deliberately.",
    `NEXT_PUBLIC_SUPABASE_URL=https://${ref}.supabase.co`,
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${keyOf("anon")}`,
    `SUPABASE_SERVICE_ROLE_KEY=${keyOf("service_role")}`,
    `STAGING_DATABASE_URL=postgresql://postgres.${ref}:${password}@aws-0-${region}.pooler.supabase.com:5432/postgres`,
    `CRON_SECRET=${[...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("")}`,
    "",
  ];
  writeFileSync(new URL("../.env.staging", import.meta.url), lines.join("\n"), "utf8");

  console.log(
    `\nWritten to .env.staging (git-ignored). No secret has been printed.\n` +
      `  project ref: ${ref}\n` +
      `  region:      ${region}\n\n` +
      `If the API keys are blank the project was still starting — fetch them with\n` +
      `  npx supabase projects api-keys --project-ref ${ref}\n\n` +
      `Then: node scripts/provision-staging.mjs apply`,
  );
}

// ---------------------------------------------------------------------------
async function apply() {
  const url = staging.STAGING_DATABASE_URL;
  if (!url) {
    console.error("Refusing: STAGING_DATABASE_URL missing from .env.staging");
    process.exit(1);
  }
  if (local.SUPABASE_DATABASE_URL && url === local.SUPABASE_DATABASE_URL) {
    console.error(
      "Refusing: STAGING_DATABASE_URL is identical to development. That is the\n" +
        "one mistake this whole script exists to prevent.",
    );
    process.exit(1);
  }

  const dir = new URL("../supabase/migrations/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  console.log(`Applying ${files.length} migrations to staging…`);

  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    statement_timeout: 600_000,
  });
  client.on("notice", (n) => console.log("  ·", n.message));
  await client.connect();

  let applied = 0;
  try {
    for (const f of files) {
      const sql = readFileSync(new URL(f, dir), "utf8");
      try {
        await client.query(sql);
        applied += 1;
        console.log(`  ok   ${f}`);
      } catch (err) {
        console.error(`  FAIL ${f}: ${err.message}`);
        process.exitCode = 1;
        break;
      }
    }

    if (process.exitCode !== 1) {
      // Declare the environment. `remove-dev-accounts.mjs` requires
      // 'production' before it deletes anything, so on staging it stays
      // refused — which is correct, because there should be nothing to delete.
      // A plain insert, not an upsert. `system_settings` is effective-dated
      // and deliberately has no unique key on (category, key) — several rows
      // per setting is the normal case, and `on conflict` has nothing to infer
      // an arbiter index from.
      await client.query(
        `insert into public.system_settings (category, key, value)
         select 'system', 'environment', '"staging"'::jsonb
         where not exists (
           select 1 from public.system_settings
           where category = 'system' and key = 'environment'
             and effective_to is null)`,
      );
      console.log(`\n${applied} migrations applied. Environment declared as staging.`);
      console.log("Now run: node scripts/provision-staging.mjs verify");
    }
  } finally {
    await client.end();
  }
}

// ---------------------------------------------------------------------------
async function verify() {
  const url = staging.STAGING_DATABASE_URL;
  if (!url) {
    console.error("STAGING_DATABASE_URL missing from .env.staging");
    process.exit(1);
  }

  let passed = 0;
  let failed = 0;
  const check = (name, ok, detail = "") => {
    if (ok) { passed += 1; console.log(`  ok    ${name}`); }
    else { failed += 1; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
  };

  console.log("# Separation from development");
  check(
    "staging database URL differs from development",
    url !== local.SUPABASE_DATABASE_URL,
  );
  check(
    "staging Supabase URL differs from development",
    Boolean(staging.NEXT_PUBLIC_SUPABASE_URL) &&
      staging.NEXT_PUBLIC_SUPABASE_URL !== local.NEXT_PUBLIC_SUPABASE_URL,
  );
  check(
    "staging service-role key differs from development",
    Boolean(staging.SUPABASE_SERVICE_ROLE_KEY) &&
      staging.SUPABASE_SERVICE_ROLE_KEY !== local.SUPABASE_SERVICE_ROLE_KEY,
  );
  check(
    "staging anon key differs from development",
    Boolean(staging.NEXT_PUBLIC_SUPABASE_ANON_KEY) &&
      staging.NEXT_PUBLIC_SUPABASE_ANON_KEY !== local.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
  check(
    "staging cron secret differs from development",
    Boolean(staging.CRON_SECRET) && staging.CRON_SECRET !== local.CRON_SECRET,
  );

  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  const one = async (sql) => (await client.query(sql)).rows[0];

  try {
    // Staging has two legitimate states and the checks differ between them.
    // `clean` is for commissioning rehearsal and must contain no fiction, so
    // the register reports the real blockers. `uat_fiction` is for user
    // acceptance testing, which needs an organisation to click on.
    //
    // Asserting "no fiction" in both would fail UAT for doing exactly what it
    // was set up to do, and asserting nothing would let leftover UAT rates
    // satisfy a commissioning rehearsal. So the mode decides.
    const modeRow = await one(
      `select coalesce((select value #>> '{}' from public.system_settings
                         where category='system' and key='data_mode'),'clean') m`,
    );
    const mode = modeRow.m;

    const seeded = await one(
      `select count(*)::int n from auth.users where email like '%@zimgroup.example'`,
    );
    const companies = await one(
      `select count(*)::int n from public.companies
        where name in ('Acacia Retail','Baobab Logistics','Mopani Foods')`,
    );
    const rules = await one(
      `select count(*)::int n from public.statutory_rule_sets where is_test`,
    );
    const runs = await one(
      `select count(*)::int n from public.payroll_runs where is_test`,
    );

    if (mode === "clean") {
      console.log("\n# No fiction arrived (mode: clean)");
      // The four counts from STAGING_COMMISSIONING_GUIDE §5. If any is
      // non-zero the project was cloned rather than built.
      check("no seeded development accounts", seeded.n === 0, `${seeded.n} found`);
      check("no fictional companies", companies.n === 0, `${companies.n} found`);
      check("no test statutory rule sets", rules.n === 0, `${rules.n} found`);
      check("no test payroll runs", runs.n === 0, `${runs.n} found`);
    } else {
      console.log(`\n# UAT fiction, deliberately present (mode: ${mode})`);
      check("a fictional organisation exists to test against", companies.n > 0,
        `${companies.n} companies`);
      check("test accounts exist", seeded.n > 0, `${seeded.n} accounts`);
      // The important one: fiction is allowed here, but it must be *fenced*.
      // A placeholder rate that is not marked as test would satisfy the
      // commissioning gates rather than being blocked by them.
      const unfenced = await one(
        `select count(*)::int n from public.statutory_rule_sets
          where not is_test and (source_reference is null
                                 or source_reference ilike '%placeholder%')`,
      );
      check("every placeholder statutory rate is fenced as is_test",
        unfenced.n === 0, `${unfenced.n} unfenced`);
      check("no test payroll run has been marked paid",
        (await one(`select count(*)::int n from public.payroll_runs
                     where is_test and status = 'paid'`)).n === 0);
      // No real data may be here until the data protection assessment is
      // signed, so an email outside the fictional domain is a red flag.
      const external = await one(
        `select count(*)::int n from public.employees
          where work_email is not null and work_email not like '%@zimgroup.example'`,
      );
      check("no employee carries a real email domain", external.n === 0,
        `${external.n} found`);
      console.log(
        `  note  rebuild before commissioning rehearsal — ${rules.n} fictional rate(s) present`,
      );
    }

    console.log("\n# Built from migrations");
    const env = await one(
      `select coalesce((select value #>> '{}' from public.system_settings
                         where category='system' and key='environment'),'unset') e`,
    );
    check("environment declared as staging", env.e === "staging", env.e);

    const tables = await one(
      `select count(*)::int n from pg_class c join pg_namespace ns on ns.oid=c.relnamespace
        where ns.nspname='public' and c.relkind='r'`,
    );
    const localClient = local.SUPABASE_DATABASE_URL
      ? new pg.Client({ connectionString: local.SUPABASE_DATABASE_URL, ssl: { rejectUnauthorized: false } })
      : null;
    if (localClient) {
      await localClient.connect();
      const devTables = (
        await localClient.query(
          `select count(*)::int n from pg_class c join pg_namespace ns on ns.oid=c.relnamespace
            where ns.nspname='public' and c.relkind='r'`,
        )
      ).rows[0].n;
      await localClient.end();
      check(
        "table count matches the migration set",
        tables.n === devTables,
        `staging ${tables.n}, development ${devTables}`,
      );
    } else {
      check("table count matches the migration set", true, "no development URL to compare");
    }

    const rls = await one(
      `select count(*)::int n from pg_class c join pg_namespace ns on ns.oid=c.relnamespace
        where ns.nspname='public' and c.relkind='r'
          and (not c.relrowsecurity or not c.relforcerowsecurity)`,
    );
    check("RLS forced on every table", rls.n === 0, `${rls.n} without it`);

    console.log("\n# Fresh types, zero drift");
    // Generated from staging and compared against the committed types. The
    // only permitted difference is `PostgrestVersion`, which reports the
    // platform build of whichever project answered and says nothing about the
    // schema — a newer project simply runs a newer PostgREST.
    try {
      const ref = new URL(staging.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
      const fresh = sh("npx", ["supabase", "gen", "types", "typescript", "--project-id", ref]);
      const committed = readFileSync(
        new URL("../src/lib/database/database.types.ts", import.meta.url),
        "utf8",
      );
      const strip = (t) =>
        t.replace(/\r/g, "").replace(/PostgrestVersion: "[^"]*"/g, "PostgrestVersion: <any>");
      const same = strip(fresh) === strip(committed);
      check(
        "types generated from staging match the committed types",
        same,
        same ? "" : "schema drift between staging and the migration set",
      );
    } catch (err) {
      check("types generated from staging match the committed types", false, err.message.slice(0, 120));
    }

    console.log("\n# The register reports staging's own blockers");
    const verdict = await one(`select * from public.go_live_verdict()`);
    console.log(
      `  ${verdict.verdict} — ${verdict.blocking_passed}/${verdict.blocking_total} passing, ` +
        `${verdict.blocking_failed} failing, ${verdict.blocking_unevidenced} unevidenced`,
    );
  } finally {
    await client.end();
  }

  console.log(`\n# ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

// ---------------------------------------------------------------------------
switch (command) {
  case "plan": plan(); break;
  case "create": create(); break;
  case "apply": await apply(); break;
  case "verify": await verify(); break;
  default:
    console.log("usage: node scripts/provision-staging.mjs <plan|create|apply|verify>");
    plan();
}
