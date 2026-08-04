# Frontend performance report

```bash
npm run build && npx next start -p 3100
node scripts/perf-baseline.mjs --label after --compare before
```

Raw figures in [perf/before.json](perf/before.json) and [perf/after.json](perf/after.json).

**Server time on every route roughly halved.** One cause, two call sites.

---

## 1. How this was measured, and what it excludes

Against a **local production build**, signed in as a real user. Localhost removes
the network, so what remains is application time. The hosted database is still
remote — the round trip to it measured **263ms p50** — and that latency is the
subject of this report rather than an error in it.

Seven samples per route after a discarded warm-up, median reported. Both a full
document load and a client-side navigation (`RSC: 1`) were measured, because
they are different requests and the complaint was about the second.

Staging was not used: it was unreachable during this work for reasons unrelated
to the application, recorded in [STAGING_ENVIRONMENT.md](STAGING_ENVIRONMENT.md).

---

## 2. Baseline

| Route | TTFB | Total | KB |
|---|---:|---:|---:|
| Dashboard | 1899 | 4405 | 281 |
| Employee directory | 1059 | 1634 | 177 |
| Employee profile | 1256 | 1588 | 104 |
| Leave | 1207 | 1242 | 78 |
| Attendance | 1060 | 1065 | 78 |
| Approvals | 1033 | 1040 | 83 |
| Payroll | 1092 | 1095 | 94 |
| Reports | 1090 | 1128 | 214 |
| AI assistant | 1053 | 1060 | 94 |
| Settings | 1223 | 1232 | 102 |

The shape is the finding. **Every route had a floor near 1030ms regardless of
what it displays.** `/approvals` and `/assistant` are nearly empty pages and
cost the same as the employee directory. A floor that does not vary with content
is not the pages; it is the shell.

At 263ms per round trip, 1030ms is **just under four sequential round trips**
before any page code runs.

---

## 3. Root cause

`supabase.auth.getUser()` was called **twice on every request** — once in
`src/proxy.ts` and again in `getAccessContext()`.

That call is not a local check. It sends the token to the Supabase Auth server
and waits. Measured on this project:

| | |
|---|---:|
| `getUser()` | **305.6ms** |
| `getClaims()` | **0.9ms** |

A factor of 340. `getClaims()` verifies the JWT's signature against the
project's published signing keys, locally. This project uses asymmetric keys, so
no network call is needed to establish that a token is genuine.

`getAccessContext` is wrapped in React's `cache()`, which deduplicates within a
single request — it does not and cannot deduplicate across them. Every
navigation is a fresh request, so every navigation paid twice.

**Client-side navigation was as slow as a cold page load**, which is what
confirmed it. If only the initial load were expensive, moving between modules
would be cheap; instead `/attendance` cost 1404ms as an RSC navigation against
1049ms as a document.

Two things that were *not* the cause, checked before changing anything:

- `getActiveCompany()` looks like a per-navigation query and is not one. It
  reads a cookie and searches an array already in memory.
- Route-level loading feedback was not missing. A `loading.tsx` already sits at
  the authenticated route-group root, which is the position that covers all 113
  routes.

---

## 4. The change

`getUser()` → `getClaims()` at both call sites.

This is not a weaker check, and the distinction matters. `getSession()` would be
the unsafe option — it trusts the cookie and verifies nothing. `getClaims()`
verifies the signature cryptographically; it simply does so against the JWKS
instead of by asking the server.

In the proxy the decision being made is a *redirect*, not an authorisation. The
gates are downstream and unchanged: `getAccessContext()` builds the permission
set, every server action passes through `requirePermission`, and row level
security is forced on all 285 tables. A wrong answer in the proxy sends someone
to the login page or lets them reach a route that then refuses them. It cannot
expose a row.

---

## 5. Result

| Route | Before | After | |
|---|---:|---:|---:|
| Dashboard | 1899ms | **671ms** | −65% |
| Employee directory | 1059ms | 550ms | −48% |
| Employee profile | 1256ms | 585ms | −53% |
| Leave | 1207ms | 527ms | −56% |
| Leave calendar | 1030ms | 549ms | −47% |
| Attendance | 1060ms | 538ms | −49% |
| Approvals | 1033ms | 730ms | −29% |
| Payroll | 1092ms | 690ms | −37% |
| Performance | 1057ms | 532ms | −50% |
| Recruitment | 1101ms | 532ms | −52% |
| Reports | 1090ms | 537ms | −51% |
| AI assistant | 1053ms | 524ms | −50% |
| Notifications | 1218ms | 511ms | −58% |
| Settings | 1223ms | 515ms | −58% |
| Users and access | 1116ms | 556ms | −50% |
| Org chart | 1145ms | 576ms | −50% |

Dashboard total load fell from 4405ms to 2176ms.

Verified unchanged afterwards: **401 live checks across eleven harnesses, 148
browser hydration checks across eight roles, 124 unit tests** — every one of
which exercises sign-in, role filtering, direct-URL denial and cross-company
isolation. Build, lint and strict typecheck clean.

---

## 6. What is still slow, and why

**A ~520ms floor remains**, and it is the same shape as before: roughly two
round trips. One is the permission and profile load in `getAccessContext`
(`Promise.all` of three queries, so one trip), the other is the page's own data.

Reducing it further means not asking the database for the same permission set on
every navigation. That is cacheable in principle and dangerous in practice —
it is per-user authorisation data, and a stale or cross-contaminated entry is a
security failure rather than a slow page. It has deliberately not been attempted
here.

**The dashboard remains the outlier** at 671ms TTFB and 2176ms total. It fans
out to many independent metrics. Streaming those sections behind their own
Suspense boundaries would let the page paint before the slowest finishes, and is
the obvious next step.

**These figures do not include the network.** A user in Harare adds their round
trip to every number. The application component is what was measured and what
was fixed.

---

## 7. Not yet done

Named in the brief, not addressed by this change: bundle splitting and dynamic
imports, per-section streaming, server-side pagination audit, N+1 review across
domain queries, and prefetch behaviour. Each needs its own measurement rather
than being assumed to help.
