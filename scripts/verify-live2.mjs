/**
 * Phase 1 live verification harness, part 2: lifecycle flows.
 * - Deactivation blocks app access mid-session; reactivation restores it.
 * - Recovery link authenticates via /auth/confirm and redirects correctly;
 *   password change works and old password stops working (then restored).
 * - Invite link creates a user, redirects to /welcome; profile row appears
 *   via trigger; new user can set a password and reach the dashboard.
 * - users.manage RLS: admin can assign/remove a role; employee cannot.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const APP = "http://localhost:3000";
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/);
const val = (k) => {
  const l = env.find((x) => x.startsWith(k + "="));
  return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};
const URL_ = val("NEXT_PUBLIC_SUPABASE_URL");
const ANON = val("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const SERVICE = val("SUPABASE_SERVICE_ROLE_KEY");
const REF = URL_.replace(/https?:\/\//, "").replace(/\.supabase\.co.*/, "");

const adminApi = createClient(URL_, SERVICE, { auth: { persistSession: false } });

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
  return {
    status: r.status,
    location: r.headers.get("location") ?? "",
    setCookies: r.headers.getSetCookie?.() ?? [],
    html: r.status === 200 ? await r.text() : "",
  };
};

const AUDITOR_ID = "11111111-1111-1111-1111-111111111108";
const MANAGER_ID = "11111111-1111-1111-1111-111111111105";
const EMPLOYEE_ID = "11111111-1111-1111-1111-111111111106";

// ---------------------------------------------------------------------------
console.log("# Deactivation enforcement");

const auditor = await signIn("auditor@zimgroup.example");
check("auditor authenticates while active", !!auditor.session);
const before = await get("/dashboard", auditor.session);
check("active auditor reaches dashboard", before.status === 200);

await adminApi.from("profiles").update({
  is_active: false,
  deactivated_at: new Date().toISOString(),
}).eq("id", AUDITOR_ID).throwOnError();

const during = await get("/dashboard", auditor.session);
check(
  "deactivated user's existing session is rejected by the app",
  during.status === 307 && during.location.includes("/login"),
  `status ${during.status}`,
);

await adminApi.from("profiles").update({
  is_active: true,
  deactivated_at: null,
}).eq("id", AUDITOR_ID).throwOnError();

const after = await get("/dashboard", auditor.session);
check("reactivated user reaches dashboard again", after.status === 200);

// ---------------------------------------------------------------------------
console.log("# Password recovery flow");

const link1 = await adminApi.auth.admin.generateLink({
  type: "recovery",
  email: "manager@zimgroup.example",
});
check("recovery link generated", !link1.error);

const confirm1 = await get(
  `/auth/confirm?token_hash=${link1.data.properties.hashed_token}&type=recovery`,
);
check(
  "/auth/confirm verifies recovery token and redirects to /reset-password",
  confirm1.status === 307 && confirm1.location.includes("/reset-password"),
  `-> ${confirm1.location}`,
);
check(
  "confirm route establishes a session cookie",
  confirm1.setCookies.some((c) => c.includes(`sb-${REF}-auth-token`)),
);

// Change the password through GoTrue (same operation the app action performs),
// prove old stops working and new works, then restore the seed password.
const link2 = await adminApi.auth.admin.generateLink({
  type: "recovery",
  email: "manager@zimgroup.example",
});
const verify = await fetch(`${URL_}/auth/v1/verify`, {
  method: "POST",
  headers: { apikey: ANON, "Content-Type": "application/json" },
  body: JSON.stringify({ type: "recovery", token_hash: link2.data.properties.hashed_token }),
});
const recSession = await verify.json();
const upd = await fetch(`${URL_}/auth/v1/user`, {
  method: "PUT",
  headers: {
    apikey: ANON,
    Authorization: `Bearer ${recSession.access_token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ password: "NewPassw0rd!Test99" }),
});
check("password update accepted", upd.ok);

const oldPw = await signIn("manager@zimgroup.example", "Password!2345");
check("old password no longer works", !!oldPw.error);
const newPw = await signIn("manager@zimgroup.example", "NewPassw0rd!Test99");
check("new password works", !!newPw.session);

await adminApi.auth.admin.updateUserById(MANAGER_ID, { password: "Password!2345" });
const restored = await signIn("manager@zimgroup.example");
check("seed password restored for future runs", !!restored.session);

// ---------------------------------------------------------------------------
console.log("# Invite acceptance flow");

// Idempotency: remove this harness's own fictional test user from prior runs.
{
  const { data: existing } = await adminApi
    .from("profiles")
    .select("id")
    .eq("email", "newstarter@zimgroup.example")
    .maybeSingle();
  if (existing) await adminApi.auth.admin.deleteUser(existing.id);
}

const invite = await adminApi.auth.admin.generateLink({
  type: "invite",
  email: "newstarter@zimgroup.example",
});
check("invite link generated (user created)", !invite.error);

if (!invite.error) {
  const inviteId = invite.data.user.id;

  const confirmInv = await get(
    `/auth/confirm?token_hash=${invite.data.properties.hashed_token}&type=invite`,
  );
  check(
    "/auth/confirm verifies invite and redirects to /welcome",
    confirmInv.status === 307 && confirmInv.location.includes("/welcome"),
    `-> ${confirmInv.location}`,
  );

  const { data: prof } = await adminApi
    .from("profiles")
    .select("id, is_active")
    .eq("id", inviteId)
    .single();
  check("profile row auto-created by trigger for invited user", !!prof && prof.is_active);

  // Invited user sets a password (as /welcome does) and signs in. The first
  // invite token was consumed by the app-route test above, so authenticate
  // with a fresh magiclink token (valid for existing users).
  const magic = await adminApi.auth.admin.generateLink({
    type: "magiclink",
    email: "newstarter@zimgroup.example",
  });
  const verifyInv = await fetch(`${URL_}/auth/v1/verify`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "magiclink",
      token_hash: magic.data.properties.hashed_token,
    }),
  });
  const invSession = await verifyInv.json();
  const setPw = await fetch(`${URL_}/auth/v1/user`, {
    method: "PUT",
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${invSession.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password: "Password!2345" }),
  });
  check("invited user can set a password", setPw.ok);

  const inv = await signIn("newstarter@zimgroup.example");
  check("invited user can sign in", !!inv.session);
  if (inv.session) {
    const invDash = await get("/dashboard", inv.session);
    check("invited user reaches dashboard (minimal shell)", invDash.status === 200);
    check(
      "invited user has no admin or organisation nav",
      !invDash.html.includes('href="/admin/users"') &&
        !invDash.html.includes('href="/organisation/companies"'),
    );
  }
}

// ---------------------------------------------------------------------------
console.log("# Role assignment writes (users.manage RLS)");

const VIEWER_ROLE = await adminApi.from("roles").select("id").eq("key", "viewer").single();
const ACACIA = "22222222-2222-2222-2222-222222222211";

const adminSess = (await signIn("admin@zimgroup.example")).session;
const adminDb = createClient(URL_, ANON, {
  auth: { persistSession: false },
  global: { headers: { Authorization: `Bearer ${adminSess.access_token}` } },
});

const ins = await adminDb.from("user_roles").insert({
  user_id: EMPLOYEE_ID,
  role_id: VIEWER_ROLE.data.id,
  company_id: ACACIA,
  assigned_by: adminSess.user.id,
}).select("id").single();
check("admin (users.manage) can assign a role", !ins.error, ins.error?.message);

const empSess = (await signIn("employee@zimgroup.example")).session;
const empDb = createClient(URL_, ANON, {
  auth: { persistSession: false },
  global: { headers: { Authorization: `Bearer ${empSess.access_token}` } },
});
const empIns = await empDb.from("user_roles").insert({
  user_id: EMPLOYEE_ID,
  role_id: VIEWER_ROLE.data.id,
});
check(
  "employee cannot self-assign roles (RLS denies)",
  !!empIns.error,
  empIns.error?.code,
);

const empScope = await empDb.from("user_company_scopes").insert({
  user_id: EMPLOYEE_ID,
  company_id: "22222222-2222-2222-2222-222222222212",
});
check("employee cannot self-grant company scope (RLS denies)", !!empScope.error);

if (ins.data) {
  const del = await adminDb.from("user_roles").delete().eq("id", ins.data.id);
  check("admin can remove the assigned role", !del.error);
}

console.log(`\n# Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
