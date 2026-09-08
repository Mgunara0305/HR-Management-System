/**
 * Record the HR training video.
 *
 *   node scripts/reset-demo-flow.mjs        # undo the previous take first
 *   node scripts/record-hr-training.mjs <out-dir> --mp4
 *
 * Unlike `record-walkthrough.mjs`, which tours the system, this one **does the
 * work on camera**: it creates a branch, a department, a grade and a position,
 * then registers an employee through all six steps of the wizard. Every form
 * submission in the video is a real one against a real database.
 *
 * That is the point. A training video that only points at screens teaches
 * somebody where the buttons are; this one shows the order the work has to
 * happen in, which is the part that actually trips people up — you cannot add
 * an employee until the company has a department and a position to put them in.
 *
 * ## Two things deliberately absent
 *
 * **No credentials.** Not typed, not shown, not read aloud. The sign-in scene
 * films the empty form only. Login details go to the person separately, by
 * whoever is authorised to send them.
 *
 * **No sensitive screens.** Grievances, disciplinary cases, medical records and
 * bank details are not filmed. They exist and HR will use them; a video is the
 * most forwardable artefact there is, and those are the categories this project
 * is most careful about.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

import { FURNITURE } from "./lib/video-furniture.mjs";
import { DEMO, nextStep, settle, switchCompany } from "./lib/demo-flow.mjs";

const APP = "http://localhost:3000";
const OUT = process.argv[2] ?? "hr-training-video";
const WANT_MP4 = process.argv.includes("--mp4");
const W = 1600;
const H = 900;
const TOTAL = 22;

mkdirSync(OUT, { recursive: true });

const authLink = (email) =>
  execFileSync("node", ["scripts/dev-auth-link.mjs", "recovery", email], {
    encoding: "utf8",
    shell: true,
  })
    .trim()
    .split(/\s+/)
    .find((t) => t.startsWith("http"));

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: W, height: H },
  recordVideo: { dir: OUT, size: { width: W, height: H } },
  deviceScaleFactor: 1,
});
context.setDefaultNavigationTimeout(120_000);
const page = await context.newPage();

let sceneNo = 0;
const wait = (ms) => page.waitForTimeout(ms);
const furnish = () => page.evaluate(FURNITURE).catch(() => {});

async function say(title, sub) {
  sceneNo++;
  await furnish();
  await page.evaluate(
    ([n, t, s, p]) => {
      window.__wt.say(n, t, s);
      window.__wt.progress(p);
    },
    [
      `${String(sceneNo).padStart(2, "0")} / ${TOTAL}`,
      title,
      sub,
      Math.round((sceneNo / TOTAL) * 100),
    ],
  );
}

async function ring(selector, hold = 2400) {
  const found = await page.evaluate((s) => window.__wt.ring(s), selector).catch(() => false);
  if (found) {
    await wait(hold);
    await page.evaluate(() => window.__wt.unring()).catch(() => {});
    await wait(350);
  }
}

async function go(path) {
  await page.goto(APP + path, { waitUntil: "domcontentloaded" });
  await settle(page);
  await furnish();
}

/** Sign in on a page the camera never sees, so no credential screen is filmed. */
async function signInOffCamera(email) {
  const scratch = await context.newPage();
  await scratch.goto(authLink(email), { waitUntil: "domcontentloaded" });
  await scratch.waitForTimeout(700);
  await scratch.close();
}

/**
 * Type into a field slowly enough to read, then check it actually landed.
 *
 * `locator.type()` is deprecated and did nothing at all on these
 * React-controlled inputs — a whole take filled four fields, submitted, and sat
 * on step 1 with "Please fill out this field" because every box was still
 * empty. `pressSequentially` is the replacement and keeps the typing visible;
 * `fill` is the fallback that always works, and reading the value back is what
 * turns "it silently did nothing" into a caught error.
 */
async function typeInto(selector, value, delay = 45) {
  const el = page.locator(selector).first();
  if ((await el.count()) === 0) return;
  await el.scrollIntoViewIfNeeded().catch(() => {});
  await el.click().catch(() => {});
  await el.fill("");

  if (typeof el.pressSequentially === "function") {
    await el.pressSequentially(String(value), { delay }).catch(() => {});
  }
  if ((await el.inputValue().catch(() => "")) !== String(value)) {
    await el.fill(String(value));
  }
  await wait(350);
}

/**
 * Pick the option whose text *contains* the label, by value.
 *
 * `selectOption({ label })` is an exact match, and these menus render
 * "Sales (SALES)" and "Grade C (GC)". Asking for "Sales" therefore matched
 * nothing and Playwright waited its full 30-second timeout before the fallback
 * — twice in one scene. On camera that is half a minute of a frozen-looking
 * form, which teaches the viewer that the system hangs.
 */
async function choose(selector, label) {
  const el = page.locator(selector).first();
  if ((await el.count()) === 0) return;
  await el.scrollIntoViewIfNeeded().catch(() => {});

  const value = await el.evaluate((sel, wanted) => {
    const opt =
      [...sel.options].find((o) => o.text.trim() === wanted) ??
      [...sel.options].find((o) => o.text.toLowerCase().includes(wanted.toLowerCase()));
    return opt ? opt.value : null;
  }, label);

  if (value !== null) {
    await el.selectOption(value, { timeout: 5000 }).catch(() => {});
  } else {
    // Nothing matched. Say so rather than silently picking the first option,
    // which would put the employee in the wrong department on camera.
    throw new Error(`no option matching "${label}" in ${selector}`);
  }
  await wait(600);
}

try {
  // ------------------------------------------------------------- opening --
  await page.goto(`${APP}/login`, { waitUntil: "domcontentloaded" });
  await furnish();
  await page.evaluate(() =>
    window.__wt.card(
      "Ensign Holdings",
      "Getting started with IHRMS",
      "How to set up a company and register your first employee. Everything in this video is done in the real system — nothing is a mock-up.",
      [
        "Your sign-in details are sent to you separately",
        "Never share them, and never enter them on a page you did not open yourself",
        "The data shown here is a demonstration",
      ],
    ),
  );
  await wait(8000);
  await page.evaluate(() => window.__wt.uncard());
  await wait(900);

  await say(
    "Signing in",
    "Your work email and the password sent to you separately. There is no sign-up — HR accounts are created for you.",
  );
  await wait(5000);

  // --------------------------------------------------------------- shell --
  await signInOffCamera("admin@zimgroup.example");
  await go("/dashboard");

  await say(
    "The company switcher",
    "This is the most important control on the screen. It decides which company everything below is about.",
  );
  await ring('[aria-label="Switch company"]', 3000);
  await wait(1200);

  await say(
    "Ensign Holdings shows the whole group",
    "Pick a subsidiary and you see only that business. Pick a parent and you see everything beneath it.",
  );
  await page.getByRole("button", { name: /switch company/i }).click();
  await wait(3200);
  await page.keyboard.press("Escape");
  await wait(700);

  await say(
    "Switch to the company you are working in",
    `Everything from here — people, leave, attendance — belongs to ${DEMO.company}.`,
  );
  await switchCompany(page, DEMO.company);
  await furnish();
  await wait(2200);

  // ----------------------------------------------------- before employees --
  await say(
    "Before you can add anybody",
    "A new company is empty. It needs a branch, a department, a grade and a position first — an employee has to be put somewhere.",
  );
  await wait(5200);

  await go("/organisation/branches");
  await say("Step 1 — create a branch", "A branch is a place the company operates from.");
  await wait(2200);
  await fillDialogOnCamera(/new branch/i, {
    "input#name": DEMO.branch.name,
    "input#code": DEMO.branch.code,
  });

  await go("/organisation/departments");
  await say("Step 2 — create a department", "A functional unit — Sales, Finance, Operations.");
  await wait(2000);
  await fillDialogOnCamera(/new department/i, {
    "input#name": DEMO.department.name,
    "input#code": DEMO.department.code,
    "select#branch_id": DEMO.branch.name,
  });

  await go("/organisation/grades");
  await say(
    "Step 3 — create a grade",
    "Grades rank posts and carry the salary band and leave entitlement.",
  );
  await wait(2000);
  await fillDialogOnCamera(/new grade/i, {
    "input#grade-name": DEMO.grade.name,
    "input#grade-code": DEMO.grade.code,
    "input#grade-level": DEMO.grade.level,
    "input#grade-currency": DEMO.grade.currency,
  });

  await go("/organisation/positions");
  await say(
    "Step 4 — create a position",
    "A post in the structure. Employees are appointed to positions, which is how the org chart draws itself.",
  );
  await wait(2000);
  await fillDialogOnCamera(/new position/i, {
    "input#position-title": DEMO.position.title,
    "input#position-code": DEMO.position.code,
    "select#position-department": DEMO.department.name,
    "select#position-grade": DEMO.grade.name,
  });

  // ------------------------------------------------------ add an employee --
  await go("/employees");
  await say(
    "Now you can add people",
    "The directory is empty until you do. The New employee button starts a six-step registration.",
  );
  await ring("a[href='/employees/new'], a[href*='/employees/new']", 2600);
  await wait(1400);

  await go("/employees/new?draft=start&step=1");
  await say(
    "Registration — 1 of 6: personal details",
    "Only the first name and surname are required. You can stop after any step and come back to the draft later.",
  );
  await wait(2200);
  await typeInto("input#f-first_name", DEMO.employee.first);
  await typeInto("input#f-surname", DEMO.employee.surname);
  await typeInto("input#f-work_email", DEMO.employee.email, 25);
  await typeInto("input#f-phone", DEMO.employee.phone, 25);
  await wait(1200);
  await nextStep(page);
  await furnish();

  await say(
    "2 of 6: where they work and on what terms",
    "The branch, department, position and grade you created a moment ago. This is why the setup comes first.",
  );
  await wait(2400);
  await choose("select#f-branch_id", DEMO.branch.name);
  await choose("select#f-department_id", DEMO.department.name);
  await choose("select#f-position_id", DEMO.position.title);
  await choose("select#f-job_grade_id", DEMO.grade.name);
  await typeInto("input#f-job_title", DEMO.position.title, 30);
  await typeInto("input#f-start_date", "2026-09-01", 40);
  await wait(1400);
  const step3 = await nextStep(page);
  await furnish();

  if (step3 === 3) {
    await say(
      "3, 4 and 5: qualifications, family and documents",
      "All optional. Add them now or later from the employee's profile — the registration does not wait for them.",
    );
    await wait(4200);
  }

  // Read the draft id from wherever the wizard currently is, and check it is
  // real. `?draft=start` is replaced with the new employee's id once step 1
  // saves; taking the value without checking sent one take to
  // `?draft=null&step=6`, which renders a "draft not found" page with no
  // Finalise button and failed thirty seconds later pointing at the button
  // rather than at the id.
  const draftId = new URL(page.url()).searchParams.get("draft");
  if (!draftId || !/^[0-9a-f-]{36}$/i.test(draftId)) {
    throw new Error(
      `lost the draft: url is ${page.url()}. The take is spoiled; reset and retry.`,
    );
  }
  await go(`/employees/new?draft=${draftId}&step=6`);
  await say(
    "6 of 6: review and confirm",
    "Everything you entered, in one place, before it becomes a live employee record.",
  );
  await wait(3000);
  await page.evaluate(() => window.scrollBy({ top: 400, behavior: "smooth" }));
  await wait(2200);

  await say(
    "Finalise",
    "This allocates the employee number, activates the record and opens their employment history.",
  );
  await ring("main button", 2400);
  await page.getByRole("button", { name: /^finalise employee$/i }).click();
  await wait(1800);
  await furnish();

  await say(
    "It asks you to confirm",
    "Because finalising is not a draft save — from here the person is a live employee with a number.",
  );
  await wait(3400);
  await page
    .locator('[role="dialog"]')
    .getByRole("button", { name: /confirm & finalise/i })
    .first()
    .click();
  await page.waitForURL(/\/employees\/[0-9a-f-]{36}/, { timeout: 30_000 }).catch(() => {});
  await settle(page, 1200);
  await furnish();

  await say(
    "Registered",
    "An employee number is allocated and the record is live. This is their profile — everything else hangs off it.",
  );
  await wait(4200);
  await page.evaluate(() => window.scrollBy({ top: 380, behavior: "smooth" }));
  await wait(2600);

  await go("/employees");
  await say(
    "And there they are in the directory",
    "The org chart, leave and attendance all now know about this person.",
  );
  await wait(4000);

  await go("/employees/org-chart");
  await say("The org chart draws itself", "From the position you appointed them to. There is no separate chart to maintain.");
  await wait(4000);

  // -------------------------------------------------------- the day job --
  await go("/approvals");
  await say(
    "The approvals queue",
    "Leave requests, attendance corrections and change requests waiting on you — all in one place.",
  );
  await wait(4000);

  await go("/leave/admin");
  await say(
    "Leave administration",
    "Leave types, entitlements per grade and the working calendar. Balances accrue automatically against these rules.",
  );
  await wait(4200);

  await go("/attendance/admin");
  await say(
    "Attendance administration",
    "The whole company for one day. Absences are detected overnight, so you start from a list rather than a blank page.",
  );
  await wait(4200);

  await go("/reports");
  await say(
    "Reports",
    "Every report runs as you, so it can only ever contain rows you are allowed to see.",
  );
  await wait(4000);

  await go("/admin/users");
  await say(
    "Giving somebody access",
    "Create the account, give it a role, scope it to a company. The role decides what they can do; the scope decides which companies they see.",
  );
  await wait(4600);

  await go("/admin/audit");
  await say(
    "The audit log",
    "Every sensitive change, permanently. It cannot be edited or deleted — not by you, not by IT, not by anybody.",
  );
  await wait(4400);

  await go("/settings");
  await say(
    "Settings",
    "Statutory rates and policy values live here with the date they take effect. Never in code, so they can be corrected when the law changes.",
  );
  await wait(4400);

  // --------------------------------------------------------------- close --
  await page.evaluate(() => window.__wt.hide());
  await wait(600);
  await page.evaluate(() =>
    window.__wt.card(
      "Before you start",
      "Four things to remember",
      "",
      [
        "Your login details arrive separately — never share them, and never enter them on a page you did not open yourself",
        "Payroll cannot be approved or paid yet: the 2026 statutory rates have not been authorised",
        "Add people through New employee, or in bulk through Imports",
        "Anything you change is recorded in the audit log, permanently",
      ],
    ),
  );
  await wait(11000);
} finally {
  const video = page.video();
  await context.close();
  const raw = video ? await video.path() : null;
  await browser.close();

  if (raw && existsSync(raw)) {
    const webm = join(OUT, "ihrms-hr-training.webm");
    renameSync(raw, webm);
    for (const f of readdirSync(OUT)) {
      if (f.endsWith(".webm") && f !== "ihrms-hr-training.webm") {
        rmSync(join(OUT, f), { force: true });
      }
    }
    console.log(`\n${sceneNo} scenes recorded`);
    console.log(`webm: ${webm}`);

    if (WANT_MP4) {
      const mp4 = join(OUT, "ihrms-hr-training.mp4");
      try {
        execFileSync(
          "ffmpeg",
          ["-y", "-i", webm, "-c:v", "libx264", "-preset", "slow", "-crf", "23",
           "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4],
          { stdio: ["ignore", "ignore", "pipe"] },
        );
        console.log(`mp4:  ${mp4}`);
      } catch (err) {
        console.error("ffmpeg failed:", String(err.stderr ?? err).slice(-300));
      }
    }
  } else {
    console.error("no video was produced");
    process.exitCode = 1;
  }
}

/** Open a dialog, fill it visibly, submit — with the camera running. */
async function fillDialogOnCamera(trigger, values) {
  await page.getByRole("button", { name: trigger }).first().click();
  await wait(1100);
  for (const [selector, value] of Object.entries(values)) {
    const el = page.locator(`[role="dialog"] ${selector}`).first();
    if ((await el.count()) === 0) continue;
    const tag = await el.evaluate((e) => e.tagName.toLowerCase());
    if (tag === "select") {
      // Match on contained text, not an exact label — see `choose` above.
      const v = await el.evaluate((sel, wanted) => {
        const opt =
          [...sel.options].find((o) => o.text.trim() === wanted) ??
          [...sel.options].find((o) => o.text.toLowerCase().includes(wanted.toLowerCase()));
        return opt ? opt.value : null;
      }, String(value));
      if (v !== null) await el.selectOption(v, { timeout: 5000 }).catch(() => {});
    } else {
      await el.click().catch(() => {});
      await el.fill("");
      if (typeof el.pressSequentially === "function") {
        await el.pressSequentially(String(value), { delay: 55 }).catch(() => {});
      }
      if ((await el.inputValue().catch(() => "")) !== String(value)) {
        await el.fill(String(value));
      }
    }
    await wait(450);
  }
  await wait(700);
  await page.locator('[role="dialog"]').getByRole("button", { name: /create|save|add/i }).first().click();
  await page.locator('[role="dialog"]').waitFor({ state: "detached", timeout: 20_000 }).catch(() => {});
  await settle(page, 900);

  // Stop rather than film a failure.
  //
  // The first two takes were recorded over data a previous take had left
  // behind, so every dialog answered "already exists" and the video showed
  // four validation errors and an employee that never finalised — and nothing
  // in the run said so. A recorder that carries on through a failed submit
  // produces a training video that teaches the wrong thing.
  if ((await page.locator('[role="dialog"]').count()) > 0) {
    const why = await page.locator('[role="dialog"]').innerText().catch(() => "");
    throw new Error(
      `dialog did not close — the take is spoiled.\n  ${why.replace(/\s+/g, " ").slice(0, 200)}\n` +
        `  Run: node scripts/reset-demo-flow.mjs`,
    );
  }
  await furnish();
  await wait(1400);
}
