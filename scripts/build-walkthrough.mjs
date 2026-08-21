/**
 * Build the system walkthrough page from the captured screens.
 *
 *   node scripts/capture-walkthrough.mjs <shots-dir>
 *   node scripts/build-walkthrough.mjs <shots-dir> <out.html>
 *
 * Images are inlined as data URIs because the published page has to be
 * self-contained. Narration is written to be read aloud, so the page doubles
 * as the script and shot list if somebody records this properly later.
 */
import { readFileSync, writeFileSync } from "node:fs";

const SHOTS = process.argv[2];
const OUT = process.argv[3];
if (!SHOTS || !OUT) {
  console.error("usage: node scripts/build-walkthrough.mjs <shots-dir> <out.html>");
  process.exit(1);
}

const img = (name) =>
  `data:image/png;base64,${readFileSync(`${SHOTS}/${name}.png`).toString("base64")}`;

const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Chapters, in running order. The numbering is the running order, not decoration. */
const CHAPTERS = [
  {
    time: "00:00",
    title: "What this is",
    lede: "An HR system for a group of companies, not for one.",
    narration: [
      "Ensign Holdings runs three operating companies. Most HR software assumes one employer, one payroll, one set of rules, and then asks you to buy three copies. This assumes the opposite: one system, three companies inside it, and a hard boundary between them that the database enforces rather than the screens.",
      "Everything you are about to see is one deployment. What changes between companies is who can see what, and the answer is decided below the application, in 916 row-level-security policies across 285 tables. A screen that forgets to filter by company still cannot return another company's rows.",
    ],
    stats: [
      ["285", "tables, row-level security forced on every one"],
      ["916", "security policies"],
      ["114", "permissions across 27 domains"],
      ["20", "roles, from employee to group HR director"],
    ],
  },
  {
    time: "00:40",
    title: "Signing in",
    shot: "public-login",
    route: "/login",
    narration: [
      "Work accounts only. There is no public sign-up, because an HR system has no members — it has employees, and they are created by HR, not by themselves.",
      "The session is a signed token verified against published keys on every request, which is why moving between pages costs under a millisecond of checking rather than a round trip to an authentication server.",
    ],
    points: [
      "No sign-up link, by design",
      "Password reset goes through the work address HR holds",
      "Everything past this point is scoped to who you are",
    ],
  },
  {
    time: "01:20",
    title: "One shell, three companies",
    shot: "administrator-dashboard",
    route: "/dashboard",
    narration: [
      "The company switcher at the top left is the single most important control in the system. It sets the company you are working in, and everything below it — every count, every list, every report — answers for that company only.",
      "The navigation on the left is not the same for everybody. It is built from your permission set, so a line manager does not see payroll configuration greyed out; they do not see it at all. There is no disabled-menu-item theatre.",
    ],
    points: [
      "Company switcher: Acacia Retail, Baobab Logistics, Mopani Foods",
      "Sidebar sections appear only where you hold the permission",
      "Quick actions are the things you came to do, above the numbers",
    ],
  },
  {
    time: "02:30",
    title: "The dashboard",
    shot: "administrator-dashboard",
    route: "/dashboard",
    narration: [
      "The numbers are grouped by the question they answer. Time and leave today is the operational picture — who is here, who is not, and what is waiting on somebody. Below it sits the people picture: headcount, joiners, contracts running out, probations ending.",
      "Every tile carries a small information mark. Behind it is the definition of that metric — what it counts, how, and what it deliberately excludes. A number on a dashboard without its definition is an argument waiting to happen.",
    ],
    points: [
      "Tiles are links: each one opens the list it counted",
      "The information mark gives you the metric's definition and caveats",
      "Charts load separately so the numbers are not held up by them",
    ],
  },
  {
    time: "03:30",
    title: "The people directory",
    shot: "administrator-employees",
    route: "/employees",
    narration: [
      "The directory is the spine of the system. Search, filter, sort and page all happen on the server and all live in the URL, which means any view you are looking at is a link you can send to somebody — and they will see it filtered by their own permissions, not yours.",
      "What you can see here is not a display rule. A line manager sees their own reports. An HR officer sees their company. The visibility question is answered once, in the database, and every screen inherits the answer.",
    ],
    points: [
      "Every filter is in the URL and therefore shareable",
      "The same link shows different rows to different people, correctly",
      "On a phone the table becomes cards rather than scrolling sideways",
    ],
  },
  {
    time: "04:30",
    title: "The organisation chart",
    shot: "administrator-org-chart",
    route: "/employees/org-chart",
    narration: [
      "Reporting lines, drawn from the same assignment records that drive everything else. There is no separate chart to maintain and no chance of it disagreeing with the directory, because it is the directory.",
      "Vacant positions appear in the structure rather than being invisible. A hole in an organisation chart is information.",
    ],
    points: [
      "Built from live assignments, not a maintained diagram",
      "Vacancies are shown, not hidden",
    ],
  },
  {
    time: "05:20",
    title: "Self-service: leave",
    shot: "employee-my-leave",
    route: "/leave",
    narration: [
      "This is what most people in the group will actually use. Their balance, their history, and a form to request time off.",
      "The balance is not a stored number that somebody keeps up to date. It is accrued by a scheduled job against the policy for that employee's company and grade, and every movement is a ledger entry you can read back. When somebody disputes a balance — and they will — there is a line-by-line answer.",
    ],
    points: [
      "Balance is a ledger, not a field somebody edits",
      "Accrual runs monthly against company policy",
      "Carry-forward expiry is a job, not a manual sweep",
    ],
  },
  {
    time: "06:00",
    title: "Self-service: attendance",
    shot: "employee-my-attendance",
    route: "/attendance",
    narration: [
      "The employee's own month. Clock-ins, hours worked, overtime, and anything flagged as needing an explanation.",
      "Corrections go through a request, not an edit. Somebody who can quietly change their own attendance record is somebody who can quietly change their own pay.",
    ],
    points: [
      "Corrections are requested and approved, never edited in place",
      "The record shows what was captured and what was changed",
    ],
  },
  {
    time: "06:40",
    title: "The approvals queue",
    shot: "hr-approvals",
    route: "/approvals",
    narration: [
      "Everything waiting on this person, in one place: leave requests, cancellations, attendance corrections, change requests. A manager should not have to remember which module has something pending in it.",
      "Approvals are recorded with who, when, and on what basis. The queue empties; the record does not.",
    ],
    points: [
      "One queue across every module that needs a decision",
      "Delegation exists for people who go on leave themselves",
    ],
  },
  {
    time: "07:20",
    title: "Attendance administration",
    shot: "hr-attendance-admin",
    route: "/attendance/admin",
    narration: [
      "The whole company for one day. This is the screen an attendance administrator opens every morning to see who is missing, who is late, and what needs chasing before it becomes a payroll problem.",
      "Absences are detected by a scheduled job overnight rather than by somebody noticing. The job writes to a ledger, and if it does not run, that is a monitored condition — because a job that silently stops is indistinguishable from a quiet week.",
    ],
    points: [
      "One day, whole company, filterable by status",
      "Overnight jobs detect absences and finalise the day",
      "Job failures are a monitored signal, not a surprise",
    ],
  },
  {
    time: "08:00",
    title: "Leave administration",
    shot: "hr-leave-admin",
    route: "/leave/admin",
    narration: [
      "Policy, not just processing. Leave types, entitlements per grade, accrual rules, public holidays and working calendars all live here, effective-dated, so a rule change applies from the date it was agreed rather than retroactively rewriting history.",
      "This is the difference between a system that records leave and a system that administers it.",
    ],
    points: [
      "Entitlement rules are configuration, effective-dated",
      "Working calendars differ per company",
      "Changing a rule does not rewrite last year",
    ],
  },
  {
    time: "08:40",
    title: "Payroll, and the gate it will not pass",
    shot: "payroll-payroll-runs",
    route: "/payroll",
    kind: "flag",
    narration: [
      "This is the most important screen in the walkthrough, and the reason is the two dashes in the Approved and Locked columns.",
      "Payroll here calculates. It reads the attendance and leave you have just seen, applies the statutory model, and produces a run. What it will not do is approve, lock, pay, or publish a payslip — because seventeen commissioning blockers stand in front of those actions, and they are enforced by database triggers rather than by a screen hiding a button.",
      "The blockers exist because no authorised 2026 PAYE schedule has been supplied. Until a named person signs off the statutory rates, the system refuses to commit the organisation to a figure. That refusal is the feature.",
    ],
    points: [
      "Status reaches Calculated and stops there",
      "Approve, lock, pay and publish call a commissioning assertion first",
      "Enforced in the database, so it holds however the request arrives",
      "Figures shown are fictional demonstration data",
    ],
  },
  {
    time: "09:50",
    title: "Recruitment",
    shot: "hr-recruitment",
    route: "/recruitment",
    narration: [
      "Requisition through to offer. Vacancies come from the same position records as the organisation chart, so a role you are recruiting for is the same object as the hole in the structure.",
      "Candidate data has its own retention rules, because a person who applied and was not hired has not agreed to be kept indefinitely. Retention runs are previewed, approved by a second person, and then executed — and anything the execution skipped is reported rather than swallowed.",
    ],
    points: [
      "Vacancies are positions, not free text",
      "Candidate retention is previewed, approved, then executed",
      "Skipped deletions are surfaced, never silent",
    ],
  },
  {
    time: "10:30",
    title: "Reports and exports",
    shot: "administrator-reports",
    route: "/reports",
    narration: [
      "Reports run as the person who asked for them. That sounds obvious and is the thing most systems get wrong: a report engine that runs with elevated rights will happily hand somebody a spreadsheet of rows they could never open in the interface.",
      "Large exports are queued and rendered by a worker, and the worker re-runs the report as the requester rather than as itself. Artefacts land in a private bucket under opaque paths, expire after a day, and are downloaded through one-minute signed links.",
    ],
    points: [
      "Every report runs under the requester's own permissions",
      "Export files expire, and the sweep that expires them is monitored",
      "Sensitive-category exports are an alertable event",
    ],
  },
  {
    time: "11:20",
    title: "Users, roles and permissions",
    shot: "administrator-admin-users",
    route: "/admin/users",
    narration: [
      "Twenty roles, a hundred and fourteen permissions, seventy of them marked sensitive. A role is a bundle of permissions, and a person's access is the union of their roles within the companies they are scoped to.",
      "Granting somebody a role that carries payroll approval, user management or role management is itself a monitored event that goes to the group HR director — not to engineering. That routing is deliberate: who can approve payroll is a governance question, not a technical one.",
    ],
    points: [
      "Roles are bundles; scope is per company",
      "Sensitive grants raise an alert to a named business owner",
      "Time-bounded assignments expire on their own",
    ],
  },
  {
    time: "12:10",
    title: "The audit log",
    shot: "administrator-audit",
    route: "/admin/audit",
    narration: [
      "Every sensitive change, appended and immutable. Not editable by the people it records, including administrators — the write path is a definer function and there is no update path at all.",
      "This is the screen a labour officer or an external auditor will ask for. It answers who changed what, when, and what the value was before.",
    ],
    points: [
      "Append-only; no update or delete path exists",
      "Records the previous value, not just the new one",
      "Losing a day of this cannot be reconstructed, which is why backups matter",
    ],
  },
  {
    time: "12:55",
    title: "Configuration, never code",
    shot: "administrator-settings",
    route: "/settings",
    narration: [
      "Statutory rates, thresholds, policy values and operational settings live in effective-dated configuration rows. Nothing in this list is a constant in a source file, and that is a rule the project holds to strictly: a tax band hardcoded in an application is a tax band nobody can change when the budget statement lands.",
      "Each value carries the period it applies from, so the system can calculate last quarter correctly after this quarter's rates change.",
    ],
    points: [
      "Effective-dated: the value in force is the newest one covering the date",
      "Statutory values require a named authorising source before they commission",
      "Scoped to the group or to one company",
    ],
  },
  {
    time: "13:45",
    title: "The same system, from an employee's side",
    shot: "employee-self-dashboard",
    route: "/dashboard",
    narration: [
      "The same dashboard, signed in as an employee rather than an administrator. Fewer tiles, because fewer permissions — and a right-hand rail that administrators do not get, showing this person their own record and their own month.",
      "That rail is deliberately self-scoped. It resolves the viewer's own employee record and reads only that. A panel in this position showing an arbitrary employee would have to answer the entire visibility question; scoped to self, there is no question to answer.",
    ],
    points: [
      "Navigation, tiles and rail all follow the permission set",
      "The rail shows only the viewer's own record, by construction",
      "Administrators have no employee record, so they get no rail",
    ],
  },
  {
    time: "14:30",
    title: "And on a phone",
    shot: "employee-mobile",
    route: "/dashboard",
    narration: [
      "Most people in a retail or logistics business are not at a desk. The same routes, the same permissions, the same data — tables become cards, the sidebar becomes a drawer with a proper focus trap, and nothing is hidden behind a horizontal scroll.",
      "This is the same page you saw a moment ago, at 390 pixels wide.",
    ],
    points: [
      "No separate mobile app to keep in step",
      "Tables reflow to cards rather than scrolling sideways",
      "Drawer traps focus and returns it, and Escape closes it",
    ],
    narrow: true,
  },
];

const ARCHITECTURE = [
  ["Next.js 16, App Router", "Server-rendered. Pages read data on the server under the viewer's own session, so a page cannot render rows the viewer could not fetch."],
  ["PostgreSQL 17, 285 tables", "Row-level security forced on all of them. 916 policies. The database is the authority on who sees what."],
  ["111 migrations", "The only source of truth for schema. Replayed into an empty database on every rehearsal, and reconciled object by object."],
  ["Supabase Auth, private storage", "Asymmetric signing keys verified locally. Documents live in private buckets reached only by short-lived signed links."],
  ["15 scheduled jobs", "Accrual, absence detection, attendance finalisation, reminders, export processing and retention sweeps — each writing to a ledger so a missed run is detectable."],
];

const ASSURANCE = [
  ["720", "pgTAP assertions against the database"],
  ["231", "unit tests"],
  ["148", "hydration checks across 8 roles"],
  ["30", "accessibility checks, both themes"],
  ["16", "operations load-tested to 10,000 employees"],
];

const NOT_READY = [
  ["Payroll cannot be commissioned", "blocked", "No authorised 2026 PAYE schedule has been supplied. Seventeen blockers stand in front of approval, locking, payment and payslip publication, and they stay."],
  ["Travel rates uncommissioned", "fail", "Three travel rates have no authorised source. The gate reports this as failing rather than assuming a number."],
  ["No point-in-time recovery", "blocked", "Measured worst-case recovery point is 48 hours, not the 24 the nightly schedule implies. Enabling PITR is a paid-tier decision with a budget owner."],
  ["Monitoring not routed", "open", "The signals and the health probe exist and are computable. No service is polling them and no recipient is named, so no alert has ever been received or acknowledged."],
  ["Load test is narrow", "open", "Sixteen operations pass at 10,000 employees, single-threaded and read-only, against generated data in one company. Concurrency and write throughput are unmeasured."],
  ["UAT not signed off", "open", "No user acceptance testing has been completed or signed."],
  ["No external security review", "open", "The internal review passes 31 checks. That is not the same as somebody independent having looked."],
  ["Data protection assessment", "open", "Not started. Required before real employee data enters the system."],
];

const chapterNav = CHAPTERS.map(
  (c, i) =>
    `<li><a href="#ch${i + 1}"><span class="idx-n">${String(i + 1).padStart(2, "0")}</span><span class="idx-t">${esc(c.title)}</span><span class="idx-time">${c.time}</span></a></li>`,
).join("\n");

const chapterBody = CHAPTERS.map((c, i) => {
  const n = String(i + 1).padStart(2, "0");
  const shot = c.shot
    ? `<figure class="shot${c.narrow ? " shot-narrow" : ""}">
         <div class="chrome"><span class="dot"></span><span class="dot"></span><span class="dot"></span><code>${esc(c.route ?? "")}</code></div>
         <img src="${img(c.shot)}" alt="${esc(c.title)} — ${esc(c.route ?? "")}" loading="lazy">
       </figure>`
    : "";
  const stats = c.stats
    ? `<dl class="stats">${c.stats
        .map(([v, l]) => `<div><dt>${esc(v)}</dt><dd>${esc(l)}</dd></div>`)
        .join("")}</dl>`
    : "";
  const points = c.points
    ? `<ul class="points">${c.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`
    : "";
  return `<section class="chapter${c.kind === "flag" ? " chapter-flag" : ""}" id="ch${i + 1}">
    <header class="ch-head">
      <span class="ch-n">${n}</span>
      <div>
        <h2>${esc(c.title)}</h2>
        <p class="ch-time"><code>${c.time}</code>${c.route ? ` · <code>${esc(c.route)}</code>` : ""}</p>
      </div>
    </header>
    ${c.lede ? `<p class="lede">${esc(c.lede)}</p>` : ""}
    ${c.narration.map((p) => `<p>${esc(p)}</p>`).join("\n")}
    ${stats}
    ${shot}
    ${points}
  </section>`;
}).join("\n");

const html = `<title>IHRMS Walkthrough</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,500;6..72,600;6..72,700&family=Public+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap">
<style>
  :root {
    --ground: #F4F6FA;
    --surface: #FFFFFF;
    --ink: #0F1834;
    --ink-2: #46506E;
    --muted: #6B7590;
    --rule: #DCE1EC;
    --accent: #2F5BEA;
    --accent-soft: #E8EEFE;
    --ok: #14684B;
    --warn: #9A5B12;
    --stop: #A32235;
    --flag-bg: #FFF8EC;
    --flag-rule: #E8C88A;
    --shadow: 0 1px 2px rgba(15,24,52,.06), 0 8px 24px rgba(15,24,52,.06);
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --ground: #0A0F22;
      --surface: #121A33;
      --ink: #E7EBF6;
      --ink-2: #AAB4CE;
      --muted: #8892AD;
      --rule: #263050;
      --accent: #7E9CFF;
      --accent-soft: #1B2547;
      --ok: #5FD3A6;
      --warn: #E5B265;
      --stop: #FF8A9B;
      --flag-bg: #1F1B12;
      --flag-rule: #5C4A22;
      --shadow: 0 1px 2px rgba(0,0,0,.4), 0 8px 24px rgba(0,0,0,.35);
    }
  }
  :root[data-theme="dark"] {
    --ground: #0A0F22;
    --surface: #121A33;
    --ink: #E7EBF6;
    --ink-2: #AAB4CE;
    --muted: #8892AD;
    --rule: #263050;
    --accent: #7E9CFF;
    --accent-soft: #1B2547;
    --ok: #5FD3A6;
    --warn: #E5B265;
    --stop: #FF8A9B;
    --flag-bg: #1F1B12;
    --flag-rule: #5C4A22;
    --shadow: 0 1px 2px rgba(0,0,0,.4), 0 8px 24px rgba(0,0,0,.35);
  }

  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--ground);
    color: var(--ink);
    font-family: "Public Sans", ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif;
    font-size: 17px;
    line-height: 1.65;
    -webkit-font-smoothing: antialiased;
  }
  code { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .82em; }
  a { color: var(--accent); }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 3px; }

  .wrap { max-width: 1240px; margin: 0 auto; padding: 0 24px 96px; }

  /* ---------------------------------------------------------- masthead -- */
  .masthead { padding: 88px 0 40px; border-bottom: 1px solid var(--rule); }
  .eyebrow {
    font-size: 12px; letter-spacing: .14em; text-transform: uppercase;
    color: var(--muted); font-weight: 600; margin: 0 0 18px;
  }
  .masthead h1 {
    font-family: Newsreader, Georgia, serif;
    font-weight: 600; font-size: clamp(40px, 6vw, 68px); line-height: 1.05;
    margin: 0 0 20px; letter-spacing: -.015em; text-wrap: balance;
  }
  .standfirst {
    font-size: clamp(18px, 2.2vw, 21px); color: var(--ink-2);
    max-width: 62ch; margin: 0 0 28px;
  }
  .meta { display: flex; flex-wrap: wrap; gap: 10px 28px; font-size: 14px; color: var(--muted); }
  .meta b { color: var(--ink); font-weight: 600; }

  .notice {
    margin: 32px 0 0; padding: 16px 20px; border-radius: 10px;
    background: var(--flag-bg); border: 1px solid var(--flag-rule);
    font-size: 15px; color: var(--ink); max-width: 78ch;
  }
  .notice strong { font-weight: 600; }

  /* ------------------------------------------------------------ layout -- */
  .cols { display: grid; gap: 56px; padding-top: 48px; }
  @media (min-width: 1000px) { .cols { grid-template-columns: 232px minmax(0,1fr); gap: 64px; } }
  /* Grid items default to min-width:auto, i.e. min-content, so the main column
     refused to shrink below the readiness table's 560px min-width and sized the
     whole single-column track to 560px at 390px wide. The table has its own
     overflow-x container; this lets the column ignore it. */
  .cols > * { min-width: 0; }

  .index { align-self: start; }
  @media (min-width: 1000px) { .index { position: sticky; top: 28px; max-height: calc(100vh - 56px); overflow-y: auto; } }
  .index h3 {
    font-size: 11px; letter-spacing: .14em; text-transform: uppercase;
    color: var(--muted); margin: 0 0 12px; font-weight: 600;
  }
  .index ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; }
  .index a {
    display: grid; grid-template-columns: 22px minmax(0,1fr) auto; gap: 8px; align-items: baseline;
    padding: 6px 8px; border-radius: 6px; text-decoration: none; color: var(--ink-2); font-size: 13.5px;
  }
  .index a:hover { background: var(--accent-soft); color: var(--ink); }
  .idx-n { font-family: "JetBrains Mono", monospace; font-size: 11px; color: var(--muted); }
  .idx-time { font-family: "JetBrains Mono", monospace; font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }

  /* ---------------------------------------------------------- chapters -- */
  .chapter { padding: 0 0 64px; }
  .chapter + .chapter { border-top: 1px solid var(--rule); padding-top: 56px; }
  .ch-head { display: flex; gap: 18px; align-items: baseline; margin: 0 0 20px; }
  .ch-n {
    font-family: Newsreader, Georgia, serif; font-size: 44px; font-weight: 600;
    line-height: 1; color: var(--rule); font-variant-numeric: tabular-nums;
  }
  .chapter h2 {
    font-family: Newsreader, Georgia, serif; font-weight: 600;
    font-size: clamp(26px, 3.4vw, 34px); line-height: 1.15; margin: 0 0 6px;
    letter-spacing: -.01em; text-wrap: balance;
  }
  .ch-time { margin: 0; font-size: 13px; color: var(--muted); }
  .chapter p { max-width: 66ch; margin: 0 0 16px; color: var(--ink-2); }
  .lede { font-size: 19px; color: var(--ink) !important; font-weight: 500; }

  .chapter-flag { background: var(--flag-bg); border-radius: 14px; padding: 40px 32px; border: 1px solid var(--flag-rule); }
  .chapter-flag + .chapter { border-top: 1px solid var(--rule); }
  .chapter-flag .ch-n { color: var(--flag-rule); }

  /* ------------------------------------------------------------- shots -- */
  .shot {
    margin: 28px 0; border-radius: 12px; overflow: hidden;
    border: 1px solid var(--rule); background: var(--surface); box-shadow: var(--shadow);
  }
  .shot-narrow { max-width: 340px; }
  .chrome {
    display: flex; align-items: center; gap: 6px;
    padding: 9px 14px; border-bottom: 1px solid var(--rule); background: var(--ground);
  }
  .chrome .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--rule); }
  .chrome code { margin-left: 10px; color: var(--muted); }
  .shot img { display: block; width: 100%; height: auto; }

  /* ------------------------------------------------------------ points -- */
  .points { margin: 20px 0 0; padding: 0; list-style: none; display: grid; gap: 8px; max-width: 66ch; }
  .points li { position: relative; padding-left: 22px; font-size: 15.5px; color: var(--ink-2); }
  .points li::before {
    content: ""; position: absolute; left: 4px; top: .62em;
    width: 6px; height: 6px; border-radius: 50%; background: var(--accent);
  }

  .stats { display: grid; gap: 18px; margin: 26px 0 0; padding: 0; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
  .stats div { border-left: 2px solid var(--accent); padding-left: 14px; }
  .stats dt {
    font-family: Newsreader, Georgia, serif; font-size: 30px; font-weight: 600;
    line-height: 1.1; font-variant-numeric: tabular-nums;
  }
  .stats dd { margin: 4px 0 0; font-size: 13.5px; color: var(--muted); line-height: 1.45; }

  /* -------------------------------------------------------- back matter -- */
  .band { border-top: 1px solid var(--rule); padding-top: 56px; margin-top: 8px; }
  .band h2 {
    font-family: Newsreader, Georgia, serif; font-weight: 600;
    font-size: clamp(26px, 3.4vw, 34px); margin: 0 0 8px; letter-spacing: -.01em;
  }
  .band > p { max-width: 66ch; color: var(--ink-2); margin: 0 0 28px; }

  .arch { display: grid; gap: 0; margin: 0; }
  .arch div { display: grid; gap: 4px 24px; padding: 18px 0; border-top: 1px solid var(--rule); }
  @media (min-width: 720px) { .arch div { grid-template-columns: 260px minmax(0,1fr); } }
  .arch dt { font-weight: 600; font-size: 15.5px; }
  .arch dd { margin: 0; color: var(--ink-2); font-size: 15.5px; }

  .assurance { display: grid; gap: 20px; grid-template-columns: repeat(auto-fit, minmax(140px,1fr)); margin: 0 0 8px; padding: 0; }
  .assurance div { background: var(--surface); border: 1px solid var(--rule); border-radius: 10px; padding: 18px; }
  .assurance dt { font-family: Newsreader, Georgia, serif; font-size: 32px; font-weight: 600; line-height: 1; font-variant-numeric: tabular-nums; }
  .assurance dd { margin: 6px 0 0; font-size: 13.5px; color: var(--muted); line-height: 1.45; }

  .tablewrap { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; min-width: 560px; font-size: 15px; }
  th, td { text-align: left; padding: 14px 16px 14px 0; border-bottom: 1px solid var(--rule); vertical-align: top; }
  th { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  td:first-child { font-weight: 600; width: 30%; }
  td:last-child { color: var(--ink-2); }
  .pill {
    display: inline-block; padding: 2px 9px; border-radius: 999px;
    font-size: 11.5px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase;
    white-space: nowrap;
  }
  .pill-blocked { background: color-mix(in oklab, var(--stop) 14%, transparent); color: var(--stop); }
  .pill-fail { background: color-mix(in oklab, var(--stop) 14%, transparent); color: var(--stop); }
  .pill-open { background: color-mix(in oklab, var(--warn) 16%, transparent); color: var(--warn); }

  footer { margin-top: 64px; padding-top: 28px; border-top: 1px solid var(--rule); font-size: 14px; color: var(--muted); max-width: 72ch; }

  @media (prefers-reduced-motion: reduce) {
    * { animation-duration: .01ms !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
  }
  html { scroll-behavior: smooth; }
</style>

<div class="wrap">
  <header class="masthead">
    <p class="eyebrow">Ensign Holdings · Intelligent HR Management System</p>
    <h1>A walk through the system, screen by screen</h1>
    <p class="standfirst">
      Nineteen chapters, about seventeen minutes if you read it aloud. Every screen
      below is a real capture of the running application signed in as the role named,
      not a mock-up — and the last chapter is the one that says what is not ready.
    </p>
    <div class="meta">
      <span><b>Build</b> v0.9.4</span>
      <span><b>Captured</b> 21 August 2026</span>
      <span><b>Roles shown</b> administrator, HR, payroll, employee</span>
      <span><b>Data</b> fictional</span>
    </div>
    <p class="notice">
      <strong>This is not a production system.</strong> Payroll cannot be approved,
      locked, paid or published — seventeen commissioning blockers prevent it and are
      meant to. The companies, people and figures shown are fictional development
      data. The last chapter lists every gate still standing between this build and go-live.
    </p>
  </header>

  <div class="cols">
    <nav class="index" aria-label="Chapters">
      <h3>Running order</h3>
      <ol>
${chapterNav}
        <li><a href="#underneath"><span class="idx-n">20</span><span class="idx-t">What's underneath</span><span class="idx-time">15:20</span></a></li>
        <li><a href="#notready"><span class="idx-n">21</span><span class="idx-t">What is not ready</span><span class="idx-time">16:20</span></a></li>
      </ol>
    </nav>

    <main>
${chapterBody}

      <section class="band" id="underneath">
        <h2>What's underneath</h2>
        <p>
          Four things carry the weight, and one principle ties them together: the
          database is the authority. Screens are a convenience over it, never the
          thing enforcing the rules.
        </p>
        <dl class="arch">
${ARCHITECTURE.map(([k, v]) => `          <div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("\n")}
        </dl>
        <h3 style="font-family:Newsreader,Georgia,serif;font-weight:600;font-size:21px;margin:40px 0 16px;">What has been checked</h3>
        <dl class="assurance">
${ASSURANCE.map(([v, l]) => `          <div><dt>${esc(v)}</dt><dd>${esc(l)}</dd></div>`).join("\n")}
        </dl>
      </section>

      <section class="band" id="notready">
        <h2>What is not ready</h2>
        <p>
          Engineering completion is not production readiness, and a walkthrough that
          ends on the features would be misleading. The go-live register tracks twenty
          blocking gates. Six pass, one fails, and thirteen have no evidence — most of
          them needing a person, an authority or a budget rather than more code.
        </p>
        <div class="tablewrap">
          <table>
            <thead><tr><th>Gate</th><th>State</th><th>Why</th></tr></thead>
            <tbody>
${NOT_READY.map(([g, s, w]) => `              <tr><td>${esc(g)}</td><td><span class="pill pill-${s}">${s === "fail" ? "failing" : s === "blocked" ? "blocked" : "no evidence"}</span></td><td>${esc(w)}</td></tr>`).join("\n")}
            </tbody>
          </table>
        </div>
      </section>

      <footer>
        Captured from the running application on 21 August 2026 at build v0.9.4.
        Screens showing grievance, disciplinary, medical and bank detail exist in the
        system and are deliberately absent here — a walkthrough is something you hand
        to people, and those categories are the ones this project is most careful
        about. Every company, person and figure shown is fictional development data.
      </footer>
    </main>
  </div>
</div>
`;

writeFileSync(OUT, html, "utf8");
const kb = Math.round(Buffer.byteLength(html) / 1024);
console.log(`wrote ${OUT} — ${kb}KB, ${CHAPTERS.length} chapters, ${CHAPTERS.filter((c) => c.shot).length} screens`);
