/**
 * Pick which database a script talks to.
 *
 * Development is the default and staging is opt-in behind `--staging`, because
 * the dangerous direction is the one that happens by accident. `.env.staging`
 * is deliberately a different file from `.env.local` so a mistyped command
 * cannot point development tooling at staging; this keeps that property and
 * makes the choice visible in the command line and in the script's own output.
 *
 * Every caller prints the label before it does anything, so "which database
 * did that just change" is never a question you have to reconstruct.
 */
import { readFileSync } from "node:fs";

export function resolveTarget(argv = process.argv) {
  const staging = argv.includes("--staging");
  const file = staging ? ".env.staging" : ".env.local";
  const key = staging ? "STAGING_DATABASE_URL" : "SUPABASE_DATABASE_URL";

  let text;
  try {
    text = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  } catch {
    throw new Error(`${file} not found`);
  }

  const url = text
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${key}=`))
    ?.slice(key.length + 1)
    .trim()
    .replace(/^"|"$/g, "");

  if (!url) throw new Error(`${key} missing in ${file}`);

  // The project reference, redacted, so output identifies the database without
  // publishing a connection string.
  const ref = /@([a-z0-9.]*?)\.(pooler\.)?supabase\.(co|com)/.exec(url)?.[1] ?? "";
  const short = ref.replace(/^db\./, "").split(".")[0];

  return {
    url,
    staging,
    label: staging ? "STAGING" : "development",
    project: short ? `${short.slice(0, 4)}…${short.slice(-4)}` : "unknown",
  };
}
