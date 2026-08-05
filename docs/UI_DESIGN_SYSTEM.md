# UI design system

**Direction v2 — supersedes the light-blue direction.**

The earlier approved design used a soft light-blue sidebar and grouped the
dashboard metrics into four tinted sections. That is no longer the target. This
document records what replaces it, what survives the change, and what has to be
rebuilt, so the next person is not working from a screenshot.

---

## 1. The shape

Three columns on the dashboard, which is the largest single change:

```
┌────────┬──────────────────────────────┬──────────────┐
│        │  Stat row (4 cards)          │  Profile     │
│ navy   ├──────────────────────────────┤  card        │
│ side   │  Quick actions               ├──────────────┤
│ bar    ├───────────────────┬──────────┤  Details     │
│        │  Recent           │ Calendar │  list        │
│        │  applications     │          │              │
└────────┴───────────────────┴──────────┴──────────────┘
```

| Element | Treatment |
|---|---|
| Sidebar | **Dark navy**, narrow, icon above label, active item lit |
| Canvas | Light neutral grey, not white |
| Panels | White, rounded, soft border, restrained shadow |
| Stat card | White, with a **solid colour rounded-square icon tile**, large number, small label beneath |
| Status | Filled pill — green approved, red rejected, amber pending |
| Promo/callout | Single teal gradient card, used sparingly |

Colour now lives in **icon tiles and status pills**, not in section backgrounds.

---

## 2. What is discarded

**The tinted metric sections.** Time & Leave, Workforce, Employment Changes and
Requests & Exceptions no longer have coloured backgrounds or accent borders. The
new design has one flat row of stat cards; the grouping is gone entirely.

**The light-blue sidebar tokens.** `--sidebar` inverts from a pale tint to a
dark navy, which also flips every token layered on it — foreground, muted,
hover, the active-item treatment, and the focus ring against it.

Both were built. Both are being replaced deliberately, not by accident.

---

## 3. What survives, and must not be rebuilt

| | Why it holds |
|---|---|
| **Chart palette** (`lib/charts/palette.ts`) | Six validated hues, computed against the lightness band, chroma floor, CVD separation and contrast. Independent of layout. |
| **Status palette** (`--status-*`) | Reserved tokens; the new design's pills are exactly this, filled rather than tinted. |
| `StatusBadge` | Same component, possibly a filled variant. |
| `DataTable` / `FilterBar` / `table-params` | Table state in the URL. Presentation-agnostic. |
| The auth performance fix | Nothing to do with the UI. |
| Route loading skeleton | Shapes may need adjusting to the new layout. |

**The stat-card icon tiles must reuse the validated chart hues** rather than
introducing a second set of colours. The tiles are decorative, so colour-vision
separation matters less for them than for data — but a system with two
unrelated colour vocabularies is how a design drifts. One palette.

---

## 4. Token work, in order

1. **Surfaces** — `--background` becomes light grey; `--card` stays white. This
   is what makes panels read as panels rather than as page.
2. **Sidebar** — `--sidebar` to navy, then every dependent token. The active
   item, hover, and focus ring all need re-checking against the dark surface;
   they were tuned for a pale one.
3. **Accent tiles** — a filled-tile treatment drawing from the chart hues.
4. **Status pills** — a filled variant of `StatusBadge`.
5. **Radii and shadow** — the reference is rounder and flatter than the current
   card. One radius scale, one shadow step.

Contrast has to be re-checked after step 2, not assumed. Text that passed on a
pale blue sidebar says nothing about the same text on navy.

---

## 5. Build order

Tokens → shell (sidebar, navbar) → dashboard → the rest, route by route. Same
sequence as before, because it is still the sequence that avoids a global CSS
rewrite breaking every page at once.

The dashboard is the slowest route in the application — 648ms to first byte,
2687ms complete — so the three-column layout should keep the streaming structure
already in place: cards paint first, charts and calendar arrive behind their own
Suspense boundaries.

---

## 6. Open

- **The right-hand profile rail** has no equivalent today. It needs its own
  query, and it must respect employee visibility rules rather than assuming the
  viewer may see the fields shown in the reference.
- **The calendar widget** does not exist. `/leave/calendar` is a full page; this
  is a compact month view with day-state pills, which is a different component.
- **Quick actions** must be permission-filtered. The reference shows five; a
  given role will see fewer, and the row needs to look deliberate at any count.
- **The reference is a marketing screenshot of another vendor's product.** It is
  a layout reference. None of its branding, wording or imagery carries over.
