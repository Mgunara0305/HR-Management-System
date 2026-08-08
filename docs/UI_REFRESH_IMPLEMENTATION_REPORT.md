# UI refresh — implementation report

What was built, what was found along the way, and what is still open.

Covers commits `bf46f5c` … `86a072b`. Companion documents: the design system,
component guide, navigation guide, dashboard guide, chart colour guide,
responsive guide, accessibility report and frontend performance report.

---

## 1. What shipped

### Foundations

- **Design direction v2.** Navy sidebar, grey canvas, white panels. Colour
  moved into icon tiles and status pills rather than tinted section
  backgrounds. Supersedes the light-blue direction, which was built and then
  deliberately replaced.
- **Reserved token families.** Five `--status-*` pairs and seven `--chart-*`
  hues, in both themes. Distinct sets: a colour that means "critical" cannot
  also mean "series 4".
- **Chart palette module** with a semantic `SERIES` map, a six-hue categorical
  ceiling that throws rather than cycling, and a `NEEDS_SECOND_CHANNEL` list
  for the pairs that converge under colour vision deficiency.

### Primitives

| Component | Reach |
|---|---|
| `StatusBadge` | 73 files |
| `Callout` | 35 files |
| `DataTable` | 26 files |
| `FilterBar` | 1 file |
| `ChartCard` | 1 file |

### Dashboard

Three-column layout, stat cards with solid icon tiles, permission-filtered
quick actions, and a self-scoped rail carrying the profile card and a month
calendar.

### Sweeps

- **21 `format.ts` modules** converted from hardcoded Tailwind palette classes
  to status tones.
- **47 hand-rolled callout banners** replaced, in 28 distinct class strings for
  one design intent.
- **26 list pages** migrated onto `DataTable`.
- **Seven duplicate mobile-card blocks** deleted.

---

## 2. What the work found

Things that were already wrong, discovered because the sweep touched them.

**`--chart-2` through `--chart-5` were greyscale.** Four chart series rendering
as four indistinguishable greys.

**The `filled` status badge failed AA in dark mode** — 2.03–2.84:1 across all
five tones. It had been contrast-checked in light mode only, and the code
comment recorded the check without recording its scope. Fixed and guarded; see
the accessibility report.

**Eleven banners carried `role="alert"` on load-time content** — an assertive
live region announcing something already in the reading order.

**The audit log's pager rebuilt its query string from a hand-written list of
filter names.** Any filter added later and not added to that list would vanish
on page 2.

**Seven pages had drifted between their desktop and mobile layouts** —
different column order, different wording, and on `/assets` a different overdue
treatment.

**Several row bodies were quadratic.** Discipline filtered five arrays per
case; recruitment three per request; performance two per cycle; engagement
walked the whole attribute catalogue per row.

**A latent row-dropping bug on change requests.** The row body looked up a view
mid-render and did `return null` on a miss, which would silently drop a row and
leave the count above disagreeing with the list below.

**`todayIso()` was being called inside a row body** on improvement plans, so it
ran once per plan and could in principle straddle midnight partway down a list.

**The employee directory swallowed query errors.** `?page=9999` was recorded as
an unexplained known limitation. It is not mysterious: PostgREST answers a range
it cannot satisfy with `416 PGRST103` and both `data` and `count` come back
null, so `count ?? rows.length` read as a total of zero. The destructure ignored
`error`, so *any* failure on that query — not only an out-of-range one — reported
to the reader as "0 employees", which on the employee directory is a bad thing
to be wrong about. The page now clamps to the last real page and rethrows
anything that is not a range error. Checked by `scripts/verify-pagination.mjs`.

**Performance:** `auth.getUser()` on the hot path cost a round trip to the auth
server per request. Replaced with `auth.getClaims()`, which verifies locally.
Server time roughly halved on every route — dashboard 1899ms → 671ms. Detail in
the frontend performance report.

---

## 3. Mistakes made during the work

Recorded because the next person will hit the same ones.

**A whole-file regex deleted code.** A pattern matching the doc comment before
an interface backtracked past its own `*/` and swallowed the declarations in
between — re-export lines and several functions across nine modules. Caught on
typecheck, reverted, redone with a pattern that cannot span a comment boundary.
The rewritten version also throws when it fails to match, rather than silently
doing nothing.

**`perl -0pi -e` interpolated `$` in replacement strings three times**,
corrupting `${report.name}` and `${t}` inside template literals. Twice it
produced visibly broken output; once it produced a *plausible* wrong
measurement — a contrast script that read an undefined variable against itself
and reported 1.00:1. Use `Edit` for anything containing a template literal.

**A temporal dead zone error reached the browser.** A derived array called a
`const` arrow function declared forty lines below it. `tsc` and `eslint` both
passed; the page 500'd with "Cannot access 'U' before initialization". This is
the strongest argument for rendering each migrated page rather than trusting
the typecheck.

**Dead code was added.** `components/ui/states.tsx` exported `RestrictedState`
and `ErrorState`, neither of which was ever called — `EmptyState` in
`page-header` already covered every case that came up. Deleted once the sweep
that would have used it turned out not to need it.

**A routing check executed 15 real cron jobs**, accruing July leave for 51
employees and breaking 5 pgTAP assertions. Repaired with a SQL script; the
check was rewritten to read `vercel.json` against route source statically
rather than by calling anything.

**Deployment was assumed rather than verified.** Work was pushed to GitHub for
several sessions on the belief that Vercel would deploy it. The Vercel project
has no Git connection — every deployment is a manual `vercel --prod`. Nothing
shipped for 21 hours. See §5.

---

## 4. Verification

| Suite | Result |
|---|---|
| Unit | 222 passing across 17 files |
| Browser hydration | 148 checks, 8 roles |
| pgTAP | 709 assertions |
| Contrast | Every text pair AA, both themes |

Every migrated page was additionally rendered against a production build and
checked for row *and* card counts — a card block that silently rendered fewer
rows than its table would otherwise pass a visual check. Where a page showed an
empty state, that was confirmed as genuinely empty data rather than a broken
migration, by checking the all-statuses view and the server log.

Pages were verified as the role that actually holds the data: `/my/team` and
`/leave` prove nothing under the super administrator, who has no employee
record.

---

## 5. Deployment

The Vercel project `ihrms-staging` is **not connected to the GitHub
repository**. Pushes do not trigger deployments; every release so far has been
a manual `npx vercel --prod` from a developer machine.

Connecting it requires authorising the Vercel GitHub App against
`taranditdept-star/ihrms` in the Vercel dashboard — a browser step that cannot
be done from the CLI. `vercel git connect` fails with a permissions error until
that is granted.

Until then: **deploy manually after pushing.**

---

## 6. Still open

**Documentation and testing**

- Screen-reader testing with a person who uses one (R-039). Everything else
  R-038 listed is now covered by `scripts/verify-accessibility.mjs` — 30
  assertions, all passing. It found one real gap, `prefers-reduced-motion`,
  which the stylesheet had never handled.

**Code**

- `FilterBar` and `ChartCard` have one consumer each — either adopt more widely
  or fold back into the caller.

**Infrastructure, unchanged by this work**

- Backup restore drill (§8) and monitoring (§9) remain blocked on
  infrastructure access.
- The 17 payroll commissioning blockers remain enforced and unaffected. The
  uncommissioned-rates disclaimer was strengthened from amber to critical
  during the callout sweep.

---

## 7. What this refresh does not claim

It is engineering completion of the interface brief, not production readiness.
External commissioning, UAT and the infrastructure items above are all
outstanding, and nothing here changes that.
