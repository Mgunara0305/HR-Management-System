# Browser hydration verification (R-030)

```bash
npx next start -p 3000          # in one shell
node scripts/verify-hydration.mjs
```

**148 checks across 8 roles, 0 failures.**

---

## 1. Why this needed its own harness

The other eleven live harnesses talk HTTP and read the response body. That
proves the server renders the right rows for the right person, which is most of
what matters — and proves nothing at all about whether the page works once it
reaches a browser.

A Next.js page that never hydrates looks completely normal. The markup is
there, the text is right, the buttons are drawn. Nothing happens when you click
them. No test that reads HTML can tell the difference.

## 2. What "hydrated" means here

Not a guess and not a screenshot. React attaches a `__reactFiber$` property to
every DOM node it owns, so the presence of that key on a node **inside the page
content** is direct evidence that the client took ownership of it.

The harness separates three things, because they fail independently:

| Check | Why separately |
|---|---|
| The page hydrates at all | The shell can hydrate while the body does not |
| The page body hydrates | Nodes under `<main>`, not the sidebar |
| Interactive controls are live | Every `button`, `input`, `select`, `textarea` is React-owned |

It also asserts the route **exists** before any of that, because a 404 page
hydrates perfectly well. Without that assertion the suite reported success for
`/audit`, a route that does not exist — the real path is `/admin/audit`.

## 3. How sessions are established

Through `scripts/dev-auth-link.mjs`, which mints a one-time `/auth/confirm`
URL — the application's own passwordless flow, provided so that seeded
`.example` accounts work without email delivery. No password is typed into any
field.

## 4. What was actually wrong before

R-030 had been open since Phase 8 on the belief that the in-app browser "could
not hydrate any page". That was true, and the cause was the browser pane, not
the application.

The pane reports `document.visibilityState === 'hidden'` and **never fires
`requestAnimationFrame`**. React hydrates the layout and then defers the page
body to frame-scheduled work that never runs. The result is a page whose
sidebar is interactive and whose content is inert — indistinguishable, from
inside, from a genuinely broken application.

That was worth chasing rather than accepting. The sequence that settled it:

1. The Export button had no React fiber after 15 seconds of polling.
2. Every JavaScript chunk returned 200 — nothing failed to load.
3. `requestAnimationFrame` never fired; `MessageChannel` did.
4. The dashboard, loaded a different way, showed **485** hydrated nodes.

Point 4 is what proved it was the environment. The same application hydrated
fine when the page had been reached by a route that let it finish.

A real headless Chromium has a visible document and does not have the problem.

## 5. Coverage

Eight roles, each on the pages that are actually theirs — testing every role
against the same three pages would mostly measure the sidebar.

| Role | Pages |
|---|---|
| System Super Administrator | dashboard, employees, reports/headcount, settings |
| Group HR Administrator | dashboard, employees, recruitment/retention, reports |
| Company HR Manager | dashboard, employees, leave/admin, relations/discipline |
| Payroll Manager | dashboard, payroll, payroll/configuration |
| Line Manager | dashboard, my/team, approvals, leave |
| Employee | dashboard, leave, my/profile, my/payslips |
| Auditor | dashboard, reports, admin/audit |
| IT Administrator | dashboard, admin/users, notifications |

Per role, in addition to the per-page checks: no hydration mismatch, no
uncaught client exception, no failed network request.

## 6. One thing deliberately not counted

Next prefetches every visible link as an `_rsc` request and cancels the
in-flight ones the moment you navigate. Those arrive as `ERR_ABORTED` and are
the router working correctly. Counting them failed every page with a sidebar,
which was the harness's first result and was wrong.

## 7. What this still does not cover

- **Real user input.** The harness drives navigation, not clicking through a
  workflow. It proves controls are live; it does not prove a form submits.
- **Visual correctness.** Nothing here looks at pixels. Layout, contrast and
  responsive behaviour have their own audits.
- **Browsers other than Chromium.**
- **Slow connections.** Everything is local, so hydration timing here is a
  best case.

These belong to UAT, which is what [UAT_SCRIPTS.md](UAT_SCRIPTS.md) is for.
