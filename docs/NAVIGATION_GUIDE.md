# Navigation guide

How the sidebar is built, what decides whether somebody sees an item, and the
rules for adding one.

---

## 1. One source

Every navigation item in the application comes from `src/config/navigation.ts`.
The sidebar, the mobile drawer and the command palette all read that file.
Nothing renders a hardcoded link into the chrome.

At commit `86a072b`: **11 groups, 71 items, 44 of them permission-gated.**

| Group | Contains |
|---|---|
| Overview | Dashboard, notifications |
| People | Employees, org chart, change requests, imports |
| Time & leave | Own leave and attendance, the calendar, then the admin side |
| Payroll | Runs, configuration, loans and advances |
| Talent | Recruitment, onboarding, performance, training, succession |
| Relations & safety | Policies, discipline, grievances, whistleblowing, HSE |
| Operations | Assets, expenses, helpdesk, engagement, offboarding, letters |
| Self-service | The eleven `/my/*` pages |
| Organisation | Companies, branches, departments, positions, grades |
| Insights | Reports and exports |
| Administration | Users and access, audit log, settings |

---

## 2. Ordering

Groups run roughly in the order a person meets them: what is happening now,
then the people, then the recurring cycles, then the exceptional processes,
then your own record, then the structures behind it all, then reporting, then
administration.

**Self-service sits deliberately in the middle, not at the bottom.** For most
of the workforce those eleven pages are the entire product. Burying them under
Organisation and Administration — which most people will never open — would
put the common case last.

Within a group, the employee's own view comes before the administrative one:
"My leave" above "Leave administration". Somebody with both permissions reaches
their own first, which is the more frequent errand.

---

## 3. Who sees what

An item declares an optional `permission`. The shell filters the tree against
the caller's permission set before rendering, so an item nobody may open is
never drawn.

**This is presentation, not security.** Hiding a link does not protect the
route. Every page independently calls `requirePermission`, and every table it
reads is behind row-level security. The nav filter exists so the sidebar is not
a wall of things you cannot use — not to keep anybody out.

The 27 ungated items are the ones everybody legitimately has: the dashboard,
notifications, and the self-service pages. `/my/concerns` is deliberately among
them — every employee must be able to raise a grievance or a whistleblowing
report, and the permission that governs *acting* on one is checked by the
handler pages instead.

---

## 4. Appearance

The sidebar is dark navy (`--sidebar`, `#202a70`), which inverts every token
layered on it. Sidebar text uses sidebar-scoped ink — `text-sidebar-foreground`
at 65% for inactive items and 75% for group labels — rather than the page's
foreground token, which would be near-black on navy.

A hairline separates groups. It reads as structure at a glance where extra
vertical space alone did not.

The active item is lit rather than merely bolded, so it is identifiable
without relying on weight.

On narrow screens the same tree renders in a drawer, which carries `bg-sidebar`
so it matches rather than appearing as a white sheet over a navy shell.

---

## 5. Adding an item

1. Add it to the group it belongs to in `src/config/navigation.ts`.
2. Give it a `permission` unless every authenticated person should see it.
3. Give it an icon key from `components/shell/nav-icons`.
4. Make the page call `requirePermission` for the same permission. The nav
   entry is not the gate.

Do not add a link directly to `sidebar-nav.tsx` or `mobile-nav.tsx`. They
render the config; an item added to one of them appears in that surface only
and goes missing from the other and from search.
