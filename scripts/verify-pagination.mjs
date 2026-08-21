/**
 * Pagination edge cases on the employee directory.
 *
 * A page past the end is not an empty result — PostgREST answers a range it
 * cannot satisfy with `416 PGRST103`, `data` and `count` both null. Read
 * carelessly that becomes "0 employees", which on this page is indistinguishable
 * from a company with nobody in it.
 *
 * This can only be checked against a real database: the behaviour lives in
 * PostgREST's response, not in our arithmetic.
 *
 *   node scripts/verify-pagination.mjs
 *   node scripts/verify-pagination.mjs --headed
 */
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const APP = "http://localhost:3000";
const HEADED = process.argv.includes("--headed");

const link = execFileSync(
  "node",
  ["scripts/dev-auth-link.mjs", "recovery", "admin@zimgroup.example"],
  { encoding: "utf8", shell: true },
)
  .trim()
  .split(/\s+/)
  .find((t) => t.startsWith("http"));

const browser = await chromium.launch({ headless: !HEADED });
const page = await browser.newPage();
let failed = 0;

const check = (label, ok, detail) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed++;
};

const read = async (url) => {
  await page.goto(APP + url, { waitUntil: "domcontentloaded" });
  return page.evaluate(() => ({
    rows: document.querySelectorAll("table tbody tr").length,
    pager:
      document
        .querySelector('nav[aria-label="Pagination"] p')
        ?.textContent?.trim() ?? "",
    heading: document.querySelector("h1")?.textContent?.trim() ?? "",
    emptyTitle:
      [...document.querySelectorAll("h2, h3")]
        .map((n) => n.textContent?.trim() ?? "")
        .find((t) => t.startsWith("No ")) ?? "",
  }));
};

try {
  // The confirm link redirects before the session cookie is set. Landing on a
  // real page first makes the session established rather than in flight —
  // without this the first read comes back with no rows and every assertion
  // downstream measures the wrong thing.
  await page.goto(link, { waitUntil: "domcontentloaded" });
  await page.goto(`${APP}/dashboard`, { waitUntil: "domcontentloaded" });

  console.log("\n# Employee directory pagination");

  const first = await read("/employees");

  // Every assertion below needs employees to page through. With none in the
  // system they would all fail, and five red lines that mean "there is no
  // data" are indistinguishable from five that mean "paging is broken".
  //
  // So say which it is, and still exit non-zero: paging has not been verified,
  // and a green run here would claim it had been. This resolves itself the
  // moment somebody adds staff.
  if (first.rows === 0) {
    console.log("");
    console.log("  NOT VERIFIED — the employee directory is empty.");
    console.log("  These checks need employees to page through. Nothing is");
    console.log("  broken and nothing has been proved.");
    console.log("");
    process.exit(1);
  }

  check("page 1 returns rows", first.rows > 0, `${first.rows} rows`);
  const total = Number(first.pager.match(/of (\d+)/)?.[1] ?? 0);
  check("page 1 reports a total", total > 0, first.pager);

  const beyond = await read("/employees?page=9999");
  check(
    "a page past the end shows the last real page, not an empty state",
    beyond.rows > 0,
    `${beyond.rows} rows, pager "${beyond.pager}"`,
  );
  check(
    "the clamped page still reports the true total",
    beyond.pager.includes(`of ${total}`),
    beyond.pager,
  );
  check(
    "the clamped page is the last one",
    beyond.pager.startsWith(`${total - beyond.rows + 1}–${total}`),
    beyond.pager,
  );

  // The clamp must not paper over a genuinely empty result.
  const none = await read("/employees?page=9999&q=zzzznomatch");
  check(
    "no matches still shows the empty state",
    none.rows === 0 && none.emptyTitle.startsWith("No "),
    none.emptyTitle || "(no empty state rendered)",
  );
} finally {
  await browser.close();
}

console.log(failed === 0 ? "\nall pagination checks passed" : `\n${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
