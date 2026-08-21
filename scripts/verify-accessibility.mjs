/**
 * Accessibility audit of the refreshed interface (R-038).
 *
 * Four things the earlier work left unchecked:
 *
 *   axe        automated rule sweep, both themes
 *   keyboard   tab order, the mobile drawer's focus trap, Escape, focus return
 *   motion     whether `prefers-reduced-motion` is honoured
 *   zoom       200% and forced-colors, for clipping and disappearing content
 *
 * What this does *not* do is replace a screen reader. It reads the same
 * accessibility tree a screen reader consumes, which catches missing names and
 * wrong roles, but it cannot tell you whether the result is comprehensible to
 * somebody listening to it.
 *
 *   node scripts/verify-accessibility.mjs
 *   node scripts/verify-accessibility.mjs --headed
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve("axe-core"), "utf8");

const APP = "http://localhost:3000";
const HEADED = process.argv.includes("--headed");

/** A spread of shapes: shell, table, cards, forms, charts, dialogs. */
const PAGES = [
  "/dashboard",
  "/employees",
  "/leave",
  "/relations/grievances",
  "/admin/audit",
  "/my/concerns",
];

/**
 * Wait for the streamed page, not just the document.
 *
 * `domcontentloaded` fires while `app/(app)/loading.tsx` is still on screen, so
 * axe was auditing a skeleton on whichever routes happened to be slow that
 * run — two of six in one run, none in the next, which read as flake. Every
 * "no violations" for a route measured in that state was meaningless.
 */
async function settle(page) {
  await page
    .waitForSelector('[aria-busy="true"]', { state: "detached", timeout: 15000 })
    .catch(() => {});
}

let failures = 0;
const note = (ok, label, detail) => {
  if (!ok) failures++;
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const link = execFileSync(
  "node",
  ["scripts/dev-auth-link.mjs", "recovery", "admin@zimgroup.example"],
  { encoding: "utf8", shell: true },
)
  .trim()
  .split(/\s+/)
  .find((t) => t.startsWith("http"));

const browser = await chromium.launch({ headless: !HEADED });

try {
  const context = await browser.newContext();
  // Playwright's 30s default is too tight for the dashboard, which makes many
  // round trips to a remote Supabase instance through the session pooler. A
  // timeout there aborts the whole run before a single check has been made,
  // which reads as a harness failure rather than as the slow database it is.
  context.setDefaultNavigationTimeout(90_000);
  const page = await context.newPage();
  await page.goto(link, { waitUntil: "domcontentloaded" });
  // Let the session settle before anything is measured.
  await page.goto(APP + "/dashboard", { waitUntil: "domcontentloaded" });

  // ---------------------------------------------------------------- axe ----
  console.log("\n# axe-core sweep");
  for (const theme of ["light", "dark"]) {
    // Switch the way the application does — `next-themes` reads this key and
    // sets the class during hydration.
    //
    // Toggling the class from `evaluate` instead looks like it works and does
    // not: the custom properties on descendants are still the old ones when
    // the next `evaluate` reads them, so every measurement is a theme behind.
    // That produced a confident false report of a 2.58:1 failure on the
    // dashboard, and made the passes meaningless too.
    await page.evaluate((mode) => localStorage.setItem("theme", mode), theme);

    for (const route of PAGES) {
      await page.goto(APP + route, { waitUntil: "domcontentloaded" });
      await settle(page);
      const applied = await page.evaluate(() =>
        document.documentElement.classList.contains("dark") ? "dark" : "light",
      );
      if (applied !== theme) {
        note(false, `${theme} theme did not apply on ${route}`, `got ${applied}`);
        continue;
      }
      await page.addScriptTag({ content: AXE });

      const result = await page.evaluate(async () =>
        // axe is injected above rather than imported.
        window.axe.run(document, {
          resultTypes: ["violations"],
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
        }),
      );

      const serious = result.violations.filter((v) =>
        ["serious", "critical"].includes(v.impact),
      );
      note(
        result.violations.length === 0,
        `${theme.padEnd(5)} ${route}`,
        result.violations.length === 0
          ? "no violations"
          : result.violations
              .map((v) => `${v.id}(${v.impact}, ${v.nodes.length})`)
              .join(", "),
      );
      if (serious.length) {
        for (const v of serious) {
          console.log(`          ${v.id}: ${v.help}`);
          console.log(`          → ${v.nodes[0]?.target?.join(" ")}`);
        }
      }
    }
  }

  // ----------------------------------------------------------- keyboard ----
  console.log("\n# keyboard — mobile drawer");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${APP}/dashboard`, { waitUntil: "domcontentloaded" });

  await settle(page);

  const trigger = page.getByRole("button", { name: /menu|navigation/i }).first();
  const hasTrigger = (await trigger.count()) > 0;
  note(hasTrigger, "a menu trigger exists at 375px");

  if (hasTrigger) {
    await trigger.focus();
    const triggerIsFocused = await trigger.evaluate(
      (el) => document.activeElement === el,
    );
    note(triggerIsFocused, "the trigger takes focus");

    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);

    const openState = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return {
        open: !!dialog,
        focusInside: dialog ? dialog.contains(document.activeElement) : false,
        labelled:
          dialog?.getAttribute("aria-label") ||
          (dialog?.getAttribute("aria-labelledby")
            ? document.getElementById(dialog.getAttribute("aria-labelledby"))
                ?.textContent
            : null) ||
          null,
      };
    });
    note(openState.open, "Enter opens the drawer");
    note(openState.focusInside, "focus moves into the drawer");
    note(!!openState.labelled, "the drawer has an accessible name", openState.labelled ?? "none");

    // Tab a long way; focus must never escape an open modal drawer.
    let escaped = false;
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const inside = await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        return dialog ? dialog.contains(document.activeElement) : true;
      });
      if (!inside) {
        escaped = true;
        break;
      }
    }
    note(!escaped, "focus stays trapped while the drawer is open");

    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    const closed = await page.evaluate(
      () => !document.querySelector('[role="dialog"]'),
    );
    note(closed, "Escape closes the drawer");

    const returned = await trigger
      .evaluate((el) => document.activeElement === el)
      .catch(() => false);
    note(returned, "focus returns to the trigger");
  }

  console.log("\n# keyboard — visible focus");
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(`${APP}/employees`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await page.keyboard.press("Tab");
  const focusRing = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    const s = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      outline: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0,
      shadow: s.boxShadow !== "none",
    };
  });
  note(
    !!focusRing && (focusRing.outline || focusRing.shadow),
    "the first tab stop shows a visible focus indicator",
    focusRing ? `${focusRing.tag} outline=${focusRing.outline} shadow=${focusRing.shadow}` : "nothing focused",
  );

  // -------------------------------------------------------------- motion ----
  //
  // `emulateMedia` on the page already signed in, not a fresh context. The
  // dev auth link is single-use, so opening a second context with it lands on
  // the login page — which still renders inputs and buttons, so the checks
  // below appear to run and are in fact measuring the wrong document.
  console.log("\n# prefers-reduced-motion");
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${APP}/dashboard`, { waitUntil: "domcontentloaded" });
  await settle(page);
  note(
    await page.evaluate(() => !!document.querySelector("main, [data-slot]")),
    "still signed in for the reduced-motion pass",
  );

  const motion = await page.evaluate(() => {
    const moving = [];
    for (const el of document.querySelectorAll("*")) {
      const s = getComputedStyle(el);
      const dur =
        parseFloat(s.animationDuration) || 0 ? parseFloat(s.animationDuration) : 0;
      const tdur = parseFloat(s.transitionDuration) || 0;
      if (dur > 0.01 || tdur > 0.01) {
        moving.push(
          `${el.tagName.toLowerCase()}${el.className ? "." + String(el.className).split(" ")[0] : ""}`,
        );
      }
    }
    return { count: moving.length, sample: [...new Set(moving)].slice(0, 5) };
  });
  note(
    motion.count === 0,
    "no element animates or transitions under reduced motion",
    motion.count === 0 ? "" : `${motion.count} still moving, e.g. ${motion.sample.join(", ")}`,
  );
  await page.emulateMedia({ reducedMotion: null });

  // ---------------------------------------------------------------- zoom ----
  console.log("\n# zoom to 200%");
  // 1280 logical at 200% is a 640px viewport's worth of content.
  await page.setViewportSize({ width: 640, height: 720 });
  for (const route of ["/dashboard", "/employees"]) {
    await page.goto(APP + route, { waitUntil: "domcontentloaded" });
    await settle(page);
    const overflow = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      win: window.innerWidth,
    }));
    note(
      overflow.doc <= overflow.win + 1,
      `${route} does not scroll horizontally at 200%`,
      `${overflow.doc}px content in ${overflow.win}px`,
    );
  }

  // ------------------------------------------------------- forced colors ----
  console.log("\n# forced-colors");
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(`${APP}/relations/grievances`, { waitUntil: "domcontentloaded" });

  await settle(page);

  const fc = await page.evaluate(() => {
    // A status badge sets its colours inline; forced-colors should override.
    const badge = [...document.querySelectorAll("[style]")].find((s) =>
      (s.getAttribute("style") ?? "").includes("--status-"),
    );
    if (!badge) return { found: false };
    const s = getComputedStyle(badge);
    return {
      found: true,
      text: badge.textContent?.trim().slice(0, 24),
      hasIcon: !!badge.querySelector("svg"),
      bg: s.backgroundColor,
      fg: s.color,
      same: s.backgroundColor === s.color,
    };
  });
  // The badge only exists when there is a grievance to badge. An empty system
  // is not a forced-colors failure, and reporting it as one trains people to
  // ignore the line.
  note(
    fc.found,
    fc.found
      ? "a status badge renders under forced colors"
      : "NOT VERIFIED: no status badge on the page to test — is there any data?",
    fc.text ?? "",
  );
  if (fc.found) {
    note(fc.hasIcon, "it still carries its icon", "colour is not the only channel");
    note(!fc.same, "its text is not the same colour as its background", `${fc.fg} on ${fc.bg}`);
  }
  await page.emulateMedia({ forcedColors: null });
} finally {
  await browser.close();
}

console.log(
  failures === 0
    ? "\nall accessibility checks passed"
    : `\n${failures} failed`,
);
process.exit(failures === 0 ? 0 : 1);
