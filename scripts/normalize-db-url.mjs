/**
 * One-time normaliser: percent-encodes the password in SUPABASE_DATABASE_URL
 * inside .env.local (strips quotes/CR). Prints only status, never values.
 */
import { readFileSync, writeFileSync } from "node:fs";

const path = new URL("../.env.local", import.meta.url);
const raw = readFileSync(path, "utf8");
const lines = raw.split(/\r?\n/);

let fixed = false;
const out = lines.map((line) => {
  if (!line.startsWith("SUPABASE_DATABASE_URL=")) return line;
  let value = line.slice("SUPABASE_DATABASE_URL=".length).trim();
  value = value.replace(/^["']|["']$/g, "");
  if (!value) return line;

  const m = value.match(/^(postgres(?:ql)?:\/\/)(.*)@([^@]+)$/);
  if (!m) {
    console.log("SUPABASE_DATABASE_URL: unexpected format, left unchanged");
    return line;
  }
  const [, scheme, userinfo, hostPart] = m;
  const colon = userinfo.indexOf(":");
  const user = colon === -1 ? userinfo : userinfo.slice(0, colon);
  const pass = colon === -1 ? "" : userinfo.slice(colon + 1);
  const rebuilt = `${scheme}${encodeURIComponent(decodeURIComponentSafe(user))}:${encodeURIComponent(decodeURIComponentSafe(pass))}@${hostPart}`;
  fixed = true;
  return `SUPABASE_DATABASE_URL=${rebuilt}`;
});

function decodeURIComponentSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s; // was not encoded; use as-is
  }
}

writeFileSync(path, out.join("\n"));
console.log(fixed ? "normalized: SUPABASE_DATABASE_URL rewritten" : "no change");

// Sanity: parse with WHATWG URL (throws if still invalid)
const check = readFileSync(path, "utf8")
  .split(/\r?\n/)
  .find((l) => l.startsWith("SUPABASE_DATABASE_URL="))
  ?.slice("SUPABASE_DATABASE_URL=".length);
try {
  const u = new URL(check);
  console.log(
    `parse check: ok (host ${u.hostname.split(".").slice(-3).join(".")}, port ${u.port || "default"}, db ${u.pathname})`,
  );
} catch {
  console.log("parse check: STILL INVALID");
}
