# UI component guide

Which shared component to reach for, what each one guarantees, and the rules
that are not obvious from the type signature.

Counts in this document were taken from the tree at commit `86a072b` with
`grep -rl`. They are there so a later reader can tell whether a component
actually caught on or quietly didn't.

---

## 1. The shared set

| Component | Where | Files using it |
|---|---|---|
| `PageHeader` / `EmptyState` | `components/shell/page-header` | 101 |
| `StatusBadge` | `components/ui/status-badge` | 73 |
| `Callout` | `components/ui/callout` | 35 |
| `DataTable` | `components/data/data-table` | 26 |
| `FilterBar` / `FilterSelect` | `components/data/filter-bar` | 1 |
| `ChartCard` | `components/charts/chart-card` | 1 |

Two of those numbers are honest problems rather than achievements — see §7.

---

## 2. `StatusBadge`

A status, shown the same way everywhere.

```tsx
<StatusBadge status="approved" />
<StatusBadge {...claimStatusStyle(claim.status)} />
<StatusBadge status={row.status} label="Escalated to appeal" tone="warn" />
```

**Three rules hold.**

**Colour is never the only channel.** Every badge carries an icon and the word
itself. That is what makes it survive colour vision deficiency, greyscale
printing and forced-colors mode.

**Status hues are reserved.** The five `--status-*` pairs are distinct from the
chart palette. A colour that means "critical" cannot also mean "series 4".

**The mapping lives in one place per vocabulary.** `toneOf` covers the statuses
shared across the schema. Domain vocabularies declare their own tones in their
`format.ts` — see §3.

### Variants

`soft` (default) is a pale surface with coloured ink; correct in a dense table
where a column of solid pills would shout. `filled` is the solid pill, for
where the status is the point of the row rather than one column among nine.

---

## 3. Domain `format.ts` modules

There are 21 of them. Each exports `BadgeStyle` as `{ status, label, tone }` —
exactly `StatusBadge`'s prop set — so a call site is:

```tsx
<StatusBadge {...findingStyle(allegation.finding)} />
```

**Tones are declared per map, not looked up globally.** The shared `toneOf`
keys on the word alone, and the words are not portable:

| Word | In discipline | In grievances |
|---|---|---|
| `not_upheld` | the employee was **cleared** — good | the complaint was **rejected** — neutral |

`upheld` flips inside a single module: a finding upheld is critical, an appeal
upheld is a good outcome for the same person. `active` is good in the shared
map and a live sanction on somebody's record in discipline.

A global map would have to pick one and be wrong on the other. That is the
whole reason for the per-map layer, and it is why 74 of the 89 domain statuses
would have collapsed to the same grey pill if `StatusBadge` had simply been
swapped in.

---

## 4. `Callout`

A short standing note: what is outstanding, what has been done, what somebody
should know before acting.

```tsx
<Callout>3 items still need a decision.</Callout>
<Callout tone="good" live>Saved.</Callout>
<Callout tone="critical" size="lg" className="border-2">…</Callout>
<Callout icon={Paperclip}>Receipt missing.</Callout>
```

**Not `Alert`.** The stock component hardcodes `role="alert"`, an assertive
live region. That is right for something appearing in response to an action and
wrong for a banner present at page load, where it either announces nothing
useful or interrupts. Eleven banners carried `role="alert"` on server-rendered
load-time content before this existed.

`Callout` is a paragraph in the reading order by default. Pass `live` for the
cases that genuinely appear later — a form success, a duplicate check as you
type, the one-time whistleblowing receipt.

**The icon is not optional.** There is no prop to remove it. `icon` overrides
the tone's default where the domain has something more specific to say.

---

## 5. `DataTable`

One table, used everywhere, that stays a server component. Sorting and paging
are links, not click handlers, so a list page needs no `"use client"` and does
not ship its rows to the browser twice.

```tsx
<DataTable
  columns={[{ key: "name", header: "Name", cell: (r) => r.name }]}
  rows={rows}
  rowKey={(r) => r.id}
  params={params}
  searchParams={searchParams}
  pathname="/employees"
  total={total}
  caption="Employees"
/>
```

### What it gives you that hand-rolling did not

**One source for both layouts.** Below `sm` the same column list renders as
stacked cards. Seven pages had a *separately written* mobile block before this;
they had drifted — different column order, different wording, and on assets a
different overdue treatment from the desktop table.

**Paging that keeps the filters.** `buildTableHref` copies whatever is already
on the URL. The audit log previously rebuilt its query string from a
hand-written list of filter names, so any filter added later and not added to
that list would vanish on page 2.

**A disabled pager control is a `<span>`, not a dead link.** A link that goes
nowhere is still focusable and still announced as a link.

### Rules that bite

**Never set `rowHref` when a column renders a link or a button.** It wraps the
card in an `<a>`, and an anchor inside an anchor is invalid HTML — the parser
splits it, the DOM stops matching what React rendered, and hydration fails with
#418. That exact pairing broke `/employees` once.

**Resolve lookups into a derived row array, not inside cells.** A column list
has no equivalent of the old row body, so anything written in a cell runs once
per column per render. Several pages were doing full array scans per row:
discipline scanned five arrays per case, recruitment three per request,
performance two per cycle.

**Watch declaration order.** A derived array that calls a `const` arrow
function declared below it is a temporal dead zone error at render — the page
500s and neither `tsc` nor `eslint` catches it. This happened on `/assets`.

**`rowClassName`** applies to the card as well as the row, so emphasis survives
on a phone. The tint must only ever repeat something the row already says in
words.

---

## 6. When *not* to use `DataTable`

Six files still use the raw `<Table>` primitives, correctly. They are
sub-tables inside a record — claim lines, rating components, per-template
tasks, per-policy version history, per-inspection findings, profile history.
Paging, search and a mobile card layout would all be dead weight on a
five-row list nested in a card.

The distinction is whether the table *is* the page or belongs to one record on
it.

---

## 7. Known gaps

**`FilterBar` has one consumer** (`/employees`). It works, but a primitive with
a single caller is not yet a primitive — either the other list pages need
filtering and should get it, or this should fold back into that page.

**`ChartCard` has one consumer.** Same question, lower stakes.

**Removed:** `components/ui/states.tsx` exported `RestrictedState` and
`ErrorState`, added during this refresh and never adopted. `EmptyState` in
`page-header` covered every case that came up. Deleted rather than left to look
like part of the system. The distinction it was reaching for is still worth
making in wording — "no records", "not yours to see" and "this failed" imply
different actions — but that belongs in the copy passed to `EmptyState`, not in
components nobody calls.
