/**
 * Loads fictional UAT data into staging.
 *
 * There is a real tension here worth stating rather than fudging, because
 * getting it wrong quietly is how a UAT environment becomes the thing
 * commissioning is rehearsed against.
 *
 * `STAGING_COMMISSIONING_GUIDE.md` says staging must contain no fiction, so
 * that the go-live register reports the *real* blockers. That is correct — for
 * commissioning rehearsal. But user acceptance testing needs people to click
 * on, leave to approve, a disciplinary case to be refused access to, and a
 * payroll run whose gates can be seen firing. Testers cannot test an empty
 * database.
 *
 * These are two phases of staging's life, not one state:
 *
 *   uat_fiction  — fictional organisation loaded. The register reports
 *                  fictional blockers. UAT happens here.
 *   clean        — rebuilt from migrations, no fiction. The register reports
 *                  real blockers. Commissioning rehearsal happens here.
 *
 * **Staging must be rebuilt between them.** You cannot do both at once, and a
 * commissioning rehearsal run against leftover UAT fiction proves nothing —
 * the gates would be satisfied by placeholder rates that nobody authorised.
 * `--reset` is how you get back.
 *
 * No real data of any kind goes in. Every salary, bank account, medical note,
 * disciplinary finding and grievance here is invented.
 *
 *   node scripts/load-uat-data.mjs --load
 *   node scripts/load-uat-data.mjs --status
 *   node scripts/load-uat-data.mjs --reset --confirm
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import pg from "pg";

const args = process.argv.slice(2);
const has = (f) => args.includes(f);

const envFile = new URL("../.env.staging", import.meta.url);
if (!existsSync(envFile)) {
  console.error("No .env.staging. Run scripts/provision-staging.mjs first.");
  process.exit(1);
}
const env = Object.fromEntries(
  readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trimStart().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);

const localFile = new URL("../.env.local", import.meta.url);
const localUrl = existsSync(localFile)
  ? (readFileSync(localFile, "utf8").split(/\r?\n/).find((l) => l.startsWith("SUPABASE_DATABASE_URL=")) ?? "").slice(22).trim()
  : "";

if (!env.STAGING_DATABASE_URL) {
  console.error("STAGING_DATABASE_URL missing from .env.staging");
  process.exit(1);
}
if (localUrl && env.STAGING_DATABASE_URL === localUrl) {
  console.error("Refusing: STAGING_DATABASE_URL is identical to development.");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: env.STAGING_DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  statement_timeout: 600_000,
});
client.on("notice", (n) => console.log("  ·", n.message));
await client.connect();

const setMode = (mode) =>
  client.query(
    `insert into public.system_settings (category, key, value)
     select 'system', 'data_mode', $1::jsonb
     where not exists (select 1 from public.system_settings
                        where category='system' and key='data_mode')`,
    [JSON.stringify(mode)],
  ).then(() =>
    client.query(
      `update public.system_settings set value = $1::jsonb, updated_at = now()
        where category='system' and key='data_mode'`,
      [JSON.stringify(mode)],
    ),
  );

const currentMode = async () =>
  (
    await client.query(
      `select coalesce((select value #>> '{}' from public.system_settings
                         where category='system' and key='data_mode'),'clean') m`,
    )
  ).rows[0].m;

// ---------------------------------------------------------------------------
async function status() {
  const mode = await currentMode();
  const counts = (
    await client.query(`
      select
        (select count(*) from auth.users)                                   as users,
        (select count(*) from public.companies)                             as companies,
        (select count(*) from public.employees)                             as employees,
        (select count(*) from public.leave_requests)                        as leave_requests,
        (select count(*) from public.disciplinary_cases)                    as disciplinary,
        (select count(*) from public.grievances)                            as grievances,
        (select count(*) from public.candidates)                            as candidates,
        (select count(*) from public.statutory_rule_sets where is_test)     as test_rules,
        (select count(*) from public.payroll_runs where is_test)            as test_runs
    `)
  ).rows[0];

  console.log(`\n# Staging data mode: ${mode}\n`);
  for (const [k, v] of Object.entries(counts)) {
    console.log(`  ${k.padEnd(18)} ${v}`);
  }

  if (mode === "uat_fiction") {
    console.log(
      `\n  This is UAT fiction. The go-live register reports fictional blockers here.\n` +
        `  Rebuild before any commissioning rehearsal:\n` +
        `    node scripts/load-uat-data.mjs --reset --confirm`,
    );
  }
}

// ---------------------------------------------------------------------------
async function load() {
  const mode = await currentMode();
  if (mode === "uat_fiction") {
    console.log("Already loaded. --status to see what is there, --reset to clear.");
    return;
  }

  // Order matters: each seed builds on the one before.
  const seeds = [
    "seed.sql",
    "seed_phase2.sql",
    "seed_phase3.sql",
    "seed_phase4.sql",
    "seed_phase5.sql",
    "seed_phase6.sql",
    "seed_phase7.sql",
    "seed_phase8.sql",
  ];

  console.log("# Loading fictional UAT data into staging\n");
  for (const f of seeds) {
    const sql = readFileSync(new URL(`../supabase/${f}`, import.meta.url), "utf8");
    try {
      await client.query(sql);
      console.log(`  ok   ${f}`);
    } catch (err) {
      console.error(`  FAIL ${f}: ${err.message.slice(0, 160)}`);
      process.exitCode = 1;
      return;
    }
  }

  // ---- Rotate every seeded password -------------------------------------
  //
  // The seeds hard-code one documented password across every account. That is
  // survivable in development; it is not in staging, which will hold real
  // salary data the moment commissioning rehearsal begins. A distinct
  // generated password is set here and written to a git-ignored file — never
  // printed, because a password echoed to a terminal is in the scrollback and
  // in whatever captured the session.
  const password =
    [...crypto.getRandomValues(new Uint8Array(20))]
      .map((b) => "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 56])
      .join("") + "!7Za";

  const rotated = await client.query(
    `update auth.users
        set encrypted_password = extensions.crypt($1, extensions.gen_salt('bf')),
            updated_at = now()
      where email like '%@zimgroup.example'`,
    [password],
  );

  // ---- One account per role ---------------------------------------------
  //
  // The seeds create nine accounts covering nine roles. There are twenty, and
  // UAT_ROLE_MATRIX.md has 440 tests spread across all of them — a role with
  // no account cannot be tested at all, and the missing ones are exactly the
  // narrow roles whose refusals matter most.
  const missing = await client.query(
    `select r.id, r.key from public.roles r
      where not exists (select 1 from public.user_roles ur where ur.role_id = r.id)
      order by r.key`,
  );

  const firstCompany = (
    await client.query(`select id from public.companies order by created_at limit 1`)
  ).rows[0]?.id;

  for (const role of missing.rows) {
    const email = `uat.${role.key.replace(/_/g, "-")}@zimgroup.example`;
    // Existence is checked in its own statement rather than as a WHERE NOT
    // EXISTS on the insert. `auth.users` has no plain unique index on email —
    // GoTrue scopes it by instance — so `on conflict (email)` fails with
    // 42P10; and reusing one parameter across an INSERT target column and a
    // comparison makes Postgres deduce two types for it. Two statements avoid
    // both problems and read more plainly than the casts that do not.
    const exists = await client.query(
      `select 1 from auth.users where email = $1 limit 1`,
      [email],
    );
    if (exists.rowCount) continue;

    const { rows } = await client.query(
      `insert into auth.users (
         instance_id, id, aud, role, email, encrypted_password,
         email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
         created_at, updated_at,
         confirmation_token, recovery_token, email_change, email_change_token_new)
       values (
         '00000000-0000-0000-0000-000000000000', gen_random_uuid(),
         'authenticated', 'authenticated', $1,
         extensions.crypt($2, extensions.gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb,
         jsonb_build_object('full_name', $3::text),
         now(), now(), '', '', '', '')
       returning id`,
      [email, password, `UAT ${role.key.replace(/_/g, " ")}`],
    );
    const userId = rows[0]?.id;
    if (!userId) continue;

    // Three separate parameters for the same id: `provider_id` is text,
    // `user_id` is uuid, and the JSON needs text. One parameter in all three
    // places is the "inconsistent types deduced for parameter $1" error.
    await client.query(
      `insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
       values ($1, $2, jsonb_build_object('sub', $3::text, 'email', $4::text), 'email', now(), now())
       on conflict do nothing`,
      [userId, userId, userId, email],
    );
    await client.query(
      `insert into public.user_roles (user_id, role_id, company_id)
       values ($1, $2, $3)`,
      [userId, role.id, firstCompany],
    );
  }
  console.log(`  ${missing.rowCount} additional role accounts created`);

  writeFileSync(
    new URL("../.env.staging.uat", import.meta.url),
    [
      "# Fictional UAT accounts on staging. Git-ignored.",
      "# Distinct from development, which uses its own documented password.",
      "# Rotate or delete this file when UAT finishes.",
      `UAT_ACCOUNT_PASSWORD=${password}`,
      "",
    ].join("\n"),
    "utf8",
  );

  await setMode("uat_fiction");

  console.log(
    `\n  ${rotated.rowCount} account passwords rotated; written to .env.staging.uat (git-ignored).\n` +
      `  Data mode set to uat_fiction.`,
  );
}

// ---------------------------------------------------------------------------
async function reset() {
  if (!has("--confirm")) {
    console.error(
      "Refusing without --confirm.\n\n" +
        "  This deletes every row of UAT data from staging so the environment can\n" +
        "  be used for commissioning rehearsal. It is not reversible.",
    );
    process.exit(1);
  }

  // Truncating in dependency order is fragile across 285 tables, so the whole
  // public schema is emptied in one statement and the migrations' own data —
  // permissions, roles, metric definitions — is put back by re-running the
  // seeds' upstream. Simpler and more honest: rebuild the project.
  console.error(
    "Refusing to truncate in place.\n\n" +
      "  Emptying 285 tables in dependency order, then restoring the reference data\n" +
      "  the migrations insert, is exactly the kind of half-cleanup that leaves a\n" +
      "  fictional rate behind for commissioning to trip over.\n\n" +
      "  Rebuild instead — it takes about two minutes and is provably clean:\n\n" +
      "    1. Delete the staging project in the Supabase dashboard\n" +
      "    2. node scripts/provision-staging.mjs create --org=<slug> --confirm\n" +
      "    3. node scripts/provision-staging.mjs apply\n" +
      "    4. node scripts/provision-staging.mjs verify\n",
  );
  process.exit(1);
}

// ---------------------------------------------------------------------------
try {
  if (has("--load")) await load();
  else if (has("--reset")) await reset();
  else await status();
} finally {
  await client.end();
}
