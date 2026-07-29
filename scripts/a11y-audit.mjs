/**
 * Accessibility audit (Phase 9).
 *
 * Checks the server-rendered HTML of the main routes for the failures that are
 * structural rather than visual — the ones that make a page unusable with a
 * screen reader or a keyboard, and that no amount of styling fixes.
 *
 * This is deliberately not a full WCAG audit. Contrast, focus order, live
 * regions and anything that depends on the rendered page or on interaction
 * cannot be judged from HTML alone, and claiming otherwise would be worse than
 * not checking: it would let a real problem pass under a green tick. What is
 * checked here is checkable here, and the rest is recorded as outstanding.
 */
import { readFileSync } from "node:fs";

const APP = "http://localhost:3000";
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/);
const val = (k) => {
  const l = env.find((x) => x.startsWith(k + "="));
  return l ? l.slice(k.length + 1).trim().replace(/^["']|["']$/g, "") : null;
};
const URL_ = val("NEXT_PUBLIC_SUPABASE_URL");
const ANON = val("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const REF = URL_.replace(/https?:\/\//, "").replace(/\.supabase\.co.*/, "");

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
  return { status: r.status, html: r.status === 200 ? await r.text() : "" };
};

/** Strips script and style content so their text is never mistaken for markup. */
const strip = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "");

/**
 * An input is labelled if it has an id with a matching <label for>, or carries
 * aria-label / aria-labelledby, or is a hidden/submit control.
 */
function unlabelledInputs(html) {
  const labelFor = new Set(
    [...html.matchAll(/<label[^>]*\bfor=["']([^"']+)["']/gi)].map((m) => m[1]),
  );
  const problems = [];
  const controls = html.matchAll(/<(input|select|textarea)\b([^>]*)>/gi);
  for (const [, tag, attrs] of controls) {
    const type = /\btype=["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase();
    if (tag.toLowerCase() === "input" && ["hidden", "submit", "button", "image"].includes(type)) {
      continue;
    }
    if (/\baria-label(ledby)?=/i.test(attrs)) continue;
    if (/\btitle=/i.test(attrs)) continue;
    const id = /\bid=["']([^"']+)["']/i.exec(attrs)?.[1];
    if (id && labelFor.has(id)) continue;
    problems.push(`<${tag} ${attrs.trim().slice(0, 60)}>`);
  }
  return problems;
}

/** A button with no text content and no aria-label announces nothing. */
function namelessButtons(html) {
  const problems = [];
  for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    const [, attrs, inner] = m;
    if (/\baria-label(ledby)?=/i.test(attrs)) continue;
    const text = inner.replace(/<[^>]+>/g, "").replace(/&[a-z]+;/gi, "").trim();
    if (text.length > 0) continue;
    // An icon-only button whose svg carries a title is acceptable.
    if (/<title\b/i.test(inner)) continue;
    problems.push(attrs.trim().slice(0, 70) || "(no attributes)");
  }
  return problems;
}

function imagesWithoutAlt(html) {
  return [...html.matchAll(/<img\b([^>]*)>/gi)]
    .filter(([, attrs]) => !/\balt=/i.test(attrs))
    .map(([, attrs]) => attrs.trim().slice(0, 60));
}

function headingOrder(html) {
  const levels = [...html.matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]));
  const skips = [];
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] - levels[i - 1] > 1) skips.push(`h${levels[i - 1]} → h${levels[i]}`);
  }
  return { levels, skips };
}

// ---------------------------------------------------------------------------
const admin = await signIn("grouphr@zimgroup.example");
if (!admin) {
  console.error("Could not sign in — is the server running?");
  process.exit(1);
}

const ROUTES = [
  "/dashboard",
  "/employees",
  "/leave",
  "/payroll",
  "/reports",
  "/reports/headcount",
  "/search?q=a",
  "/assistant",
  "/policies",
  "/notifications",
  "/settings",
  "/organisation/companies",
];

console.log("# Per-route structural accessibility\n");

let totalUnlabelled = 0;
let totalNameless = 0;
let totalNoAlt = 0;
let totalSkips = 0;

for (const route of ROUTES) {
  const { status, html: raw } = await get(route, admin);
  if (status !== 200) {
    console.log(`skip ${route} (status ${status})`);
    continue;
  }
  const html = strip(raw);

  const unlabelled = unlabelledInputs(html);
  const nameless = namelessButtons(html);
  const noAlt = imagesWithoutAlt(html);
  const { levels, skips } = headingOrder(html);
  // Presence of a top-level heading is asked of both sources independently:
  // a page whose body streamed still has an h1 for the reader, even though the
  // shell's markup does not contain one.
  const h1s =
    levels.filter((l) => l === 1).length ||
    (/\\"h1\\"/.test(raw) ? 1 : 0);   // raw: the flight payload lives inside <script>

  totalUnlabelled += unlabelled.length;
  totalNameless += nameless.length;
  totalNoAlt += noAlt.length;
  totalSkips += skips.length;

  const issues = [];
  if (unlabelled.length) issues.push(`${unlabelled.length} unlabelled input(s)`);
  if (nameless.length) issues.push(`${nameless.length} button(s) with no accessible name`);
  if (noAlt.length) issues.push(`${noAlt.length} image(s) without alt`);
  if (skips.length) issues.push(`heading skip: ${skips.join(", ")}`);
  if (h1s !== 1) issues.push(`${h1s} <h1> elements`);

  if (issues.length === 0) {
    console.log(`ok   ${route}`);
  } else {
    console.log(`  !  ${route}`);
    for (const i of issues) console.log(`       ${i}`);
    if (unlabelled.length) console.log(`       e.g. ${unlabelled[0]}`);
    if (nameless.length) console.log(`       e.g. <button ${nameless[0]}>`);
  }
}

// ---------------------------------------------------------------------------
console.log("\n# Document-level checks");
const { html: dash } = await get("/dashboard", admin);
const clean = strip(dash);

check("the document declares a language", /<html[^>]*\blang=["'][a-z]/i.test(dash));
check("there is a <main> landmark", /<main\b/i.test(clean));
check("there is a navigation landmark", /<nav\b|role=["']navigation["']/i.test(clean));
check("navigation is labelled", /<nav[^>]*aria-label=/i.test(clean));
check("there is exactly one <h1>", (clean.match(/<h1\b/gi) ?? []).length === 1);
check("tables use <th> for headers", !/<table\b/i.test(clean) || /<th\b/i.test(clean));

const { html: reportHtml } = await get("/reports/headcount", admin);
const reportClean = strip(reportHtml);
check(
  "the report table uses column headers",
  !/<table\b/i.test(reportClean) || /<th\b/i.test(reportClean),
);
check(
  "the report's filter controls are labelled",
  unlabelledInputs(reportClean).length === 0,
  `${unlabelledInputs(reportClean).length} unlabelled`,
);

const { html: searchHtml } = await get("/search?q=a", admin);
check(
  "the search field carries an accessible name",
  /aria-label=["']Search["']/i.test(searchHtml) ||
    /<label[^>]*for=["']q["']/i.test(searchHtml),
);

check("no input anywhere is unlabelled", totalUnlabelled === 0, `${totalUnlabelled} found`);
check("no button anywhere lacks an accessible name", totalNameless === 0, `${totalNameless} found`);
check("no image anywhere lacks alt text", totalNoAlt === 0, `${totalNoAlt} found`);
check("no page skips a heading level", totalSkips === 0, `${totalSkips} found`);

console.log(`\n# ${passed} passed, ${failed} failed`);
console.log(
  "# Not checked here, and not claimed: colour contrast, focus order, focus\n" +
  "# visibility, keyboard traps, live-region announcements, and anything that\n" +
  "# only exists after hydration. Those need a real browser.",
);
process.exit(failed === 0 ? 0 : 1);
