/**
 * Browser hydration verification (R-030).
 *
 * Loads the real application in a real Chromium, as eight different roles, and
 * checks that React actually attaches to the markup the server sent. Every
 * other harness in this project talks HTTP and reads the response body — which
 * proves the server renders the right rows and proves nothing at all about
 * whether the page works once it reaches a browser.
 *
 * What "hydrated" means here is not a guess. React attaches a `__reactFiber$`
 * property to every host node it owns, so the presence of that key on a node
 * inside the page content is direct evidence that the client took ownership of
 * it. A page can look perfect and be entirely inert; this is how you tell.
 *
 * Sessions are established through the project's own dev auth-link flow
 * (`scripts/dev-auth-link.mjs`), which mints a one-time /auth/confirm URL. No
 * password is typed into anything.
 *
 * A note on why this exists rather than using the in-app browser pane: that
 * pane reports `document.visibilityState === 'hidden'` and never fires
 * `requestAnimationFrame`, so React hydrates the layout and defers the page
 * body indefinitely. Every page looks half-broken and none of them are. A real
 * headless browser has a visible document and does not have that problem.
 *
 *   node scripts/verify-hydration.mjs
 *   node scripts/verify-hydration.mjs --headed     # watch it
 */
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const APP = "http://localhost:3000";
const HEADED = process.argv.includes("--headed");

/**
 * Eight roles, each with the pages that are actually theirs. Testing every role
 * against the same three pages would mostly measure the shell.
 */
const ROLES = [
  {
    email: "admin@zimgroup.example",
    label: "System Super Administrator",
    pages: ["/dashboard", "/employees", "/reports/headcount", "/settings"],
  },
  {
    email: "grouphr@zimgroup.example",
    label: "Group HR Administrator",
    pages: ["/dashboard", "/employees", "/recruitment/retention", "/reports"],
  },
  {
    email: "hr.acacia@zimgroup.example",
    label: "Company HR Manager",
    pages: ["/dashboard", "/employees", "/leave/admin", "/relations/discipline"],
  },
  {
    email: "payroll@zimgroup.example",
    label: "Payroll Manager",
    pages: ["/dashboard", "/payroll", "/payroll/configuration"],
  },
  {
    email: "manager@zimgroup.example",
    label: "Line Manager",
    pages: ["/dashboard", "/my/team", "/approvals", "/leave"],
  },
  {
    email: "employee@zimgroup.example",
    label: "Employee",
    pages: ["/dashboard", "/leave", "/my/profile", "/my/payslips"],
  },
  {
    email: "auditor@zimgroup.example",
    label: "Auditor",
    pages: ["/dashboard", "/reports", "/admin/audit"],
  },
  {
    email: "itadmin@zimgroup.example",
    label: "IT Administrator",
    pages: ["/dashboard", "/admin/users", "/notifications"],
  },
];

let passed = 0;
let failed = 0;
const findings = [];

const check = (name, ok, detail = "") => {
  if (ok) {
    passed += 1;
    console.log(`  ok    ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
    findings.push({ name, detail });
  }
};

function authLink(email) {
  const out = execFileSync(
    process.execPath,
    ["scripts/dev-auth-link.mjs", "recovery", email],
    { encoding: "utf8" },
  );
  return out.trim().split("\n").pop().trim();
}

/**
 * Runs inside the page. Counts React-owned nodes, and separates the app shell
 * from the page body — the distinction that matters, because a layout can
 * hydrate perfectly while the content below it stays inert.
 */
const PROBE = () => {
  const owned = (el) =>
    !!el &&
    Object.keys(el).some(
      (k) => k.startsWith("__reactFiber$") || k.startsWith("__reactProps$"),
    );
  const all = [...document.querySelectorAll("*")];
  const main = document.querySelector("main") ?? document.body;
  const inMain = [...main.querySelectorAll("*")];
  return {
    url: location.pathname,
    title: document.title,
    hidden: document.hidden,
    totalNodes: all.length,
    hydratedNodes: all.filter(owned).length,
    mainNodes: inMain.length,
    mainHydrated: inMain.filter(owned).length,
    shellHydrated: owned(document.querySelector('a[href="/dashboard"]')),
    interactive: document.querySelectorAll("button, input, select, textarea").length,
    interactiveHydrated: [
      ...document.querySelectorAll("button, input, select, textarea"),
    ].filter(owned).length,
  };
};

const browser = await chromium.launch({ headless: !HEADED });

try {
  for (const role of ROLES) {
    console.log(`\n# ${role.label}`);

    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    // `networkidle` on the dashboard waits out every round trip to a remote
    // Supabase instance through the session pooler, and Playwright's 30s
    // default is not enough for that under load. Timing out here aborts the
    // whole role before a single check runs, which looks like a hydration
    // failure and is not one.
    context.setDefaultNavigationTimeout(90_000);
    const page = await context.newPage();

    // Console errors and page exceptions, collected across every navigation.
    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    // The URL matters more than the message. A bare "#418" says a hydration
    // mismatch happened somewhere across a dozen navigations for one role,
    // which is most of a day of bisecting to narrow down.
    page.on("pageerror", (e) =>
      pageErrors.push(
        `${new URL(page.url()).pathname} — ${String(e.message ?? e)}`,
      ),
    );
    page.on("requestfailed", (r) => {
      const url = r.url();
      const err = r.failure()?.errorText ?? "";
      // Next prefetches every visible link as an `_rsc` request and cancels
      // the in-flight ones the moment you navigate. An aborted prefetch is the
      // router working, not a broken request, and counting it fails every page
      // that has a sidebar.
      if (url.includes("_rsc=") && err.includes("ERR_ABORTED")) return;
      failedRequests.push(`${r.method()} ${url} ${err}`);
    });

    try {
      await page.goto(authLink(role.email), { waitUntil: "domcontentloaded" });
      await page.goto(`${APP}/dashboard`, { waitUntil: "networkidle" });
      const signedIn = !page.url().includes("/login");
      check(`${role.label} signs in`, signedIn, page.url());
      if (!signedIn) {
        await context.close();
        continue;
      }

      for (const path of role.pages) {
        const response = await page.goto(APP + path, { waitUntil: "networkidle" });

        // Asserted before anything else, because a 404 page hydrates perfectly
        // well. Without this the hydration checks below pass against a
        // not-found page and report success for a route that does not exist —
        // which is exactly what happened with /audit, whose real path is
        // /admin/audit.
        const status = response?.status() ?? 0;
        check(
          `${path.padEnd(26)} exists`,
          status === 200,
          `HTTP ${status}`,
        );
        if (status !== 200) continue;

        // React hydrates asynchronously; wait for it rather than sampling once.
        await page
          .waitForFunction(
            () =>
              [...document.querySelectorAll("button, a, input")].some((el) =>
                Object.keys(el).some((k) => k.startsWith("__reactFiber$")),
              ),
            { timeout: 15_000 },
          )
          .catch(() => {});

        const r = await page.evaluate(PROBE);
        const label = `${path.padEnd(26)}`;

        check(
          `${label} hydrates`,
          r.hydratedNodes > 0 && r.shellHydrated,
          `${r.hydratedNodes}/${r.totalNodes} nodes`,
        );
        check(
          `${label} page body hydrates`,
          r.mainNodes === 0 || r.mainHydrated > 0,
          `${r.mainHydrated}/${r.mainNodes} nodes under <main>`,
        );
        check(
          `${label} controls are live`,
          r.interactive === 0 || r.interactiveHydrated === r.interactive,
          `${r.interactiveHydrated}/${r.interactive} interactive elements`,
        );
      }

      // Hydration mismatches surface as console errors, and React names them.
      const mismatch = consoleErrors.filter((t) =>
        /hydrat|did not match|Text content does not match/i.test(t),
      );
      check(
        `${role.label} no hydration mismatch`,
        mismatch.length === 0,
        mismatch.slice(0, 2).join(" | "),
      );
      check(
        `${role.label} no uncaught client exception`,
        pageErrors.length === 0,
        pageErrors.slice(0, 2).join(" | "),
      );
      check(
        `${role.label} no failed requests`,
        failedRequests.length === 0,
        failedRequests.slice(0, 2).join(" | "),
      );
      // Reported but not failed: an app can log an error legitimately.
      const other = consoleErrors.filter((t) => !mismatch.includes(t));
      if (other.length) {
        console.log(`  note  ${other.length} other console error(s): ${other[0].slice(0, 120)}`);
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

console.log(`\n# ${passed} passed, ${failed} failed`);
if (findings.length) {
  console.log("\nFailures:");
  for (const f of findings) console.log(`  - ${f.name}: ${f.detail}`);
}
process.exit(failed === 0 ? 0 : 1);
