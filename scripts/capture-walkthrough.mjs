/**
 * Capture real screens for the system walkthrough.
 *
 *   node scripts/capture-walkthrough.mjs
 *
 * Screenshots of the running application, signed in as each role, so the
 * walkthrough shows what the system actually renders rather than a mock-up.
 *
 * **Every screen here is structural.** No payslip amounts, no grievance or
 * disciplinary detail, no medical records, no bank details — those screens
 * exist and are deliberately not captured, because a walkthrough is something
 * you hand to people and the data behind those pages is the data this project
 * is most careful about. The development database is fictional throughout, and
 * that is a reason to be relaxed about names, not a reason to be relaxed about
 * categories.
 *
 * Each shot asserts the URL it landed on before saving. A dev auth link is
 * single-use and the login page renders perfectly happily, so a capture run
 * that silently photographs `/login` fourteen times is a real failure mode —
 * it has already happened twice in this project.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const APP = "http://localhost:3000";
const OUT = process.argv[2] ?? "walkthrough-shots";
mkdirSync(OUT, { recursive: true });

/** role → the screens worth showing from it */
const PLAN = [
  {
    email: "admin@zimgroup.example",
    label: "administrator",
    shots: [
      ["dashboard", "/dashboard", "Dashboard"],
      ["employees", "/employees", "Employee directory"],
      ["org-chart", "/employees/org-chart", "Organisation chart"],
      ["admin-users", "/admin/users", "Users and roles"],
      ["audit", "/admin/audit", "Audit log"],
      ["settings", "/settings", "System settings"],
      ["reports", "/reports", "Reports"],
    ],
  },
  {
    email: "hr.acacia@zimgroup.example",
    label: "hr",
    shots: [
      ["approvals", "/approvals", "Approvals queue"],
      ["attendance-admin", "/attendance/admin", "Attendance administration"],
      ["leave-admin", "/leave/admin", "Leave administration"],
      ["recruitment", "/recruitment", "Recruitment"],
    ],
  },
  {
    email: "payroll@zimgroup.example",
    label: "payroll",
    shots: [["payroll-runs", "/payroll", "Payroll runs"]],
  },
  {
    email: "employee@zimgroup.example",
    label: "employee",
    shots: [
      ["self-dashboard", "/dashboard", "Self-service dashboard"],
      ["my-leave", "/leave", "My leave"],
      ["my-attendance", "/attendance", "My attendance"],
    ],
  },
];

const browser = await chromium.launch();
const captured = [];
let failures = 0;

try {
  for (const role of PLAN) {
    const link = execFileSync(
      "node",
      ["scripts/dev-auth-link.mjs", "recovery", role.email],
      { encoding: "utf8", shell: true },
    )
      .trim()
      .split(/\s+/)
      .find((t) => t.startsWith("http"));

    const context = await browser.newContext({
      viewport: { width: 1600, height: 1000 },
      deviceScaleFactor: 1,
    });
    context.setDefaultNavigationTimeout(120_000);
    const page = await context.newPage();
    await page.goto(link, { waitUntil: "domcontentloaded" });

    for (const [slug, path, title] of role.shots) {
      await page.goto(APP + path, { waitUntil: "domcontentloaded" });
      // The streamed skeleton is not the page. Waiting on `domcontentloaded`
      // alone photographs it.
      await page
        .waitForSelector('[aria-busy="true"]', { state: "detached", timeout: 25_000 })
        .catch(() => {});
      await page.waitForTimeout(1800);

      // Two separate checks, because they catch different failures.
      //
      // The pathname catches a redirect to the sign-in page. It does *not*
      // catch a 404: Next renders not-found at the URL you asked for, so four
      // wrong guesses at route names passed the pathname assertion and saved
      // four byte-identical pictures of "Page not found".
      const state = await page.evaluate(() => ({
        path: location.pathname,
        notFound: /page not found/i.test(document.body.innerText.slice(0, 400)),
      }));
      if (state.path !== path) {
        console.log(`  FAIL  ${role.label}/${slug} — asked ${path}, landed ${state.path}`);
        failures++;
        continue;
      }
      if (state.notFound) {
        console.log(`  FAIL  ${role.label}/${slug} — ${path} renders 404`);
        failures++;
        continue;
      }

      const file = `${OUT}/${role.label}-${slug}.png`;
      await page.screenshot({ path: file });
      captured.push({ role: role.label, slug, path, title, file });
      console.log(`  ok    ${role.label}/${slug}`);
    }

    // Mobile, from the role that has the richest self-service view.
    if (role.label === "employee") {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${APP}/dashboard`, { waitUntil: "domcontentloaded" });
      await page
        .waitForSelector('[aria-busy="true"]', { state: "detached", timeout: 25_000 })
        .catch(() => {});
      await page.waitForTimeout(1800);
      if ((await page.evaluate(() => location.pathname)) === "/dashboard") {
        const file = `${OUT}/employee-mobile.png`;
        await page.screenshot({ path: file });
        captured.push({
          role: "employee",
          slug: "mobile",
          path: "/dashboard",
          title: "The same dashboard at 390px",
          file,
        });
        console.log("  ok    employee/mobile");
      } else {
        failures++;
        console.log("  FAIL  employee/mobile");
      }
    }

    await context.close();
  }

  // The sign-in screen needs no session.
  const anon = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await anon.newPage();
  await page.goto(`${APP}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/public-login.png` });
  captured.push({
    role: "public",
    slug: "login",
    path: "/login",
    title: "Sign in",
    file: `${OUT}/public-login.png`,
  });
  console.log("  ok    public/login");
  await anon.close();
} finally {
  await browser.close();
}

console.log(`\n${captured.length} captured, ${failures} failed`);
console.log(JSON.stringify(captured, null, 1));
process.exitCode = failures === 0 ? 0 : 1;
