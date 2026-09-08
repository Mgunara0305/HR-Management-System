/**
 * The spoken script for the HR training video.
 *
 * Written to be *heard*, not read: short sentences, no parentheticals, no
 * semicolons, and nothing that depends on seeing punctuation. Numbers are
 * spelled where a synthesiser would otherwise run them together.
 *
 * The video is paced to this, not the other way round — each scene is held for
 * exactly as long as its line takes to say. That is why the text lives in its
 * own file: change a line here and the video's timing follows.
 *
 * `caption` is what appears burned into the frame. It is deliberately shorter
 * than the narration — a caption that repeats a whole paragraph is unreadable
 * at the speed it is spoken.
 *
 * ## What is deliberately not filmed
 *
 * Grievances, disciplinary cases, whistleblowing and medical records are
 * described but their detail screens are never opened. The system is empty at
 * the time of recording, so even the list pages hold nothing — but the habit
 * matters more than this one recording, because a video is the most
 * forwardable artefact there is.
 */

export const NARRATION = [
  {
    key: "intro",
    kind: "card",
    caption: "Getting started with IHRMS",
    text:
      "Welcome to the Ensign Holdings human resources system. " +
      "This video walks through every part of the system, in the order you will use it. " +
      "It is worth watching once all the way through before you start. " +
      "Everything you see is the real system, not a demonstration mock-up. " +
      "Your sign in details are sent to you separately. Never share them with anyone.",
  },
  {
    key: "signin",
    route: "/login",
    caption: "Signing in",
    text:
      "You sign in with your work email address and the password sent to you. " +
      "There is no public sign up. Accounts are created for you by the administrator. " +
      "If you forget your password, use the forgot password link and it will be reset to your work address.",
  },
  {
    key: "switcher",
    route: "/dashboard",
    caption: "The company switcher",
    ring: '[aria-label="Switch company"]',
    text:
      "This control at the top left is the most important one on the screen. " +
      "It sets which company you are working in. " +
      "Every number, every list and every report below it answers for that company alone.",
  },
  {
    key: "group",
    caption: "Ensign Holdings covers the whole group",
    openSwitcher: true,
    text:
      "The group is arranged as a tree. " +
      "Ensign Holdings sits at the top and shows you everything. " +
      "Below it are Tarand Investments, Redeem Resources Africa, Granite Haven and Prumac Connect. " +
      "Choose one of those and you see that business and everything beneath it. " +
      "Choose a single company such as Flora Gas and you see only Flora Gas.",
  },
  {
    key: "switch",
    caption: "Switch to the company you are working in",
    switchTo: true,
    text:
      "Start by switching to the company you are working in. " +
      "For the rest of this video that is Granite Haven Hardware. " +
      "Everything from here belongs to that company.",
  },
  {
    key: "dashboard",
    route: "/dashboard",
    caption: "The dashboard",
    scroll: 420,
    text:
      "The dashboard is your morning summary. " +
      "The first row is time and leave today. Who is present, who is late, who is absent, and who is on leave. " +
      "Below that is your people picture. Headcount, new starters, contracts expiring, and probations ending. " +
      "Every tile is a link. Click one and it opens the list it counted. " +
      "The small letter i on each tile explains exactly what that number counts and what it leaves out.",
  },

  // ------------------------------------------------------- setting up ----
  {
    key: "setup-intro",
    caption: "Before you can add anybody",
    text:
      "A new company starts empty, and you cannot add a person to nothing. " +
      "So the first job is to build the structure. " +
      "You need a branch, a department, a grade, and a position. " +
      "We will create all four now, and then add an employee to them.",
  },
  {
    key: "branch",
    route: "/organisation/branches",
    caption: "One — create a branch",
    dialog: "branch",
    text:
      "A branch is a place the company operates from. A shop, a depot, a head office. " +
      "Give it a name and a short code. The code has to be unique inside the company.",
  },
  {
    key: "department",
    route: "/organisation/departments",
    caption: "Two — create a department",
    dialog: "department",
    text:
      "A department is a functional unit. Sales, Finance, Operations. " +
      "You can place it under a branch, which is what we are doing here. " +
      "Departments can also sit under other departments if your structure needs that.",
  },
  {
    key: "grade",
    route: "/organisation/grades",
    caption: "Three — create a grade",
    dialog: "grade",
    text:
      "A grade ranks posts against each other. " +
      "It carries the salary band, the notice period, and any leave entitlement that differs from the company default. " +
      "Level rank decides the order. A lower number is a more senior grade.",
  },
  {
    key: "position",
    route: "/organisation/positions",
    caption: "Four — create a position",
    dialog: "position",
    text:
      "A position is an established post in the structure. " +
      "You appoint people to positions, and that is how the organisation chart draws itself. " +
      "Choose the department and the grade you just made. " +
      "Reports to sets the manager, which builds the reporting line.",
  },

  // --------------------------------------------------- adding a person ----
  {
    key: "employees-empty",
    route: "/employees",
    caption: "Now you can add people",
    text:
      "This is the employee directory, and it is empty until you add somebody. " +
      "The New employee button starts a registration in six steps. " +
      "You can stop after any step and come back to the draft later.",
  },
  {
    key: "reg1",
    caption: "Registration, one of six — personal details",
    wizard: 1,
    text:
      "Step one is who the person is. " +
      "Only the first name and surname are required. Everything else can follow later. " +
      "When you save, the system checks for duplicates using the national identity number, the passport, the email, the phone, and the name together with the date of birth. " +
      "That is what stops the same person being entered twice.",
  },
  {
    key: "reg2",
    caption: "Two of six — where they work and on what terms",
    wizard: 2,
    text:
      "Step two is the job. " +
      "Branch, department, position and grade, all of which you created a moment ago. " +
      "This is why the setup comes first. " +
      "Then the employment type and the start date. " +
      "If it is a fixed term contract, add the end date and the probation end date here as well.",
  },
  {
    key: "reg345",
    caption: "Three, four and five — qualifications, family, documents",
    wizard: 345,
    text:
      "Steps three, four and five are qualifications and skills, family members and beneficiaries, and documents. " +
      "All three are optional. " +
      "You can add them now, or later from the person's profile. " +
      "The registration does not wait for them.",
  },
  {
    key: "reg6",
    caption: "Six of six — review and confirm",
    wizard: 6,
    text:
      "Step six shows you everything you entered, in one place, before it becomes real.",
  },
  {
    key: "finalise",
    caption: "Finalise",
    wizard: "finalise",
    text:
      "Finalising allocates the employee number, activates the record, and opens their employment history. " +
      "The system asks you to confirm, because this is not a draft save. " +
      "From this point the person is a live employee.",
  },
  {
    key: "profile",
    caption: "Registered",
    wizard: "profile",
    scroll: 360,
    text:
      "And there they are. " +
      "The employee number is allocated automatically. " +
      "This profile is the centre of everything else. Their leave, their attendance, their documents, their history. " +
      "Any change you make here is recorded, with your name against it.",
  },
  {
    key: "directory",
    route: "/employees",
    caption: "The directory",
    text:
      "Back in the directory, you can search, filter and sort. " +
      "Everything you choose is kept in the web address, so you can send a colleague a link to exactly the view you are looking at. " +
      "They will see it filtered by their own permissions, not yours.",
  },
  {
    key: "orgchart",
    route: "/employees/org-chart",
    caption: "The organisation chart",
    text:
      "The organisation chart is drawn from the positions people hold. " +
      "There is no separate diagram to keep up to date, so it can never disagree with the directory. " +
      "Vacant posts are shown too, because a gap in a structure is worth seeing.",
  },
  {
    key: "imports",
    route: "/employees/imports",
    caption: "Adding many people at once",
    text:
      "If you are loading a whole company, do not use the six step wizard for each person. " +
      "Use Imports. " +
      "You upload a spreadsheet, map your columns to the system's fields, and it validates every row before anything is saved. " +
      "Rows that fail are reported back to you with the reason. Nothing is half loaded.",
  },

  // ------------------------------------------------------ time and leave --
  {
    key: "leave-admin",
    route: "/leave/admin",
    caption: "Leave administration",
    text:
      "Leave has two sides. This is the administration side. " +
      "Here you set the leave types, the entitlement for each grade, and the working calendar including public holidays. " +
      "Balances are not typed in by hand. They accrue automatically each month against these rules, and every movement is recorded as a line you can read back. " +
      "When somebody disputes their balance, and they will, you have a line by line answer.",
  },
  {
    key: "leave-calendar",
    route: "/leave/calendar",
    caption: "The leave calendar",
    text:
      "The leave calendar shows you who is away and when, across the company. " +
      "Use it before approving a request, to see whether the team is already short that week.",
  },
  {
    key: "approvals",
    route: "/approvals",
    caption: "The approvals queue",
    text:
      "The approvals queue is everything waiting for a decision from you. " +
      "Leave requests, cancellations, attendance corrections and change requests, all in one place. " +
      "You do not have to remember which part of the system has something pending. " +
      "Every decision is recorded with your name, the time, and the reason you gave.",
  },
  {
    key: "attendance",
    route: "/attendance/admin",
    caption: "Attendance administration",
    text:
      "Attendance administration shows the whole company for one day. " +
      "Overnight, the system detects absences and finalises the previous day by itself, so you start from a list of exceptions rather than a blank page. " +
      "Employees cannot edit their own attendance. They raise a correction, and you approve it.",
  },
  {
    key: "rosters",
    route: "/attendance/rosters",
    caption: "Rosters and shifts",
    text:
      "Rosters and shifts is where you plan who works when. " +
      "Shift patterns define the working hours, and the roster assigns people to them. " +
      "Attendance is then measured against the shift the person was rostered on.",
  },

  // ------------------------------------------------------------ payroll --
  {
    key: "payroll",
    route: "/payroll",
    caption: "Payroll",
    text:
      "Payroll reads the attendance and leave you have just seen, applies the statutory rules, and produces a run. " +
      "Please listen to this part carefully. " +
      "Payroll can calculate, but it cannot be approved, locked, paid, or turned into payslips. " +
      "Seventeen commissioning controls prevent it, because the twenty twenty six tax tables have not been authorised yet. " +
      "That is deliberate. The system will not commit the group to a figure nobody has signed off.",
  },

  // ------------------------------------------------------------- talent --
  {
    key: "recruitment",
    route: "/recruitment",
    caption: "Recruitment",
    text:
      "Recruitment runs from a vacancy through to an offer. " +
      "Vacancies are the same positions you saw in the structure, so a role you are recruiting for is the same object as the gap in the organisation chart. " +
      "Candidate records have their own retention rules, because somebody who applied and was not hired has not agreed to be kept for ever.",
  },
  {
    key: "onboarding",
    route: "/onboarding",
    caption: "Onboarding",
    text:
      "Onboarding turns a new starter into a checklist. " +
      "Templates define what has to happen before and after the first day, and the system chases the outstanding items for you.",
  },
  {
    key: "performance",
    route: "/performance",
    caption: "Performance",
    text:
      "Performance holds review cycles, objectives and ratings. " +
      "You set a cycle, it opens for managers and employees, and reminders go out automatically as the closing date approaches.",
  },
  {
    key: "training",
    route: "/training",
    caption: "Training",
    text:
      "Training records courses, sessions and attendance, and it tracks certificates that expire. " +
      "The system warns you before a certificate lapses, which matters most for the safety qualifications.",
  },
  {
    key: "succession",
    route: "/succession",
    caption: "Succession",
    text:
      "Succession identifies critical roles and who could step into them. " +
      "It is the answer to the question of what happens if a key person leaves tomorrow.",
  },

  // -------------------------------------------------- relations, safety --
  {
    key: "policies",
    route: "/policies",
    caption: "Policies",
    text:
      "Policies holds the documents staff have to read and acknowledge. " +
      "The system records who has acknowledged which version, and that record cannot be edited afterwards.",
  },
  {
    key: "relations",
    route: "/relations/grievances",
    caption: "Employee relations",
    text:
      "Employee relations covers grievances, disciplinary cases and whistleblowing reports. " +
      "These are the most sensitive records in the system, and access to them is tightly restricted. " +
      "Only the people handling a case can open it. " +
      "This video does not show any case detail, and neither should any screen share.",
  },
  {
    key: "safety",
    route: "/safety",
    caption: "Health and safety",
    text:
      "Health and safety records incidents, injuries, inspections and the actions that follow from them. " +
      "Anybody can report a concern from the self service menu, including anonymously.",
  },

  // ------------------------------------------------------- operations ----
  {
    key: "assets",
    route: "/assets",
    caption: "Assets",
    text:
      "Assets is the company property register. " +
      "Laptops, phones, vehicles, tools. " +
      "Each item has one holder at a time, the employee acknowledges receipt, and when they leave, anything still held shows up in offboarding.",
  },
  {
    key: "expenses",
    route: "/expenses",
    caption: "Expenses",
    text:
      "Expenses handles claims, per diem and mileage. " +
      "The rates are effective dated, so a claim is always calculated at the rate that applied on the day of travel, not today's rate.",
  },
  {
    key: "helpdesk",
    route: "/helpdesk",
    caption: "Helpdesk",
    text:
      "The helpdesk is where staff raise questions for HR, and where you answer them. " +
      "It keeps the conversation attached to the person rather than scattered across email.",
  },
  {
    key: "offboarding",
    route: "/offboarding",
    caption: "Offboarding",
    text:
      "Offboarding manages an exit. " +
      "Notice, the final working day, the clearance checklist, company property to be returned, and the exit interview. " +
      "It will not let you close an exit while assets are still outstanding.",
  },
  {
    key: "letters",
    route: "/letters",
    caption: "Letters",
    text:
      "Letters generates the documents HR is always asked for. " +
      "Employment confirmations, contracts, and warning letters, filled from the employee's own record so the details are always right.",
  },

  // ------------------------------------------------------------ reports --
  {
    key: "reports",
    route: "/reports",
    caption: "Reports",
    text:
      "Reports produce the numbers other people ask you for. " +
      "Headcount, joiners and leavers, contracts expiring, leave balances. " +
      "Every report runs as you, so it can only ever contain rows you are allowed to see. " +
      "Large exports are prepared in the background, and the download link expires after a day.",
  },

  // -------------------------------------------------------- administration --
  {
    key: "users",
    route: "/admin/users",
    caption: "Users and access",
    text:
      "This is how somebody gets access. " +
      "Create the account, give it a role, and scope it to a company. " +
      "The role decides what a person can do. The scope decides which companies they can see. " +
      "Granting a senior role raises an alert, because who can approve payroll is a governance question, not a technical one.",
  },
  {
    key: "audit",
    route: "/admin/audit",
    caption: "The audit log",
    text:
      "Every sensitive change in the system is written here, permanently. " +
      "It cannot be edited or deleted by anybody, including you, including the IT administrator. " +
      "This is the screen an auditor or a labour officer will ask for. " +
      "It is also the reason to be careful. Everything you do is recorded with your name on it.",
  },
  {
    key: "settings",
    route: "/settings",
    caption: "Settings",
    text:
      "Settings holds the values the system calculates with. " +
      "Tax rates, thresholds, policy figures. " +
      "Each one carries the date it takes effect, so last quarter is still calculated correctly after this quarter's rates change. " +
      "None of these numbers are buried in the software. They are here, and they can be corrected when the law changes.",
  },
  {
    key: "selfservice",
    route: "/my/profile",
    caption: "What your staff see",
    text:
      "Finally, this is what an ordinary employee sees. " +
      "Their own profile, their own leave, their own attendance, and their payslips when payroll goes live. " +
      "They can request leave and raise queries, and nothing else. " +
      "The same system, the same address, on a phone as well as a computer.",
  },
  {
    key: "closing",
    kind: "card",
    caption: "Before you start",
    text:
      "That is the whole system. " +
      "Four things to remember before you start. " +
      "Your login details arrive separately. Never share them, and never enter them on a page you did not open yourself. " +
      "Payroll cannot be approved or paid until the tax tables are authorised. " +
      "Add people one at a time with New employee, or in bulk with Imports. " +
      "And everything you change is recorded in the audit log, permanently. " +
      "If something does not look right, do not work around it. Ask, and it will be fixed.",
  },
];
