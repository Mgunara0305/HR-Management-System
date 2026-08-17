# Accessibility report — UI refresh

Scope: the interface changes made by the UI refresh — the token system,
`StatusBadge`, `Callout`, `DataTable`, the navy shell and the dashboard. It
does not re-audit the whole application; the earlier sweep recorded against
task 45 covers the server-rendered pages as they stood before this work.

Measured at commit `86a072b` against a production build.

---

## 1. Method

Contrast was measured in a real browser by painting each token onto a canvas
and reading the pixel back, then computing the WCAG 2.1 relative-luminance
ratio.

This matters: the tokens are `oklch()`, and `getComputedStyle` returns them as
`lab()` in this browser. Parsing that string as if it were RGB produces
confident nonsense — it reported white-on-navy as 1.3:1 during this work, which
is what prompted the canvas approach.

Both themes were measured by setting `data-theme` and the `dark` class on the
root, which is how the app's own theme toggle switches.

---

## 2. Text contrast — all pass AA

AA requires 4.5:1 for body text. Every pair below is text.

| Pair | Light | Dark |
|---|---|---|
| status good — ink on surface | 4.71 | 6.10 |
| status good — filled | 4.71 | 6.10 |
| status warn — ink on surface | **4.60** | 6.75 |
| status warn — filled | **4.60** | 6.75 |
| status critical — ink on surface | 4.77 | **4.93** |
| status critical — filled | 4.77 | **4.93** |
| status info — ink on surface | 4.62 | 5.57 |
| status info — filled | 4.62 | 5.57 |
| status neutral — ink on surface | 5.69 | 5.92 |
| status neutral — filled | 5.69 | 5.92 |
| sidebar foreground on navy | 11.33 | 17.95 |
| page foreground on background | 18.30 | 18.76 |
| muted foreground on background | 5.31 | 7.58 |

Worst text pair: **4.60:1** (warn, light). Clears AA with margin.

---

## 3. Non-text contrast

The dashboard stat tile is a solid chart hue with a white icon. The icon is
`aria-hidden` and decorative — the heading above the grid and the label under
the number carry the meaning — so it has no contrast obligation. It clears the
3:1 non-text threshold regardless:

| Hue | White on hue |
|---|---|
| blue | 5.17 |
| purple | 5.37 |
| green | 4.98 |
| rose | 4.74 |
| teal | 3.98 |
| amber | **3.40** |

No text is ever placed on a chart hue.

---

## 4. A failure found and fixed

**The `filled` status badge failed AA in dark mode.**

It paired the status ink with a literal `#fff`. In light mode the ink is dark
and white on it reads around 5:1, which is where the choice came from. The dark
theme inverts the pair — the ink becomes a *light* colour — and white on it
measured:

| Tone | Dark, before |
|---|---|
| good | 2.34:1 |
| warn | **2.03:1** |
| critical | 2.84:1 |
| info | 2.56:1 |
| neutral | 2.47:1 |

Failing on every filled badge in the product, in one of two themes. It shipped
because the original check covered light mode only and the code comment
recorded it as "checked, not assumed", which was true but incomplete.

**Fixed** by pairing the ink with its own surface token, which is the ink's
opposite in both themes by construction rather than by a value that happened to
work in the theme it was tested in. Post-fix figures are in §2.

Guarded by `tests/unit/status-badge.test.ts`, which now fails if a literal
colour is reintroduced into that variant.

---

## 5. Colour is never the only channel

**Status.** Every `StatusBadge` renders an icon and the status word alongside
the colour. Five tones, five distinct icons, plus specific overrides where the
tone's default would mislead — `substantiated` takes a warning triangle rather
than the critical cross, because a cross reads as "report rejected".

**Callouts.** The icon cannot be removed; there is no prop for it.

**Charts.** `NEEDS_SECOND_CHANNEL` lists the hue pairs that converge under
deuteranopia and protanopia — currently `["amber", "green"]`. A chart using
both must add a dash pattern, direct label or marker shape. The remaining pairs
cleared the ΔE threshold under simulated deuteranopia, protanopia and
tritanopia.

**Row emphasis.** `DataTable`'s `rowClassName` tint only ever repeats something
the row already states in words — "End date passed", "3 days overdue".

---

## 6. Live regions

The stock `Alert` hardcodes `role="alert"`, an assertive live region. Eleven
banners carried it on server-rendered, load-time content, where it either
announces nothing useful or interrupts.

`Callout` has no role by default and takes `live` for the six cases that
genuinely appear after an action: form success, the placeholder-typing warning
in the letter editor, the duplicate-employee check, the session-full message,
and the one-time whistleblowing receipt.

---

## 7. Structure and semantics

- Every `DataTable` has a `<caption class="sr-only">` naming the table.
- Sortable headers carry `aria-sort` reflecting the current sort.
- A disabled pager control renders as a `<span aria-disabled>`, not a dead
  link — a link that goes nowhere is still focusable and still announced.
- Card layout uses `<dl>/<dt>/<dd>`, so each value keeps its label when the
  table becomes cards.
- Sorting and paging are real links, so they work without JavaScript and
  appear in the browser's own navigation.

---

## 8. Hydration

148 checks across 8 roles, verifying that React actually attaches to the
server-rendered markup rather than the page merely looking correct. A page can
render perfectly and be entirely inert; the harness asserts the presence of
React's internal fibre property on nodes inside the page body.

This caught a real regression during the refresh: `rowHref` wrapped a mobile
card in an `<a>` while the name column rendered another, and an anchor inside
an anchor is invalid HTML — the parser splits it, the DOM stops matching, and
hydration fails with #418.

---

## 9. Automated sweep, keyboard, motion, zoom, forced colours

`scripts/verify-accessibility.mjs` — 30 assertions, all passing at commit
`6cf1185`.

### axe-core 4.12.1

Rules `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` across six pages chosen for
shape rather than coverage — shell, a table, a card list, a form, charts, a
page with dialogs — in **both themes**.

| | Violations |
|---|---|
| light × 6 pages | 0 |
| dark × 6 pages | 0 |

### Keyboard — the mobile drawer

The shell changed to a navy sidebar and drawer during the refresh, and the
drawer had never been walked. Eight assertions, all passing:

- a menu trigger exists at 375px and takes focus
- Enter opens the drawer
- focus moves *into* the drawer
- the drawer has an accessible name
- focus stays trapped across 40 Tab presses
- Escape closes it
- focus returns to the trigger

The first tab stop on a list page shows a visible focus outline.

### Reduced motion

**A real gap, now fixed.** The interface carried around forty transitions and
several animations — dialog and drawer enter/exit, a spinner, a skeleton pulse
— and nothing asked whether the reader wanted movement. There was no
`prefers-reduced-motion` rule anywhere in the stylesheet.

`globals.css` now neutralises animation and transition duration under the
preference. Near-zero rather than `none`: a `0s` duration makes some engines
skip `transitionend` entirely, and components that wait for it to unmount would
never finish closing.

Verified: with the preference set, no element on the dashboard reports a
non-trivial animation or transition duration.

### Zoom to 200%

`/dashboard` and `/employees` at a 640px viewport — the content width a 1280px
window gives at 200% zoom — produce no horizontal document overflow.

### Forced colours

A status badge under `forced-colors: active` renders black on white from the
system palette, its inline token colours correctly overridden, **and keeps its
icon**. That is the claim `StatusBadge` and `Callout` both make in their doc
comments, now measured rather than asserted.

---

## 10. Still not covered

- **No screen-reader testing.** The audit reads the same accessibility tree a
  screen reader consumes, which catches missing names and wrong roles — and
  found none. It cannot tell you whether the result is *comprehensible* to
  somebody listening to it. That needs a person with NVDA or VoiceOver.
- **axe covers six pages, not all 70+.** They were picked to span the distinct
  layouts; a page with an unusual shape could still differ.
- **No testing with real assistive technology beyond the browser** — voice
  control, switch access, magnification software.

---

## 11. A caution about the harness

Three findings in the first run of this audit were artefacts of the test code,
not the application. They are recorded because each looked entirely credible:

**A 2.58:1 contrast failure on the dark dashboard.** Toggling the `dark` class
from `page.evaluate` does not settle before the next `evaluate` reads computed
styles, so the measurement was a theme behind — light-mode card, dark-mode text.
The audit now switches theme through `localStorage` and a reload, the way
`next-themes` does, and asserts the class actually applied before measuring.

**"4 elements still moving" under reduced motion, and a missing status badge
under forced colours.** Both were measuring the *login page*: the dev auth link
is single-use, and the audit had opened three browser contexts with the same
one. The second and third were never signed in. Fixed by using
`page.emulateMedia` on the already-authenticated page.

The reduced-motion gap was real regardless — but it was found by reading the
stylesheet, not by that check, which at the time could not have told the
difference.

---

## 12. Two more failures, found on 2026-08-17

Both were present when §2–§11 above were written and reported as passing. The
reason each was missed is the more useful part of this section.

### 12.1 `--destructive` fails AA on two of the three light surfaces

`text-destructive` at 12px measured **4.41:1** on `--background` and **4.38:1**
on `--muted`. It passes only on `--card`, at 4.77:1 — and §2 measured contrast
on cards.

That is roughly twenty call sites, almost all of them the small red "Passed" or
"Overdue" marker under a target date in a table. Tables sit on `--background`.

Darkened from the shadcn default of L=0.577 to **L=0.545**:

| Surface | Was | Now |
|---|---|---|
| `--card` (white) | 4.77:1 | 5.23:1 |
| `--background` | 4.41:1 | 4.84:1 |
| `--muted` | 4.38:1 | 4.80:1 |
| White on it (destructive buttons) | 4.77:1 | 5.23:1 |

Fixed in the token rather than at the call sites: twenty pages using a colour
that fails off-white is one wrong colour, not twenty wrong pages. The visible
change is #e7000b to #db0000.

**Why §2 missed it.** It sampled representative text against the surface it
usually sits on, and for body text that surface is a card. A token used on
three surfaces needs measuring on three surfaces.

### 12.2 The loading skeleton was named, and ARIA prohibits naming it

`app/(app)/loading.tsx` rendered:

```html
<div class="grid gap-6" aria-busy="true" aria-label="Loading">
```

A bare `div` is `generic`, and a generic element **cannot carry an accessible
name**. So this was a WCAG failure *and* silently useless: nothing announced
that the page was loading, which is exactly what the author was trying to do.
Now `role="status"`, making it the polite live region the label was reaching
for.

**Why every earlier audit missed it.** The markup only exists while a page is
streaming. axe caught it on two of six routes in one run and on none in the
next. Read as flake, it was a real defect appearing intermittently.

### 12.3 What that flake was actually telling us

Chased rather than dismissed, the intermittency turned out to indict the
harness as much as the markup: `waitUntil: "domcontentloaded"` returns while
the skeleton is still on screen, so **axe was sometimes auditing a skeleton
instead of a page**. Every "no violations" recorded for a route in that state
was meaningless — a skeleton has almost no content to violate anything.

`verify-accessibility.mjs` now waits for `[aria-busy="true"]` to detach before
measuring, and both it and `verify-hydration.mjs` raise Playwright's 30s
navigation ceiling to 90s. The dashboard makes many round trips to a remote
Supabase instance through the session pooler; under load a timeout there
aborted the entire run before one check had been made, and presented as a
harness failure rather than as the slow database it was.

Four consecutive runs now pass with no variation. That stability is the actual
evidence — a suite that passes intermittently was never evidence of anything.

### 12.4 The one that makes the rest suspect

The dev server on port 3000 was `next start`, a **production** server serving a
build made hours earlier. The first fix above was applied, measured, and
reported as still failing — because every measurement was against baked CSS,
not against the source. Nothing in the tooling said so.

Any UI verification in this project is only as current as the last
`npm run build`. This is the same failure as the undeployed Vercel work
recorded in §11: a change believed to be live, measured against something else.
