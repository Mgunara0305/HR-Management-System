/**
 * Record the narrated HR training video.
 *
 *   node scripts/generate-narration.mjs <dir>
 *   node scripts/reset-demo-flow.mjs
 *   node scripts/record-narrated-training.mjs <dir> <out-dir>
 *   node scripts/mux-narration.mjs <dir> <out-dir>
 *
 * Walks `lib/narration.mjs` scene by scene, holding each one for exactly as
 * long as its spoken line takes. It writes `timeline.json` recording the
 * moment each scene began, and the mux step lays each audio clip at that
 * offset — so the picture and the voice stay together without anybody editing
 * a timeline by hand.
 *
 * Pacing is driven by the audio rather than the other way round because the
 * alternative does not work: a video cut to guessed durations and then
 * narrated over will drift within two minutes, and every subsequent scene is
 * wrong.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

import { FURNITURE } from "./lib/video-furniture.mjs";
import { NARRATION } from "./lib/narration.mjs";
import { DEMO, nextStep, settle, switchCompany } from "./lib/demo-flow.mjs";

const NARR_DIR = process.argv[2];
const OUT = process.argv[3];
if (!NARR_DIR || !OUT) {
  console.error("usage: node scripts/record-narrated-training.mjs <narration-dir> <out-dir>");
  process.exit(1);
}

const APP = "http://localhost:3000";
const W = 1600;
const H = 900;
/**
 * Breathing room after each line so the next does not tread on it.
 *
 * 450, not 900. Across thirty-three scenes the longer gap was fifteen seconds
 * of silence in a video that has to come in under eight minutes, and it bought
 * nothing — the clips already end on a natural pause.
 */
const GAP_MS = 450;

const manifest = JSON.parse(readFileSync(join(NARR_DIR, "manifest.json"), "utf8"));
const durations = new Map(manifest.scenes.map((s) => [s.key, s.seconds * 1000]));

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

const timeline = [];
let started = 0;
let sceneNo = 0;

const wait = (ms) => page.waitForTimeout(ms);
const furnish = () => page.evaluate(FURNITURE).catch(() => {});
const now = () => Date.now() - started;

async function caption(text, sub = "") {
  await furnish();
  await page.evaluate(
    ([n, t, s, p]) => {
      window.__wt.say(n, t, s);
      window.__wt.progress(p);
    },
    [
      `${String(sceneNo).padStart(2, "0")} / ${NARRATION.length}`,
      text,
      sub,
      Math.round((sceneNo / NARRATION.length) * 100),
    ],
  );
}

async function go(path) {
  await page.goto(APP + path, { waitUntil: "domcontentloaded" });
  await settle(page);
  await furnish();
}

async function signInOffCamera(email) {
  const scratch = await context.newPage();
  await scratch.goto(authLink(email), { waitUntil: "domcontentloaded" });
  await scratch.waitForTimeout(700);
  await scratch.close();
}

async function typeInto(selector, value, delay = 22) {
  const el = page.locator(selector).first();
  if ((await el.count()) === 0) return;
  await el.scrollIntoViewIfNeeded().catch(() => {});
  await el.click().catch(() => {});
  await el.fill("");
  if (typeof el.pressSequentially === "function") {
    await el.pressSequentially(String(value), { delay }).catch(() => {});
  }
  if ((await el.inputValue().catch(() => "")) !== String(value)) await el.fill(String(value));
  await wait(250);
}

/** Select by contained text, by value — see record-hr-training.mjs. */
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
  if (value === null) throw new Error(`no option matching "${label}" in ${selector}`);
  await el.selectOption(value, { timeout: 5000 }).catch(() => {});
  await wait(400);
}

const DIALOGS = {
  branch: {
    trigger: /new branch/i,
    fields: { "input#name": DEMO.branch.name, "input#code": DEMO.branch.code },
  },
  department: {
    trigger: /new department/i,
    fields: {
      "input#name": DEMO.department.name,
      "input#code": DEMO.department.code,
      "select#branch_id": DEMO.branch.name,
    },
  },
  grade: {
    trigger: /new grade/i,
    fields: {
      "input#grade-name": DEMO.grade.name,
      "input#grade-code": DEMO.grade.code,
      "input#grade-level": DEMO.grade.level,
      "input#grade-currency": DEMO.grade.currency,
    },
  },
  position: {
    trigger: /new position/i,
    fields: {
      "input#position-title": DEMO.position.title,
      "input#position-code": DEMO.position.code,
      "select#position-department": DEMO.department.name,
      "select#position-grade": DEMO.grade.name,
    },
  },
};

async function runDialog(name) {
  const spec = DIALOGS[name];
  await page.getByRole("button", { name: spec.trigger }).first().click();
  await wait(650);
  for (const [selector, value] of Object.entries(spec.fields)) {
    const el = page.locator(`[role="dialog"] ${selector}`).first();
    if ((await el.count()) === 0) continue;
    const tag = await el.evaluate((e) => e.tagName.toLowerCase());
    if (tag === "select") {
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
        await el.pressSequentially(String(value), { delay: 25 }).catch(() => {});
      }
      if ((await el.inputValue().catch(() => "")) !== String(value)) await el.fill(String(value));
    }
    await wait(220);
  }
  await wait(350);
  await page
    .locator('[role="dialog"]')
    .getByRole("button", { name: /create|save|add/i })
    .first()
    .click();
  await page.locator('[role="dialog"]').waitFor({ state: "detached", timeout: 20_000 }).catch(() => {});
  await settle(page, 700);
  if ((await page.locator('[role="dialog"]').count()) > 0) {
    const why = await page.locator('[role="dialog"]').innerText().catch(() => "");
    throw new Error(
      `"${name}" dialog did not close — take spoiled.\n  ${why.replace(/\s+/g, " ").slice(0, 180)}\n  Run: node scripts/reset-demo-flow.mjs`,
    );
  }
  await furnish();
}

let draftId = null;

async function runWizard(stage) {
  if (stage === 1) {
    await go("/employees/new?draft=start&step=1");
    await typeInto("input#f-first_name", DEMO.employee.first);
    await typeInto("input#f-surname", DEMO.employee.surname);
    await typeInto("input#f-work_email", DEMO.employee.email, 14);
    await typeInto("input#f-phone", DEMO.employee.phone, 14);
  } else if (stage === 2) {
    await nextStep(page);
    await furnish();
    await choose("select#f-branch_id", DEMO.branch.name);
    await choose("select#f-department_id", DEMO.department.name);
    await choose("select#f-position_id", DEMO.position.title);
    await choose("select#f-job_grade_id", DEMO.grade.name);
    await typeInto("input#f-job_title", DEMO.position.title, 18);
    await typeInto("input#f-start_date", "2026-09-01", 20);
  } else if (stage === 345) {
    await nextStep(page);
    await furnish();
    draftId = new URL(page.url()).searchParams.get("draft");
    if (!draftId || !/^[0-9a-f-]{36}$/i.test(draftId)) {
      throw new Error(`lost the draft: ${page.url()} — take spoiled, reset and retry.`);
    }
  } else if (stage === 6) {
    await go(`/employees/new?draft=${draftId}&step=6`);
  } else if (stage === "finalise") {
    await page.getByRole("button", { name: /^finalise employee$/i }).click();
    await wait(1500);
    await furnish();
  } else if (stage === "profile") {
    await page
      .locator('[role="dialog"]')
      .getByRole("button", { name: /confirm & finalise/i })
      .first()
      .click();
    await page.waitForURL(/\/employees\/[0-9a-f-]{36}/, { timeout: 30_000 }).catch(() => {});
    await settle(page, 1000);
    await furnish();
  }
}

try {
  await page.goto(`${APP}/login`, { waitUntil: "domcontentloaded" });
  await furnish();
  started = Date.now();

  for (const scene of NARRATION) {
    sceneNo++;
    const hold = durations.get(scene.key) ?? 6000;

    // Do whatever the scene needs *before* logging its start, so the voice
    // begins when the screen is already showing what it describes.
    if (scene.route) await go(scene.route);
    if (scene.switchTo) await switchCompany(page, DEMO.company);
    if (scene.dialog) await runDialog(scene.dialog);
    if (scene.wizard !== undefined) await runWizard(scene.wizard);
    await furnish();

    if (scene.kind === "card") {
      await page.evaluate(
        ([title, items]) => window.__wt.card("Ensign Holdings", title, "", items),
        [
          scene.key === "intro" ? "Getting started with IHRMS" : "Before you start",
          scene.key === "intro"
            ? [
                "Every module, in the order you will use it",
                "Your login details are sent to you separately",
                "Never share them, or enter them on a page you did not open",
              ]
            : [
                "Login details arrive separately — never share them",
                "Payroll cannot be approved or paid until the tax tables are authorised",
                "Add people with New employee, or in bulk with Imports",
                "Everything you change is recorded in the audit log, permanently",
              ],
        ],
      );
    } else {
      await caption(scene.caption ?? "");
    }

    timeline.push({ key: scene.key, startMs: now(), holdMs: hold });
    if (scene.openSwitcher) {
      await page.getByRole("button", { name: /switch company/i }).click();
      await wait(Math.max(1000, hold - 1200));
      await page.keyboard.press("Escape").catch(() => {});
      await wait(1200);
    } else if (scene.ring) {
      await page.evaluate((s) => window.__wt.ring(s), scene.ring).catch(() => {});
      await wait(Math.min(hold, 4000));
      await page.evaluate(() => window.__wt.unring()).catch(() => {});
      await wait(Math.max(0, hold - 4000));
    } else if (scene.scroll) {
      await wait(Math.round(hold * 0.45));
      await page.evaluate((d) => window.scrollBy({ top: d, behavior: "smooth" }), scene.scroll);
      await wait(Math.round(hold * 0.55));
    } else {
      await wait(hold);
    }

    if (scene.kind === "card") await page.evaluate(() => window.__wt.uncard()).catch(() => {});
    await wait(GAP_MS);

    // The first scene is the sign-in; the session is established behind it.
    if (scene.key === "signin") await signInOffCamera("admin@zimgroup.example");
  }
} finally {
  const video = page.video();
  await context.close();
  const raw = video ? await video.path() : null;
  await browser.close();

  if (raw && existsSync(raw)) {
    const webm = join(OUT, "training.webm");
    renameSync(raw, webm);
    for (const f of readdirSync(OUT)) {
      if (f.endsWith(".webm") && f !== "training.webm") rmSync(join(OUT, f), { force: true });
    }
    writeFileSync(join(OUT, "timeline.json"), JSON.stringify({ scenes: timeline }, null, 1), "utf8");
    console.log(`\n${timeline.length} scenes recorded`);
    console.log(`video:    ${webm}`);
    console.log(`timeline: ${join(OUT, "timeline.json")}`);
  } else {
    console.error("no video was produced");
    process.exitCode = 1;
  }
}
