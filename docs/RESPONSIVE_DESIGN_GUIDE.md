# Responsive design guide

Which breakpoints this application actually uses, what changes at each, and the
one rule that matters most.

---

## 1. Breakpoint usage

Counted across `src/app` and `src/components` at commit `86a072b`:

| Prefix | Min width | Occurrences |
|---|---|---|
| `sm:` | 640px | 609 |
| `lg:` | 1024px | 61 |
| `md:` | 768px | 36 |
| `xl:` | 1280px | 9 |
| `2xl:` | 1536px | 0 |

**`sm` does almost all the work**, and that is by design rather than by
accident: it is the line between "a phone, one column, stacked" and "anything
else". Most components need exactly that one decision.

`lg` and `xl` are for the genuinely multi-column screens — the dashboard rail,
side-by-side charts. `md` is mostly historical; new code should prefer `sm`
for the stack/unstack decision and `lg` for column counts.

---

## 2. Tables become cards, not scrollbars

Below `sm`, `DataTable` renders each row as a stacked card built from the same
column list. This is the single most important responsive behaviour in the
product.

A fifteen-column HR table forced into a 375px viewport is unusable whether it
scrolls sideways or not. Horizontal scrolling inside a page that also scrolls
vertically is a poor experience on a touch device, and the leftmost column —
usually the name — scrolls out of view exactly when it is needed for context.

**One column list produces both layouts.** Seven pages previously had a
separately written mobile block, and they had drifted: different column order,
different wording, and on `/assets` a different overdue treatment from the
desktop table. Those are gone.

### Column controls

| Prop | Effect |
|---|---|
| `hideOnMobile` | Drops the column from the **table** below `md`. The card still shows it. |
| `hideLabelInCard` | Suppresses the `<dt>` label in card layout — for name columns and action buttons, where the label is noise |

Use `hideOnMobile` for the widest, least-read columns — timestamps, secondary
dates. The card lists them down the page rather than across it, so nothing is
actually lost.

---

## 3. The shell

The sidebar becomes a drawer below `md`. The drawer carries `bg-sidebar` so it
matches the navy shell rather than appearing as a white sheet over it.

The dashboard rail collapses below `xl` rather than `lg` — see the dashboard
guide for why.

---

## 4. Rules

**Never let the page body scroll horizontally.** Wide content — a table, a
diagram, a code block — scrolls inside its own `overflow-x-auto` container.

**Test at 375px, not at "mobile".** That is an iPhone SE and it is the width
that breaks things. If a layout works at 375 it works at 414.

**Touch targets stay at least 44px** on anything a finger has to hit. Buttons
in card layouts are full-size, not the `xs` variant used in table action
columns.

**Do not add a second hand-written mobile layout.** If `DataTable`'s cards are
not right for a page, that is a reason to change `DataTable`, not to write a
parallel block that will drift.

---

## 5. Verification

Responsive behaviour is checked by rendering the real pages in a headless
browser at both widths and asserting that the same rows appear in both
layouts — for example `/assets` renders 3 table rows and 3 cards, `/my/team`
renders 10 and 10.

Counting both is the point: a card block that silently rendered fewer rows
than the table would otherwise pass a visual check.
