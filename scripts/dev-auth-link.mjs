/**
 * DEV ONLY: generate a local /auth/confirm URL for invite or recovery flows
 * so email delivery is not required (seed users use .example addresses).
 * Usage: node scripts/dev-auth-link.mjs <invite|recovery> <email>
 * Prints a localhost URL containing a one-time token hash.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const [type, email] = process.argv.slice(2);
if (!["invite", "recovery"].includes(type ?? "") || !email) {
  console.error("usage: node scripts/dev-auth-link.mjs <invite|recovery> <email>");
  process.exit(1);
}

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8")
  .split(/\r?\n/);
const val = (k) => {
  const line = env.find((l) => l.startsWith(k + "="));
  return line ? line.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};

const admin = createClient(
  val("NEXT_PUBLIC_SUPABASE_URL"),
  val("SUPABASE_SERVICE_ROLE_KEY"),
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const { data, error } = await admin.auth.admin.generateLink({
  type: type === "invite" ? "invite" : "recovery",
  email,
});
if (error) {
  console.error("FAILED:", error.message);
  process.exit(1);
}
const { hashed_token, verification_type } = data.properties;
console.log(
  `http://localhost:3000/auth/confirm?token_hash=${hashed_token}&type=${verification_type}`,
);
