/**
 * Create a sign-in account on the staging deployment.
 *
 * The application's own invitation flow emails a link, and staging has no email
 * provider configured, so an invited account can never complete. This uses the
 * Supabase admin API to create an already-confirmed account with a password,
 * then writes the same three rows the invite action writes — profile, role and
 * company scope — so the account behaves identically to an invited one.
 *
 * **The password is generated here and never printed.** It goes to
 * `.env.staging.accounts`, which is git-ignored. A password echoed to a
 * terminal is in the scrollback, the CI log and the screen recording; a
 * password in chat is in the transcript. Read it out of the file.
 *
 *   node scripts/create-staging-user.mjs --list
 *   node scripts/create-staging-user.mjs \
 *     --email hr@ensignholdings.co.zw --name "HR Manager" --role hr_manager
 *
 * Options:
 *   --company <code>   scope the role to one company; omitted means group-wide
 *   --scope <code>     additionally grant an explicit company scope row
 *   --reset            the account exists: set a fresh password, leave roles
 */
import { appendFileSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const ROOT = new URL("..", import.meta.url);
const lines = readFileSync(new URL(".env.staging", ROOT), "utf8").split(/\r?\n/);
const val = (k) => {
  const l = lines.find((x) => x.startsWith(k + "="));
  return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};

const URL_ = val("NEXT_PUBLIC_SUPABASE_URL");
const SERVICE = val("SUPABASE_SERVICE_ROLE_KEY");
if (!URL_ || !SERVICE) {
  console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing from .env.staging");
  process.exit(1);
}

// Guard. This script writes accounts; pointing it at development by accident
// would put real-looking logins into the wrong database.
if (!URL_.includes("rccitpumkhvmutbfywou")) {
  console.error(`REFUSING: ${URL_} is not the staging project.`);
  process.exit(1);
}

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : null;
};
const flag = (name) => args.includes(`--${name}`);

const rest = async (path, init = {}) => {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${path} → ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
};

const auth = async (path, init = {}) => {
  const r = await fetch(`${URL_}/auth/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`auth/${path} → ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
};

// ---------------------------------------------------------------------------
if (flag("list")) {
  const roles = await rest("roles?select=key,name&order=key");
  const companies = await rest("companies?select=code,name&order=code");
  console.log(`Roles (${roles.length}):`);
  for (const r of roles) {
    console.log(`  ${String(r.key).padEnd(28)} ${r.name ?? ""}`);
  }
  console.log(`\nCompanies (${companies.length}):`);
  for (const c of companies) console.log(`  ${String(c.code).padEnd(10)} ${c.name}`);
  process.exit(0);
}

const email = arg("email");
const name = arg("name");
const roleKey = arg("role");
if (!email || !name || (!roleKey && !flag("reset"))) {
  console.error("need --email, --name and --role (see --list)");
  process.exit(1);
}

// 20 bytes of base64url is ~27 characters of real entropy. Ambiguous glyphs are
// not stripped: this is copied out of a file, never read off a screen.
const password = randomBytes(20).toString("base64url");

// ---------------------------------------------------------------------------
// 1. The auth account, already confirmed so it can sign in immediately.
const existing = (
  await auth(`admin/users?filter=${encodeURIComponent(email)}`)
)?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());

let userId;
if (existing) {
  userId = existing.id;
  await auth(`admin/users/${userId}`, {
    method: "PUT",
    body: JSON.stringify({ password, email_confirm: true }),
  });
  console.log(`  reset password  ${email}`);
} else {
  const created = await auth("admin/users", {
    method: "POST",
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name },
    }),
  });
  userId = created.id;
  console.log(`  created         ${email}`);
}

// ---------------------------------------------------------------------------
// 2. Profile. A trigger on auth.users makes the row; this sets the display name.
await rest("profiles?on_conflict=id", {
  method: "POST",
  headers: { Prefer: "resolution=merge-duplicates,return=representation" },
  body: JSON.stringify({ id: userId, email, full_name: name }),
});

// ---------------------------------------------------------------------------
// 3. Role, and optionally an explicit company scope.
if (roleKey) {
  const [role] = await rest(`roles?select=id,key&key=eq.${roleKey}`);
  if (!role) {
    console.error(`no such role: ${roleKey} — run --list`);
    process.exit(1);
  }

  let companyId = null;
  const companyCode = arg("company");
  if (companyCode) {
    const [c] = await rest(`companies?select=id,code&code=eq.${companyCode}`);
    if (!c) {
      console.error(`no such company: ${companyCode} — run --list`);
      process.exit(1);
    }
    companyId = c.id;
  }

  const held = await rest(
    `user_roles?select=id&user_id=eq.${userId}&role_id=eq.${role.id}`,
  );
  if (held.length === 0) {
    await rest("user_roles", {
      method: "POST",
      body: JSON.stringify({ user_id: userId, role_id: role.id, company_id: companyId }),
    });
    console.log(`  role            ${roleKey}${companyCode ? ` @ ${companyCode}` : " (group-wide)"}`);
  } else {
    console.log(`  role            ${roleKey} (already held)`);
  }

  const scopeCode = arg("scope");
  if (scopeCode) {
    const [c] = await rest(`companies?select=id&code=eq.${scopeCode}`);
    const have = await rest(
      `user_company_scopes?select=id&user_id=eq.${userId}&company_id=eq.${c.id}`,
    );
    if (have.length === 0) {
      await rest("user_company_scopes", {
        method: "POST",
        body: JSON.stringify({ user_id: userId, company_id: c.id }),
      });
      console.log(`  scope           ${scopeCode}`);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. The credential, to a git-ignored file and nowhere else.
appendFileSync(
  new URL(".env.staging.accounts", ROOT),
  `${email}=${password}\n`,
  "utf8",
);
console.log(`  password        written to .env.staging.accounts (git-ignored)`);
