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

## 9. Not covered

Stated so the gaps are not mistaken for passes.

- **No automated axe/WAVE sweep** was run against the refreshed pages. The
  earlier accessibility work predates the reskin.
- **No screen-reader testing.** The semantics above are correct by
  construction and by markup inspection, not by listening to NVDA or VoiceOver.
- **Keyboard navigation was not systematically re-walked** after the shell
  changed to a navy sidebar and drawer. Focus-visible rings are defined against
  the sidebar token, but tab order through the new drawer has not been traced
  end to end.
- **Reduced-motion and forced-colors modes** are untested.
- **Zoom to 200%** is untested.

These are the obvious next items for an accessibility pass, and none of them is
blocked by anything.
