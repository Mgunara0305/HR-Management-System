/**
 * The journey the training video walks through, as driftable steps.
 *
 * Kept separate from the recorder so it can be run headless and proved to work
 * before a camera is pointed at it. A form that fails halfway through a
 * recording produces a video of an error message, and the only way to avoid
 * that is to run the whole thing first with nothing recording.
 *
 * Every helper takes the page and returns nothing; the caller decides what to
 * narrate and how long to dwell.
 */

export const DEMO = {
  company: "Granite Haven Hardware",
  branch: { name: "Harare Main", code: "HRE" },
  department: { name: "Sales", code: "SALES" },
  grade: { name: "Grade C", code: "GC", level: "3", currency: "USD" },
  position: { title: "Sales Assistant", code: "SA-01" },
  employee: {
    first: "Tendai",
    surname: "Marufu",
    preferred: "Tendai",
    email: "tendai.marufu@example.co.zw",
    phone: "+263 77 000 0000",
  },
};

const APP = "http://localhost:3000";

export async function settle(page, ms = 900) {
  await page
    .waitForSelector('[aria-busy="true"]', { state: "detached", timeout: 25_000 })
    .catch(() => {});
  await page.waitForTimeout(ms);
}

export async function go(page, path) {
  await page.goto(APP + path, { waitUntil: "domcontentloaded" });
  await settle(page);
}

/**
 * Switch the active company through the real control, not by cookie.
 *
 * Waits for the trigger to actually say the new name rather than sleeping a
 * fixed amount. The switch is a server action followed by a revalidation and
 * takes about two seconds; a 1.4s guess returned while the old company was
 * still showing, and the four records that followed were created under the
 * wrong company with nothing reporting a problem.
 */
export async function switchCompany(page, name) {
  await page.getByRole("button", { name: /switch company/i }).click();
  await page.waitForTimeout(700);
  await page
    .getByRole("menuitem", { name: new RegExp(`^${name}`, "i") })
    .first()
    .click();

  await page
    .waitForFunction(
      (expected) =>
        document
          .querySelector('[aria-label="Switch company"]')
          ?.textContent?.includes(expected) ?? false,
      name,
      { timeout: 20_000 },
    )
    .catch(() => {
      throw new Error(`company did not switch to ${name}`);
    });
  await settle(page, 800);
}

/** Open a dialog by its trigger, fill the given fields, submit, wait. */
export async function fillDialog(page, trigger, values, submit = /create|save|add/i) {
  await page.getByRole("button", { name: trigger }).first().click();
  await page.waitForTimeout(800);

  for (const [selector, value] of Object.entries(values)) {
    const el = page.locator(`[role="dialog"] ${selector}`).first();
    if ((await el.count()) === 0) continue;
    const tag = await el.evaluate((e) => e.tagName.toLowerCase());
    if (tag === "select") {
      await el.selectOption({ label: value }).catch(async () => {
        await el.selectOption({ index: 1 }).catch(() => {});
      });
    } else {
      await el.fill(String(value));
    }
    await page.waitForTimeout(280);
  }

  await page.locator('[role="dialog"]').getByRole("button", { name: submit }).first().click();

  // Wait for the dialog to actually close rather than sleeping a guessed
  // amount. A fixed 2.6s caught the first write of a session mid-"Saving…" and
  // reported it as a validation failure, which sent me looking for a
  // constraint that was never violated.
  await page
    .locator('[role="dialog"]')
    .waitFor({ state: "detached", timeout: 20_000 })
    .catch(() => {});
  await settle(page, 700);

  // A real validation error leaves the dialog open; close it so the run does
  // not wedge behind a modal and every later step fail for the wrong reason.
  const stillOpen = await page.locator('[role="dialog"]').count();
  if (stillOpen > 0) {
    const msg = await page
      .locator('[role="dialog"]')
      .innerText()
      .catch(() => "");
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(400);
    return { ok: false, message: msg.slice(0, 300) };
  }
  return { ok: true };
}

/** Which step of the registration wizard is on screen, or null. */
export async function currentStep(page) {
  return page.evaluate(() => {
    const m = /Step (\d+) of 6/.exec(document.body.innerText ?? "");
    return m ? Number(m[1]) : null;
  });
}

/**
 * Press the wizard's forward button and wait for the step to actually change.
 *
 * Every fixed wait in this file has been too short at least once. The wizard
 * saves a draft server-side and re-renders, and a 2.5s guess caught it on
 * "Saving…" — leaving the run stuck on step 2 while reporting that it had
 * moved on.
 */
export async function nextStep(page, timeout = 25_000) {
  const before = await currentStep(page);
  await page
    .getByRole("button", { name: /save & continue|save and continue|continue|confirm|finish/i })
    .first()
    .click();
  await page
    .waitForFunction(
      (was) => {
        const m = /Step (\d+) of 6/.exec(document.body.innerText ?? "");
        return m ? Number(m[1]) !== was : true;
      },
      before,
      { timeout },
    )
    .catch(() => {});
  await settle(page, 800);
  return currentStep(page);
}

/** Fill a plain page form by field id, then press its submit button. */
export async function fillForm(page, values, submit = /save|continue|confirm|create/i) {
  for (const [selector, value] of Object.entries(values)) {
    const el = page.locator(selector).first();
    if ((await el.count()) === 0) continue;
    const tag = await el.evaluate((e) => e.tagName.toLowerCase());
    if (tag === "select") {
      await el.selectOption({ label: value }).catch(async () => {
        await el.selectOption({ index: 1 }).catch(() => {});
      });
    } else {
      await el.fill(String(value));
    }
    await page.waitForTimeout(260);
  }
  await page.getByRole("button", { name: submit }).first().click();
  await page.waitForTimeout(1800);
  await settle(page, 700);
}
