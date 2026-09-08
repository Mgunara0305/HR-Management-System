/**
 * The spoken script for the HR training video.
 *
 * Written to be *heard*, not read: short sentences, no parentheticals, no
 * semicolons, and nothing that depends on seeing punctuation.
 *
 * The video is paced to this, not the other way round — each scene is held for
 * exactly as long as its line takes to say. Change a line here and the video's
 * timing follows.
 *
 * ## Length is a constraint, not an afterthought
 *
 * The first version ran to twenty minutes because it explained every module at
 * equal length. Nobody watches twenty minutes of training before starting, so
 * it explained everything and taught nothing.
 *
 * This one is about eight. The rule used for cutting: **the things HR does on
 * day one are kept in full, the things they will discover later are named and
 * left**. Setting up a company, registering somebody, and the three warnings
 * that matter are unabridged. Recruitment through to letters is a sentence
 * each, grouped, because knowing a module exists is enough to go and open it.
 *
 * ## What is deliberately not filmed
 *
 * Grievances, disciplinary cases and whistleblowing are named but their detail
 * screens are never opened, and the narration says why.
 */

export const NARRATION = [
  {
    key: "intro",
    kind: "card",
    caption: "Getting started with IHRMS",
    text:
      "Welcome to the Ensign Holdings human resources system. " +
      "This is everything you need to start using it. " +
      "Your sign in details come separately. Never share them.",
  },
  {
    key: "signin",
    route: "/login",
    caption: "Signing in",
    text:
      "Sign in with your work email and the password sent to you. " +
      "There is no public sign up. Accounts are created for you.",
  },
  {
    key: "switcher",
    route: "/dashboard",
    caption: "The company switcher",
    ring: '[aria-label="Switch company"]',
    text:
      "This is the most important control on the screen. " +
      "It sets which company you are working in. " +
      "Every number and every list below it answers for that company alone.",
  },
  {
    key: "group",
    caption: "Ensign Holdings covers the whole group",
    openSwitcher: true,
    text:
      "The group is a tree. Ensign Holdings at the top shows everything. " +
      "Choose a parent and you see everything under it. Choose one company and you see only that.",
  },
  {
    key: "switch",
    caption: "Switch to the company you are working in",
    switchTo: true,
    text: "Always start by switching to the company you are working in.",
  },
  {
    key: "dashboard",
    route: "/dashboard",
    caption: "The dashboard",
    scroll: 400,
    text:
      "The dashboard is your morning summary. Who is in, who is absent, who is on leave. " +
      "Below that, headcount and contracts expiring. " +
      "Every tile is a link to the list it counted.",
  },

  // ------------------------------------------------------- setting up ----
  {
    key: "setup-intro",
    caption: "Before you can add anybody",
    text:
      "A new company starts empty, and you cannot add a person to nothing. " +
      "You need a branch, a department, a grade and a position first. " +
      "We will make all four now.",
  },
  {
    key: "branch",
    route: "/organisation/branches",
    caption: "One — a branch",
    dialog: "branch",
    text: "A branch is a place the company operates from. Give it a name and a short code.",
  },
  {
    key: "department",
    route: "/organisation/departments",
    caption: "Two — a department",
    dialog: "department",
    text: "A department is a functional unit. Sales, Finance, Operations. Place it under the branch.",
  },
  {
    key: "grade",
    route: "/organisation/grades",
    caption: "Three — a grade",
    dialog: "grade",
    text:
      "A grade ranks posts and carries the salary band and notice period. " +
      "A lower level number is more senior.",
  },
  {
    key: "position",
    route: "/organisation/positions",
    caption: "Four — a position",
    dialog: "position",
    text:
      "A position is a post in the structure. " +
      "People are appointed to positions, and that is how the organisation chart draws itself.",
  },

  // --------------------------------------------------- adding a person ----
  {
    key: "employees-empty",
    route: "/employees",
    caption: "Now you can add people",
    text:
      "The directory is empty until you add somebody. " +
      "New employee starts a registration in six steps. You can stop after any step.",
  },
  {
    key: "reg1",
    caption: "One of six — personal details",
    wizard: 1,
    text:
      "Step one is who the person is. Only first name and surname are required. " +
      "On save it checks for duplicates against identity number, passport, email and phone.",
  },
  {
    key: "reg2",
    caption: "Two of six — the job",
    wizard: 2,
    text:
      "Step two is the job. Branch, department, position and grade, all of which you just created. " +
      "This is why the setup comes first. Then employment type and start date.",
  },
  {
    key: "reg345",
    caption: "Three, four and five — all optional",
    wizard: 345,
    text:
      "Steps three, four and five are qualifications, family and documents. " +
      "All optional. Add them now or later from the profile.",
  },
  {
    key: "reg6",
    caption: "Six of six — review",
    wizard: 6,
    text: "Step six shows everything you entered before it becomes real.",
  },
  {
    key: "finalise",
    caption: "Finalise",
    wizard: "finalise",
    text:
      "Finalising allocates the employee number and activates the record. " +
      "It asks you to confirm, because this is not a draft save.",
  },
  {
    key: "profile",
    caption: "Registered",
    wizard: "profile",
    scroll: 340,
    text:
      "And there they are, with a number allocated automatically. " +
      "This profile is the centre of everything else about them.",
  },
  {
    key: "directory",
    route: "/employees",
    caption: "The directory",
    text:
      "Search, filter and sort. Your choices stay in the web address, so you can send a colleague the exact view.",
  },
  {
    key: "orgchart",
    route: "/employees/org-chart",
    caption: "The organisation chart",
    text:
      "The organisation chart is drawn from the positions people hold, so it can never disagree with the directory.",
  },
  {
    key: "imports",
    route: "/employees/imports",
    caption: "Adding many people at once",
    text:
      "For a whole company, do not use the wizard for each person. Use Imports. " +
      "Upload a spreadsheet, map your columns, and every row is validated before anything is saved.",
  },

  // ------------------------------------------------------ time and leave --
  {
    key: "leave-admin",
    route: "/leave/admin",
    caption: "Leave",
    text:
      "Here you set leave types, entitlement per grade and the working calendar. " +
      "Balances are never typed in. They accrue automatically, and every movement is a line you can read back.",
  },
  {
    key: "approvals",
    route: "/approvals",
    caption: "Approvals",
    text:
      "Everything waiting on you, in one place. Leave, cancellations, attendance corrections, change requests. " +
      "Every decision is recorded with your name and the reason.",
  },
  {
    key: "attendance",
    route: "/attendance/admin",
    caption: "Attendance",
    text:
      "The whole company for one day. Absences are detected overnight. " +
      "Staff cannot edit their own attendance. They raise a correction and you approve it.",
  },

  // ------------------------------------------------------------ payroll --
  {
    key: "payroll",
    route: "/payroll",
    caption: "Payroll — read this one carefully",
    text:
      "Payroll reads attendance and leave and produces a run. " +
      "Listen to this part. Payroll can calculate, but it cannot be approved, locked, paid or turned into payslips. " +
      "Seventeen controls prevent it, because the twenty twenty six tax tables have not been authorised. " +
      "That is deliberate.",
  },

  // ------------------------------------------------- the rest, grouped ----
  {
    key: "talent",
    route: "/recruitment",
    caption: "Recruitment, onboarding, performance, training, succession",
    text:
      "Five modules follow a person through their career. " +
      "Recruitment runs a vacancy to an offer. Onboarding is a checklist for a new starter. " +
      "Performance holds review cycles. Training warns you before certificates expire. " +
      "And succession names who could step into a critical role.",
  },
  {
    key: "relations",
    route: "/relations/grievances",
    caption: "Policies, relations and safety",
    text:
      "Policies records who acknowledged which version. " +
      "Employee relations covers grievances, discipline and whistleblowing. These are the most restricted records in the system, and this video does not show any. " +
      "Safety records incidents and inspections, and anyone can report a concern anonymously.",
  },
  {
    key: "operations",
    route: "/assets",
    caption: "Assets, expenses, helpdesk, offboarding, letters",
    text:
      "Assets is the property register, and anything still held shows up when somebody leaves. " +
      "Expenses handles claims at the rate that applied on the day. " +
      "Helpdesk is where staff ask you questions. " +
      "Offboarding manages an exit. And Letters generates confirmations and contracts.",
  },
  {
    key: "reports",
    route: "/reports",
    caption: "Reports",
    text:
      "Headcount, joiners and leavers, contracts expiring, leave balances. " +
      "Every report runs as you, so it can only contain rows you are allowed to see.",
  },

  // -------------------------------------------------------- administration --
  {
    key: "users",
    route: "/admin/users",
    caption: "Users and access",
    text:
      "Create the account, give it a role, scope it to a company. " +
      "The role decides what somebody can do. The scope decides which companies they see.",
  },
  {
    key: "audit",
    route: "/admin/audit",
    caption: "The audit log",
    text:
      "Every sensitive change is written here permanently. " +
      "It cannot be edited or deleted by anybody, including you. " +
      "That is your protection, and it is also why to be careful. Everything you do carries your name.",
  },
  {
    key: "settings",
    route: "/settings",
    caption: "Settings",
    text:
      "Tax rates, thresholds and policy figures, each with the date it takes effect. " +
      "None of them are buried in the software, so they can be corrected when the law changes.",
  },
  {
    key: "selfservice",
    route: "/my/profile",
    caption: "What your staff see",
    text:
      "Finally, the self service menu at the bottom of the sidebar. " +
      "That is an employee's own view. Their profile, leave, attendance and payslips, and nothing else. " +
      "It is empty here because an administrator has no employee record. It works the same on a phone.",
  },
  {
    key: "closing",
    kind: "card",
    caption: "Before you start",
    text:
      "Four things. Your login details come separately. Never share them. " +
      "Payroll cannot be paid until the tax tables are authorised. " +
      "Add people with New employee, or in bulk with Imports. " +
      "And everything you change is in the audit log permanently.",
  },
];
