/**
 * Record a screen-capture walkthrough of the running system.
 *
 *   node scripts/record-walkthrough.mjs <out-dir>
 *
 * Drives the real application in a real browser and records it. Output is a
 * WebM from Playwright; `--mp4` re-encodes with ffmpeg if it is on the PATH,
 * because WebM will not open in PowerPoint or WhatsApp and this is the kind of
 * thing people put in a deck.
 *
 * There is no audio. Captions are burned into the frame instead, which also
 * means the video needs no separate script to be understood, and cannot be
 * shown without the closing card about what is not production ready.
 *
 * **Screens deliberately not filmed:** grievance, disciplinary, medical and
 * bank detail. They exist. A video is the most forwardable artefact there is,
 * and those are the categories this project is most careful about. The data
 * throughout is fictional development data.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const APP = "http://localhost:3000";
const OUT = process.argv[2] ?? "walkthrough-video";
const WANT_MP4 = process.argv.includes("--mp4");
const W = 1600;
const H = 900;

mkdirSync(OUT, { recursive: true });

const authLink = (email) =>
  execFileSync("node", ["scripts/dev-auth-link.mjs", "recovery", email], {
    encoding: "utf8",
    shell: true,
  })
    .trim()
    .split(/\s+/)
    .find((t) => t.startsWith("http"));

// ---------------------------------------------------------------------------
// On-screen furniture, injected into whatever page is loaded.
// ---------------------------------------------------------------------------
const FURNITURE = `
(() => {
  if (window.__wt) return;
  const S = document.createElement("style");
  S.textContent = \`
    #wt-cap {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 2147483647;
      padding: 20px 34px 24px;
      background: linear-gradient(to top, rgba(9,14,32,.96) 55%, rgba(9,14,32,0));
      color: #fff; pointer-events: none;
      font-family: ui-sans-serif, system-ui, "Segoe UI", sans-serif;
      opacity: 0; transition: opacity .35s ease;
    }
    #wt-cap.on { opacity: 1; }
    #wt-cap .t { font-size: 27px; font-weight: 650; letter-spacing: -.01em; line-height: 1.2; }
    #wt-cap .s { font-size: 16.5px; opacity: .82; margin-top: 5px; max-width: 92ch; line-height: 1.45; }
    #wt-cap .n {
      font-size: 11px; letter-spacing: .16em; text-transform: uppercase;
      opacity: .6; margin-bottom: 8px; font-variant-numeric: tabular-nums;
    }
    #wt-bar { position: fixed; left: 0; bottom: 0; height: 3px; background: #4B7BFF; z-index: 2147483647; transition: width .4s linear; }
    #wt-ring {
      position: fixed; z-index: 2147483646; border: 2.5px solid #4B7BFF; border-radius: 10px;
      box-shadow: 0 0 0 9999px rgba(9,14,32,.42); pointer-events: none;
      opacity: 0; transition: opacity .3s ease, all .35s ease;
    }
    #wt-ring.on { opacity: 1; }
    #wt-card {
      position: fixed; inset: 0; z-index: 2147483647; background: #0B1024; color: #fff;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center; padding: 8vw; gap: 18px;
      font-family: ui-sans-serif, system-ui, "Segoe UI", sans-serif;
      opacity: 0; transition: opacity .5s ease;
    }
    #wt-card.on { opacity: 1; }
    #wt-card h1 { font-size: 52px; margin: 0; font-weight: 650; letter-spacing: -.02em; line-height: 1.1; }
    #wt-card p { font-size: 20px; margin: 0; opacity: .8; max-width: 74ch; line-height: 1.5; }
    #wt-card ul { margin: 12px 0 0; padding: 0; list-style: none; display: grid; gap: 10px; text-align: left; }
    #wt-card li { font-size: 18px; opacity: .9; padding-left: 26px; position: relative; }
    #wt-card li::before { content: "—"; position: absolute; left: 0; opacity: .5; }
    #wt-card .kicker { font-size: 12px; letter-spacing: .2em; text-transform: uppercase; opacity: .55; }
  \`;
  document.documentElement.appendChild(S);

  const cap = document.createElement("div"); cap.id = "wt-cap";
  cap.innerHTML = '<div class="n"></div><div class="t"></div><div class="s"></div>';
  const bar = document.createElement("div"); bar.id = "wt-bar"; bar.style.width = "0%";
  const ring = document.createElement("div"); ring.id = "wt-ring";
  document.documentElement.append(cap, bar, ring);

  window.__wt = {
    say(n, title, sub) {
      cap.querySelector(".n").textContent = n;
      cap.querySelector(".t").textContent = title;
      cap.querySelector(".s").textContent = sub || "";
      cap.classList.add("on");
    },
    hide() { cap.classList.remove("on"); },
    progress(p) { bar.style.width = p + "%"; },
    ring(sel) {
      const el = document.querySelector(sel);
      if (!el) { ring.classList.remove("on"); return false; }
      const r = el.getBoundingClientRect();
      Object.assign(ring.style, {
        left: (r.left - 6) + "px", top: (r.top - 6) + "px",
        width: (r.width + 12) + "px", height: (r.height + 12) + "px",
      });
      ring.classList.add("on");
      return true;
    },
    unring() { ring.classList.remove("on"); },
    card(kicker, title, body, items) {
      let c = document.getElementById("wt-card");
      if (!c) { c = document.createElement("div"); c.id = "wt-card"; document.documentElement.appendChild(c); }
      c.innerHTML =
        (kicker ? '<div class="kicker">' + kicker + "</div>" : "") +
        "<h1>" + title + "</h1>" +
        (body ? "<p>" + body + "</p>" : "") +
        (items && items.length ? "<ul>" + items.map((i) => "<li>" + i + "</li>").join("") + "</ul>" : "");
      requestAnimationFrame(() => c.classList.add("on"));
    },
    uncard() {
      const c = document.getElementById("wt-card");
      if (c) { c.classList.remove("on"); setTimeout(() => c.remove(), 600); }
    },
  };
})();
`;

// ---------------------------------------------------------------------------
const SCENES = [];
let sceneNo = 0;
const TOTAL = 18;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: W, height: H },
  recordVideo: { dir: OUT, size: { width: W, height: H } },
  deviceScaleFactor: 1,
  reducedMotion: "no-preference",
});
context.setDefaultNavigationTimeout(120_000);
const page = await context.newPage();

const wait = (ms) => page.waitForTimeout(ms);

async function furnish() {
  await page.evaluate(FURNITURE).catch(() => {});
}

async function settle() {
  await page
    .waitForSelector('[aria-busy="true"]', { state: "detached", timeout: 25_000 })
    .catch(() => {});
  await wait(700);
}

async function say(title, sub) {
  sceneNo++;
  await furnish();
  await page.evaluate(
    ([n, t, s, p]) => {
      window.__wt.say(n, t, s);
      window.__wt.progress(p);
    },
    [`${String(sceneNo).padStart(2, "0")} / ${TOTAL}`, title, sub, Math.round((sceneNo / TOTAL) * 100)],
  );
  SCENES.push(title);
}

async function ring(selector, hold = 2200) {
  const found = await page.evaluate((s) => window.__wt.ring(s), selector).catch(() => false);
  if (found) {
    await wait(hold);
    await page.evaluate(() => window.__wt.unring()).catch(() => {});
    await wait(400);
  }
  return found;
}

/**
 * Slow, even scroll — a jump cut reads as a glitch in a recording.
 *
 * Clamped to what the page actually has. Asking for 1520px on a 1400px page
 * parks the camera on empty canvas below the content.
 */
async function creep(distance = 900, ms = 2600) {
  await page.evaluate(
    async ([d, t]) => {
      const max = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight - window.scrollY,
      );
      const target = Math.min(d, max);
      if (target < 40) return;
      const steps = Math.round(t / 16);
      const per = target / steps;
      for (let i = 0; i < steps; i++) {
        window.scrollBy(0, per);
        await new Promise((r) => requestAnimationFrame(r));
      }
    },
    [distance, ms],
  );
}

async function go(path) {
  await page.goto(APP + path, { waitUntil: "domcontentloaded" });
  await settle();
  await furnish();
}

/**
 * Switch role without the camera seeing it.
 *
 * A recovery link lands on the password-reset screen before the session is
 * usable, and driving that on the recorded page put "Set a new password" into
 * the middle of a product demo, four times. Playwright records per page, not
 * per context, and the session cookie is shared across the context — so the
 * sign-in happens on a throwaway page whose video is discarded, and the
 * recorded page simply navigates next as somebody else.
 */
async function signInAs(email) {
  const scratch = await context.newPage();
  await scratch.goto(authLink(email), { waitUntil: "domcontentloaded" });
  await scratch.waitForTimeout(600);
  await scratch.close();
}

try {
  // ---------------------------------------------------------------- open --
  await page.goto(`${APP}/login`, { waitUntil: "domcontentloaded" });
  await furnish();
  await page.evaluate(() =>
    window.__wt.card(
      "Ensign Holdings",
      "Intelligent HR Management System",
      "One system, three operating companies, and a boundary between them the database enforces rather than the screens.",
      [
        "285 tables, row-level security forced on every one",
        "916 security policies · 114 permissions · 20 roles",
        "Fictional demonstration data throughout",
      ],
    ),
  );
  await wait(6500);
  await page.evaluate(() => window.__wt.uncard());
  await wait(900);

  await say("Signing in", "Work accounts only. There is no public sign-up — an HR system has employees, not members.");
  await wait(4200);

  // ------------------------------------------------------- administrator --
  await signInAs("admin@zimgroup.example");
  await go("/dashboard");
  await say("One shell, three companies", "The company switcher sets what everything below it answers for.");
  await ring("header button", 2600);
  await wait(1800);

  await say("The dashboard", "Operational numbers first: who is here, who is not, what is waiting on somebody.");
  await wait(2600);
  await creep(760, 2600);
  await wait(2600);
  await creep(760, 2600);
  await wait(2400);

  await go("/employees");
  await say("The people directory", "Search, filter, sort and paging all live in the URL — so any view is a link you can send.");
  await wait(3000);
  await creep(620, 2400);
  await wait(2600);

  await go("/employees/org-chart");
  await say("The organisation chart", "Drawn from the same assignment records as the directory, so the two cannot disagree.");
  await wait(4200);
  await creep(500, 2000);
  await wait(2200);

  await go("/reports");
  await say("Reports and exports", "Every report runs as the person who asked for it, never with elevated rights.");
  await wait(4600);

  await go("/admin/users");
  await say("Users, roles and permissions", "20 roles, 114 permissions, 70 of them sensitive. Access is the union of your roles per company.");
  await wait(4600);

  await go("/admin/audit");
  await say("The audit log", "Append-only. No update path exists, including for administrators.");
  await wait(4400);
  await creep(560, 2200);
  await wait(2000);

  await go("/settings");
  await say("Configuration, never code", "Statutory rates and policy values are effective-dated rows, not constants in a source file.");
  await wait(4600);

  // ------------------------------------------------------------------ HR --
  await signInAs("hr.acacia@zimgroup.example");
  await go("/approvals");
  await say("The approvals queue", "Everything waiting on one person, across every module that needs a decision.");
  await wait(4400);

  await go("/attendance/admin");
  await say("Attendance administration", "The whole company for one day. Absences are detected overnight by a job, not by somebody noticing.");
  await wait(4400);
  await creep(560, 2200);
  await wait(2000);

  await go("/leave/admin");
  await say("Leave administration", "Entitlement rules, accrual and calendars — effective-dated, so a change does not rewrite last year.");
  await wait(4400);

  await go("/recruitment");
  await say("Recruitment", "Requisition to offer. Candidate retention is previewed, approved by a second person, then executed.");
  await wait(4400);

  // ------------------------------------------------------------- payroll --
  await signInAs("payroll@zimgroup.example");
  await go("/payroll");
  await say(
    "Payroll — and the gate it will not pass",
    "It calculates. It will not approve, lock, pay or publish: 17 commissioning blockers stand in front of those actions.",
  );
  await wait(3200);
  await ring("table", 3400);
  await say(
    "Approved and Locked are empty, deliberately",
    "No authorised 2026 PAYE schedule has been supplied, so the database refuses to commit the group to a figure.",
  );
  await wait(5200);

  // ------------------------------------------------------------ employee --
  await signInAs("employee@zimgroup.example");
  await go("/dashboard");
  await say("The same system, from an employee's side", "Fewer tiles, fewer menu items — and a rail showing this person their own record.");
  await wait(4400);
  await creep(600, 2400);
  await wait(2200);

  await go("/leave");
  await say("Self-service leave", "The balance is a ledger, accrued by a scheduled job — not a number somebody keeps up to date.");
  await wait(4400);

  await go("/attendance");
  await say("Self-service attendance", "Corrections are requested and approved, never edited in place.");
  await wait(4200);

  // --------------------------------------------------------------- close --
  await page.evaluate(() => window.__wt.hide());
  await wait(500);
  await page.evaluate(() =>
    window.__wt.card(
      "Before anyone asks",
      "This is not a production system",
      "Engineering completion is not readiness. Twenty blocking gates: six pass, one fails, thirteen have no evidence.",
      [
        "Payroll cannot be approved, locked, paid or published",
        "No authorised 2026 statutory schedule has been supplied",
        "No point-in-time recovery — worst measured recovery point is 48 hours",
        "Monitoring is computable but routed to nobody",
        "No UAT sign-off, no external security review, no DPIA",
      ],
    ),
  );
  // Hold on the card and end there. Dismissing it revealed a page nobody was
  // being shown and then two seconds of black — and the last thing a viewer
  // sees is the thing they remember, so it should be this.
  await wait(10000);
} finally {
  const video = page.video();
  await context.close();
  const raw = video ? await video.path() : null;
  await browser.close();

  // The scratch pages used for role switching each produced a video too.
  // Keep the longest file — that is the one the camera was actually on.
  if (raw && existsSync(raw)) {
    const webm = join(OUT, "ihrms-walkthrough.webm");
    renameSync(raw, webm);
    // The scratch pages used for role switching each produced their own video.
    for (const f of readdirSync(OUT)) {
      if (f.endsWith(".webm") && f !== "ihrms-walkthrough.webm") {
        rmSync(join(OUT, f), { force: true });
      }
    }
    console.log(`\n${SCENES.length} scenes recorded`);
    console.log(`webm: ${webm}`);

    if (WANT_MP4) {
      const mp4 = join(OUT, "ihrms-walkthrough.mp4");
      try {
        execFileSync(
          "ffmpeg",
          ["-y", "-i", webm, "-c:v", "libx264", "-preset", "slow", "-crf", "23",
           "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4],
          { stdio: ["ignore", "ignore", "pipe"] },
        );
        console.log(`mp4:  ${mp4}`);
      } catch (err) {
        console.error("ffmpeg failed:", String(err.stderr ?? err).slice(-400));
      }
    }
  } else {
    console.error("no video was produced");
    process.exitCode = 1;
  }
}
