# Dashboard design guide

What the dashboard is composed of, why it is laid out this way, and the rules
for adding to it.

---

## 1. Layout

```
┌─────────────────────────────────────────┬──────────────┐
│  Quick actions                          │  Profile     │
├─────────────────────────────────────────┤  card        │
│  Stat cards (4 across at xl)            ├──────────────┤
│  Stat cards (4 across at xl)            │  Month       │
├──────────────────────┬──────────────────┤  calendar    │
│  Charts              │  Charts          │              │
└──────────────────────┴──────────────────┴──────────────┘
```

The outer grid is `xl:grid-cols-[minmax(0,1fr)_20rem]` — a fluid main column
and a fixed 20rem rail.

**The rail collapses below `xl`, not below `lg`.** Under `xl` it stacks
underneath rather than squeezing the metric grids, which are the point of the
page. A 20rem rail taken out of a 1024px viewport leaves the stat cards too
narrow to read four across, and two across with a rail beside them is worse
than four across with the rail below.

---

## 2. The rail is self-scoped

The profile card and the month calendar show **the signed-in person's own**
data — their record, their leave, their attendance. Neither is filtered by the
company switcher and neither takes a permission.

That is deliberate. The main column answers "what is happening in the
business I am currently looking at"; the rail answers "what is happening to
me". Mixing the two scopes into one column is how somebody misreads their own
leave balance as a company figure.

---

## 3. Stat cards

A white card with a solid colour rounded-square icon tile, a large number, and
a small label beneath.

**The tile colour is decorative.** It comes from `decorativeHue(i)` — the
index in the row, cycled. It does *not* encode the metric's meaning, and it
must not be read as doing so. The heading above each grid already says which
group the numbers belong to, and the label under each number says which metric
it is.

This is the one place in the application where a chart hue is used without
semantic intent, which is why `decorativeHue` is a separate export from
`SERIES` and is documented as decoration only. Anything that *does* carry
meaning uses `SERIES` — see the chart colour guide.

**A stat card is a number, not a status.** If a figure needs a good/bad
reading, that belongs in a status pill or a callout, not in the tile colour.

---

## 4. Quick actions

Permission-filtered shortcuts to the things people start from the dashboard.
`QuickActions` takes the caller's permission set and renders only what they can
actually do, on the same reasoning as the sidebar filter: an action nobody may
perform should not be offered.

As with the nav, this is presentation. The action's own route re-checks.

---

## 5. Charts

Two per row at `lg`, one below it. Every chart goes through `ChartCard` and
draws its colours from `SERIES`, so a series means the same thing here as on
the reports pages.

Recharts is loaded through `next/dynamic` with `ssr: false`. `ResponsiveContainer`
measures the DOM to size itself, so server-rendering it produces markup that
cannot match what the browser then computes, and hydration fails. The plots are
split into `plots.tsx` and `plots-client.tsx` for exactly this reason — do not
merge them back.

---

## 6. Adding to the dashboard

**A new metric** goes in one of the existing stat grids. Do not start a third
grid without also giving it a heading; the grids are only legible because each
has one.

**A new chart** uses `ChartCard` and a `SERIES` key. If the entity has no
`SERIES` entry, add one there rather than passing a raw hue — the point of that
table is that a reader who learns "rose is people leaving" on this page does
not relearn it elsewhere.

**Nothing self-scoped goes in the main column,** and nothing company-scoped
goes in the rail. That boundary is the only thing keeping the two readings
apart.
