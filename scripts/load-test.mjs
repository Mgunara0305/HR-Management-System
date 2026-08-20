/**
 * Load testing (R-035).
 *
 * Measures sixteen operations at 1,000, 5,000 and 10,000 employees and reports
 * p50, p95 and p99 against thresholds declared BEFORE the first measurement.
 * A threshold decided after seeing the number is not a threshold, it is a
 * description.
 *
 * Two properties make these figures mean something.
 *
 * **Everything is measured as a signed-in user, not as the owner.** The role is
 * dropped to `authenticated` with the user's claims set, so every policy that
 * would apply in the application applies here. Timings taken as `postgres`
 * would be measuring a query nobody ever runs — and RLS is precisely the thing
 * most likely to be slow at volume, because it adds a subquery to every read.
 *
 * **The generated data is fictional and lives in its own company.** It is
 * marked, counted and removable. `--teardown` puts the database back.
 *
 *   node scripts/load-test.mjs --generate 1000
 *   node scripts/load-test.mjs --measure
 *   node scripts/load-test.mjs --teardown
 *   node scripts/load-test.mjs --full          # all three volumes, end to end
 */
import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const val = (k) =>
  env.split(/\r?\n/).find((l) => l.startsWith(k + "="))?.slice(k.length + 1).trim();
const dbUrl = val("SUPABASE_DATABASE_URL");
if (!dbUrl) {
  console.error("SUPABASE_DATABASE_URL missing in .env.local");
  process.exit(1);
}

const LOAD_COMPANY = "10ad7e57-0000-0000-0000-00000000000c";
const LOAD_PAYROLL_GROUP = "10ad7e57-0000-0000-0000-00000000000f";
// 30, not 12. At n=12 `ceil(0.95 × 12) = 12` and `ceil(0.99 × 12) = 12`, so
// p95 and p99 were the same number — and that number was the slowest of the
// twelve. Reporting three figures where two are identical and both are the
// maximum reads as more information than it is. At n=30 they land on the 29th
// and 30th observations and are at least distinct.
//
// This is still not a true p99: that needs 100+ samples. What it is, is the
// worst observed of thirty, and §1 says so rather than implying a tail.
const ITERATIONS = 30;
const WARMUP = 3;        // discarded — the first call pays for planning and cache

// ---------------------------------------------------------------------------
// Thresholds, declared in advance
// ---------------------------------------------------------------------------
//
// p95 in milliseconds. These are database timings only: no network to the
// browser, no rendering. The budget for a page is roughly 800ms end to end on
// a Zimbabwean office connection, and these leave room for the rest of it.
//
// Where a number looks generous it is because the operation is genuinely
// expensive and is not on a hot path — the org chart is walked once when
// somebody opens it, not on every page load.
const OPERATIONS = [
  {
    key: "employee_list_page",
    label: "Employee list, first page of 50",
    p95: 250,
    sql: `select e.id, e.employee_number, e.first_name, e.surname, e.employment_status
          from public.employees e
          where e.company_id = $1 and e.record_status <> 'archived'
          order by e.surname, e.first_name limit 50`,
  },
  {
    key: "employee_list_deep_page",
    label: "Employee list, page 20 (offset 1000)",
    p95: 400,
    sql: `select e.id, e.employee_number, e.first_name, e.surname
          from public.employees e
          where e.company_id = $1 and e.record_status <> 'archived'
          order by e.surname, e.first_name limit 50 offset 1000`,
  },
  {
    key: "employee_search_name",
    label: "Employee search by surname",
    p95: 300,
    sql: `select e.id, e.first_name, e.surname from public.employees e
          where e.company_id = $1 and e.surname ilike 'Mo%' limit 50`,
  },
  {
    key: "employee_profile",
    label: "One employee profile with current assignment",
    p95: 150,
    // By id, which is how a profile page is actually loaded. The first version
    // of this said `order by surname limit 1`, which sorted the whole company
    // to find one row and was measuring a query no screen ever runs.
    sql: `select e.*, a.job_title, a.department_id, a.manager_employee_id
          from public.employees e
          left join public.employee_assignments a
                 on a.employee_id = e.id and a.effective_to is null
          where e.id = $1`,
    param: "employeeId",
  },
  {
    key: "org_chart_assignments",
    label: "Org chart, the assignment fetch it actually does",
    p95: 1200,
    // The first version of this was a recursive walk of the reporting line.
    // The org chart page does no such thing — `fetchOrgForest` runs four flat
    // selects and builds the tree in JavaScript. The recursive query was
    // measuring something no screen executes, and was over budget for it.
    // This is the largest of the four it really runs.
    sql: `select a.employee_id, a.manager_employee_id, a.department_id, a.job_title
          from public.employee_assignments a
          where a.company_id = $1
            and a.assignment_type = 'primary'
            and a.effective_to is null`,
  },
  {
    key: "headcount_tile",
    label: "Dashboard tile: active headcount",
    p95: 200,
    sql: `select count(*) from public.employees
          where company_id = $1 and employment_status = 'active'
            and record_status <> 'archived'`,
  },
  {
    key: "on_leave_today_tile",
    label: "Dashboard tile: on leave today",
    p95: 250,
    // `select id, employee_id ... limit 500`, not a count. The dashboard reads
    // the rows and counts them in JavaScript, and a count aggregate has a
    // different plan from a limited row read.
    sql: `select l.id, l.employee_id from public.leave_requests l
          where l.company_id = $1 and l.status = 'approved'
            and l.start_date <= current_date and l.end_date >= current_date
          limit 500`,
  },
  {
    key: "leave_calendar_month",
    label: "Leave calendar for a month",
    p95: 400,
    sql: `select l.id, l.employee_id, l.start_date, l.end_date, l.status
          from public.leave_requests l
          where l.company_id = $1
            and l.start_date <= (date_trunc('month', current_date) + interval '1 month')::date
            and l.end_date   >= date_trunc('month', current_date)::date
          order by l.start_date limit 500`,
  },
  {
    key: "pending_approvals",
    label: "Pending leave approvals",
    p95: 300,
    // This asked for `status = 'submitted'`, which the table's own CHECK
    // constraint does not permit — the allowed values are pending, pending_hr,
    // returned, approved, rejected, cancel_pending, cancelled. It could never
    // have matched a row, at any volume, with any amount of data loaded. It
    // reported 0.1ms and read as a pass.
    //
    // `/approvals` runs `.in("status", ["pending","pending_hr"]).limit(200)`
    // with no company filter, leaving the scoping to row level security.
    sql: `select l.id, l.employee_id, l.start_date, l.end_date
          from public.leave_requests l
          where l.status in ('pending', 'pending_hr')
          order by l.submitted_at limit 200`,
    noCompanyParam: true,
  },
  {
    key: "attendance_day",
    label: "Attendance for one day, whole company",
    p95: 500,
    sql: `select a.employee_id, a.clock_in, a.clock_out, a.status
          from public.attendance_records a
          where a.company_id = $1 and a.work_date = current_date - 1
          limit 2000`,
  },
  {
    key: "attendance_employee_month",
    label: "Attendance for one employee, one month",
    // Declared now, before the first measurement of this query, because it is
    // a different operation rather than the same one with a moved goalpost.
    // Sized against the other per-employee reads: the profile is 150 and the
    // on-leave tile 250.
    p95: 250,
    // This replaced `attendance_month_summary`, which aggregated a whole
    // company's month with `group by employee_id`. **Nothing runs that.**
    // `/attendance` scopes to one employee and a month; `/attendance/admin`
    // scopes to the whole company and one day, which is `attendance_day`
    // below. There is no report function over `attendance_records` at all.
    //
    // The aggregate was the fourth operation in this file found to be
    // measuring a query the application never issues, and the only one of the
    // four that was over budget — 2782 / 2726 / 4440ms p95 at the three
    // volumes on 2026-08-20, against a budget of 1500. That is worth keeping
    // in §4 as a warning to whoever builds a company-wide attendance report,
    // not worth reporting as a live regression in a query nobody runs.
    sql: `select a.id, a.work_date, a.clock_in, a.clock_out, a.worked_minutes,
                 a.overtime_minutes, a.late_minutes, a.early_minutes,
                 a.status, a.correction_status
          from public.attendance_records a
          where a.employee_id = $1
            and a.work_date >= date_trunc('month', current_date)::date
            and a.work_date < (date_trunc('month', current_date) + interval '1 month')::date
          order by a.work_date desc`,
    param: "employeeId",
  },
  {
    key: "employee_payslips",
    label: "Payslip list for one employee",
    p95: 150,
    // Labelled "for one employee" and filtered by company, which is not the
    // same query at all. `/my/payslips` filters by employee_id **and**
    // `published = true`, and orders by published_at before created_at.
    //
    // The published filter is why this operation cannot be fully evidenced
    // yet: publication calls `app.assert_run_commissioned`, one of the 17
    // payroll commissioning blockers, so no published payslip can exist until
    // payroll is commissioned. The generator loads unpublished rows so the
    // scan runs against a populated table and a real index rather than an
    // empty one, but the result set is legitimately zero. See §6.
    sql: `select p.id, p.period_code, p.published, p.published_at
          from public.payslips p
          where p.employee_id = $1 and p.published = true
          order by p.published_at desc nulls last, p.created_at desc
          limit 24`,
    param: "employeeId",
  },
  {
    key: "report_headcount",
    label: "Report: headcount by department",
    p95: 800,
    sql: `select * from public.report_headcount(p_company => $1)`,
  },
  {
    key: "report_contract_expiry",
    label: "Report: contracts expiring",
    p95: 800,
    sql: `select * from public.report_contract_expiry(p_company => $1, p_within_days => 90)`,
  },
  {
    key: "global_search",
    label: "Global search across entities",
    p95: 900,
    sql: `select * from public.global_search('mo', 20)`,
    noCompanyParam: true,
  },
  {
    key: "notifications_unread",
    label: "Own unread notifications",
    p95: 150,
    sql: `select n.id, n.title, n.created_at from public.notifications n
          where n.is_read = false order by n.created_at desc limit 20`,
    noCompanyParam: true,
  },
];

// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const argValue = (f) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

const client = new pg.Client({
  connectionString: dbUrl,
  ssl: { rejectUnauthorized: false },
  statement_timeout: 120_000,
});
client.on("notice", (n) => console.log("  ·", n.message));
await client.connect();

async function guardEnvironment() {
  const { rows } = await client.query(
    `select coalesce((select value #>> '{}' from public.system_settings
                       where category = 'system' and key = 'environment'),
                     'development') as env`,
  );
  if (rows[0].env === "production") {
    console.error(
      "Refusing to run: this is a production database. Load testing generates " +
        "tens of thousands of fictional employees and must never touch real data.",
    );
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------
async function generate(target) {
  console.log(`\n# Generating to ${target.toLocaleString()} employees`);

  await client.query(
    `insert into public.companies (id, organisation_id, code, name, registration_number)
     select $1, o.id, 'LOADTEST', 'Load Test Holdings (fictional)', 'LOADTEST-0001'
     from public.organisations o order by o.created_at limit 1
     on conflict (id) do nothing`,
    [LOAD_COMPANY],
  );

  // One branch, one department, one grade, one position — the shape does not
  // need to be realistic for these queries, only the volume does. Where the
  // shape matters (the org chart) the manager links are built below.
  await client.query(
    `insert into public.branches (id, company_id, code, name)
     values ($1, $2, 'LT-HQ', 'Load Test HQ') on conflict (id) do nothing`,
    ["10ad7e57-0000-0000-0000-0000000000b1", LOAD_COMPANY],
  );
  await client.query(
    `insert into public.departments (id, company_id, branch_id, code, name)
     values ($1, $2, $3, 'LT-OPS', 'Load Test Operations')
     on conflict (id) do nothing`,
    [
      "10ad7e57-0000-0000-0000-0000000000d1",
      LOAD_COMPANY,
      "10ad7e57-0000-0000-0000-0000000000b1",
    ],
  );

  const { rows: cur } = await client.query(
    `select count(*)::int as n from public.employees where company_id = $1`,
    [LOAD_COMPANY],
  );
  const toAdd = target - cur[0].n;
  if (toAdd <= 0) {
    console.log(`  already at ${cur[0].n.toLocaleString()}, nothing to add`);
    // Still top up the activity tables. Returning here skipped them entirely
    // whenever the employee count already matched, which is exactly the state
    // a re-run leaves behind — so the leave and payslip data would only ever
    // have been generated on a completely fresh database.
    await generateActivity();
    return;
  }

  const t0 = Date.now();
  // Names drawn from a small pool: enough variety for the search query to have
  // work to do, without pretending to be a realistic population.
  await client.query(
    `insert into public.employees
       (company_id, employee_number, first_name, surname, gender,
        date_of_birth, employment_type, employment_status, record_status,
        original_hire_date, current_start_date, work_email)
     select
       $1,
       'LT-' || lpad((s + $2)::text, 7, '0'),
       (array['Tafadzwa','Chipo','Farai','Rutendo','Tendai','Nyasha','Kudzai',
              'Tapiwa','Rumbidzai','Munashe'])[1 + (s % 10)],
       (array['Moyo','Ncube','Dube','Sibanda','Mhlanga','Chirwa','Banda',
              'Zulu','Nkomo','Mutasa'])[1 + ((s / 7)::int % 10)],
       (array['male','female'])[1 + (s % 2)],
       date '1975-01-01' + ((s * 37) % 9000),
       'permanent', 'active', 'active',
       date '2015-01-01' + ((s * 13) % 3600),
       date '2015-01-01' + ((s * 13) % 3600),
       'lt' || (s + $2) || '@loadtest.invalid'
     from generate_series(1, $3) s`,
    [LOAD_COMPANY, cur[0].n, toAdd],
  );

  // Assignments, with a manager chain so the recursive org-chart query has a
  // tree rather than a flat list. Every 25th employee manages the next 24.
  await client.query(
    `with numbered as (
       select id, row_number() over (order by employee_number) as rn
       from public.employees where company_id = $1
     )
     insert into public.employee_assignments
       (employee_id, company_id, branch_id, department_id, job_title,
        manager_employee_id, assignment_type, effective_from)
     select n.id, $1, $2, $3, 'Load Test Officer',
            m.id, 'primary', date '2020-01-01'
     from numbered n
     left join numbered m on m.rn = greatest(1, ((n.rn - 1) / 25)::int * 25 + 1)
                          and m.rn <> n.rn
     where not exists (
       select 1 from public.employee_assignments a
       where a.employee_id = n.id and a.effective_to is null)`,
    [
      LOAD_COMPANY,
      "10ad7e57-0000-0000-0000-0000000000b1",
      "10ad7e57-0000-0000-0000-0000000000d1",
    ],
  );

  // Attendance for the last 30 days, and leave for a slice of the population.
  // These are what make the aggregate queries expensive; without them the
  // attendance timings would be measuring an empty table.
  await client.query(
    `insert into public.attendance_records
       (company_id, employee_id, work_date, clock_in, clock_out,
        worked_minutes, overtime_minutes, status, source)
     select $1, e.id, d::date,
            d + time '08:00', d + time '17:00', 480,
            case when (extract(day from d)::int + length(e.surname)) % 11 = 0
                 then 60 else 0 end,
            'present', 'import'
     from public.employees e
     cross join generate_series(current_date - 30, current_date - 1, interval '1 day') d
     where e.company_id = $1
       and extract(dow from d) between 1 and 5
       and not exists (
         select 1 from public.attendance_records a
         where a.employee_id = e.id and a.work_date = d::date)`,
    [LOAD_COMPANY],
  );

  console.log(
    `  added ${toAdd.toLocaleString()} employees and their attendance in ${(
      (Date.now() - t0) / 1000
    ).toFixed(1)}s`,
  );

  // The measuring user needs a role in this company, or every policy filters
  // the result to nothing and the timings measure an empty answer. The first
  // run of this harness did exactly that: the attendance queries came back in
  // 0.1ms because RLS had removed all 22,000 rows before anything was read.
  await client.query(
    `insert into public.user_roles (user_id, role_id, company_id)
     select u.id, ur.role_id, $1
     from auth.users u
     join public.user_roles ur on ur.user_id = u.id
     where u.email = 'admin@zimgroup.example'
       and not exists (
         select 1 from public.user_roles x
         where x.user_id = u.id and x.company_id = $1)
     limit 1`,
    [LOAD_COMPANY],
  );

  await generateActivity();

  await client.query("analyze public.employees");
  await client.query("analyze public.employee_assignments");
  await client.query("analyze public.attendance_records");
  await client.query("analyze public.leave_requests");
  await client.query("analyze public.notifications");
  await client.query("analyze public.payslips");
  await client.query("analyze public.user_roles");
}

/**
 * Leave, notifications and payslips.
 *
 * Five of the sixteen operations read tables the generator never populated, so
 * they answered from an empty result in about 0.1ms and were reported as
 * passing. The results document said in as many words that they were not
 * evidence. This is what stops that being true.
 *
 * Everything here is fictional, lives in the load-test company, and is removed
 * by `--teardown`.
 */
async function generateActivity() {
  const t0 = Date.now();
  const profileId = await measuringProfileId();

  // -- Leave ------------------------------------------------------------------
  //
  // The status mix is drawn from a hash of the employee id, so a re-run
  // produces the same data: about a fifth approved and spanning today, so the
  // dashboard tile has something to find; about a tenth awaiting a decision,
  // so the approvals queue does; the rest spread over a 90-day window for the
  // calendar. `submitted` is deliberately absent — the CHECK constraint does
  // not permit it, which is how the approvals operation came to be querying a
  // value that could never have matched.
  await client.query(
    `insert into public.leave_requests
       (company_id, employee_id, leave_type_id, start_date, end_date,
        status, unit, total_chargeable, submitted_by, submitted_at,
        decided_by, decided_at)
     select
       $1, e.id,
       (select id from public.leave_types
         where code = 'ANN' and company_id is null limit 1),
       s.start_date,
       s.start_date + s.span,
       s.status,
       'days',
       s.span + 1,
       $2::uuid,
       now() - (s.bucket || ' days')::interval,
       case when s.status <> 'pending' then $2::uuid end,
       case when s.status <> 'pending'
            then now() - (s.bucket || ' days')::interval end
     from public.employees e
     cross join lateral (
       select
         mod(abs(hashtext(e.id::text)), 90) as bucket,
         mod(abs(hashtext(e.id::text)), 4) as span,
         case
           when mod(abs(hashtext(e.id::text)), 10) < 2 then 'approved'
           when mod(abs(hashtext(e.id::text)), 10) < 3 then 'pending'
           else 'approved'
         end as status,
         case
           when mod(abs(hashtext(e.id::text)), 10) < 2 then current_date - 1
           else current_date - (mod(abs(hashtext(e.id::text)), 90) + 3)
         end as start_date
     ) s
     where e.company_id = $1
       and not exists (
         select 1 from public.leave_requests l where l.employee_id = e.id)`,
    [LOAD_COMPANY, profileId],
  );

  // -- Notifications ------------------------------------------------------------
  //
  // "Own unread notifications" is per-user, not per-company, so this does not
  // scale with the employee count and does not need to. Five hundred unread is
  // a heavy but plausible inbox, and it gives the ordering and the limit
  // something to do.
  await client.query(
    `insert into public.notifications
       (user_id, company_id, type, title, is_read, created_at)
     select $2, $1, 'system', 'Load test notification ' || g, false,
            now() - (g || ' minutes')::interval
     from generate_series(1, 500) g
     where not exists (
       select 1 from public.notifications n where n.company_id = $1)`,
    [LOAD_COMPANY, profileId],
  );

  // -- Payslips -------------------------------------------------------------------
  //
  // Six monthly periods of **draft, test-flagged** runs carrying **unpublished**
  // payslips. Both payroll guards stay in force and neither is approached:
  // `trg_payroll_runs_commissioning` fires on the move to approved, locked or
  // paid, and `trg_payslips_commissioning` on publication. Neither happens
  // here, and neither should — publication calls `app.assert_run_commissioned`
  // and is one of the 17 commissioning blockers.
  //
  // So `/my/payslips`, which filters `published = true`, still returns nothing.
  // What changes is that it returns nothing *from a populated table through an
  // index*, which is the shape production has right up until the first payroll
  // is published, rather than from an empty one.
  await client.query(
    `insert into public.payroll_groups (id, company_id, code, name)
     values ($2, $1, 'LOADTEST', 'Load test group (fictional)')
     on conflict (id) do nothing`,
    [LOAD_COMPANY, LOAD_PAYROLL_GROUP],
  );

  await client.query(
    `insert into public.payroll_periods
       (company_id, payroll_group_id, code, name, period_start, period_end,
        payment_date, tax_year)
     select $1, $2,
            'LT-' || to_char(m, 'YYYY-MM'),
            'Load test ' || to_char(m, 'Mon YYYY'),
            m::date,
            (m + interval '1 month' - interval '1 day')::date,
            (m + interval '1 month' - interval '1 day')::date,
            extract(year from m)::int
     from generate_series(
            date_trunc('month', current_date) - interval '5 months',
            date_trunc('month', current_date),
            interval '1 month') m
     where not exists (
       select 1 from public.payroll_periods p
       where p.company_id = $1
         and p.code = 'LT-' || to_char(m, 'YYYY-MM'))`,
    [LOAD_COMPANY, LOAD_PAYROLL_GROUP],
  );

  await client.query(
    `insert into public.payroll_runs
       (company_id, payroll_group_id, period_id, reference, status, is_test)
     select $1, $2, p.id, 'LT-RUN-' || p.code, 'draft', true
     from public.payroll_periods p
     where p.company_id = $1
       and not exists (
         select 1 from public.payroll_runs r where r.period_id = p.id)`,
    [LOAD_COMPANY, LOAD_PAYROLL_GROUP],
  );

  await client.query(
    `insert into public.payroll_employee_snapshots
       (run_id, employee_id, company_id, full_name)
     select r.id, e.id, $1, e.first_name || ' ' || e.surname
     from public.payroll_runs r
     join public.employees e on e.company_id = $1
     where r.company_id = $1
       and not exists (
         select 1 from public.payroll_employee_snapshots s
         where s.run_id = r.id and s.employee_id = e.id)`,
    [LOAD_COMPANY],
  );

  await client.query(
    `insert into public.payslips
       (run_id, snapshot_id, employee_id, company_id, period_code,
        payslip_number, published)
     select s.run_id, s.id, s.employee_id, $1, p.code,
            'LT-' || p.code || '-' || s.employee_id::text, false
     from public.payroll_employee_snapshots s
     join public.payroll_runs r on r.id = s.run_id
     join public.payroll_periods p on p.id = r.period_id
     where s.company_id = $1
       and not exists (
         select 1 from public.payslips x where x.snapshot_id = s.id)`,
    [LOAD_COMPANY],
  );

  const { rows: counts } = await client.query(
    `select
       (select count(*) from public.leave_requests where company_id = $1) as leave,
       (select count(*) from public.notifications where company_id = $1) as notifications,
       (select count(*) from public.payslips where company_id = $1) as payslips`,
    [LOAD_COMPANY],
  );
  console.log(
    `  activity: ${Number(counts[0].leave).toLocaleString()} leave, ` +
      `${Number(counts[0].notifications).toLocaleString()} notifications, ` +
      `${Number(counts[0].payslips).toLocaleString()} payslips (unpublished) in ` +
      `${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
}

/** The profile the measurement runs as; leave and notifications hang off it. */
let cachedProfileId;
async function measuringProfileId() {
  if (cachedProfileId) return cachedProfileId;
  const { rows } = await client.query(
    `select p.id from public.profiles p
     join auth.users u on u.id = p.id
     where u.email = 'admin@zimgroup.example'`,
  );
  if (!rows[0]) throw new Error("the measuring user has no profile row");
  cachedProfileId = rows[0].id;
  return cachedProfileId;
}

// ---------------------------------------------------------------------------
// Measurement
// ---------------------------------------------------------------------------
function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[i];
}

async function measure() {
  // A real user, so every policy applies. Measuring as the owner would be
  // measuring a query nobody runs.
  const { rows: users } = await client.query(
    `select id from auth.users where email = 'admin@zimgroup.example'`,
  );
  if (users.length === 0) throw new Error("No admin user to measure as");
  const userId = users[0].id;

  const { rows: sample } = await client.query(
    `select id from public.employees where company_id = $1
      order by employee_number limit 1`,
    [LOAD_COMPANY],
  );
  const employeeId = sample[0]?.id ?? null;

  const { rows: counts } = await client.query(
    `select (select count(*) from public.employees where company_id = $1) as employees,
            (select count(*) from public.attendance_records where company_id = $1) as attendance`,
    [LOAD_COMPANY],
  );

  console.log(
    `\n# Measuring at ${Number(counts[0].employees).toLocaleString()} employees ` +
      `(${Number(counts[0].attendance).toLocaleString()} attendance rows)`,
  );
  console.log(
    "  operation                              p50     p95     p99   budget  verdict",
  );
  console.log(
    "  ---------------------------------------------------------------------------",
  );

  // The round trip to this database, measured rather than assumed. Against a
  // hosted instance from a developer laptop it is 200ms or more, which is
  // larger than most of the budgets below and would drown every one of them.
  // The application will not run from here, so it is measured, reported and
  // then excluded rather than folded into the result.
  const pings = [];
  for (let i = 0; i < 10; i += 1) {
    const t = process.hrtime.bigint();
    await client.query("select 1");
    pings.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
  pings.sort((a, b) => a - b);
  const rtt = percentile(pings, 50);
  console.log(`  network round trip to this database: ${rtt.toFixed(0)}ms median`);
  console.log(
    "  timings below are server-side execution only, from EXPLAIN ANALYZE\n",
  );

  console.log(
    "  operation                              p50     p95     p99   budget  verdict",
  );
  console.log(
    "  ---------------------------------------------------------------------------",
  );

  const results = [];

  for (const op of OPERATIONS) {
    const timings = [];
    let failure = null;

    // One transaction for the whole operation. The identity has to be set
    // inside it because `set local` is transaction-scoped, and doing it once
    // rather than per iteration keeps the measurement about the query.
    try {
      await client.query("begin");
      await client.query(
        `select set_config('request.jwt.claims',
           json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
        [userId],
      );
      await client.query(`set local role authenticated`);

      for (let i = 0; i < ITERATIONS + WARMUP; i += 1) {
        // `timing off` because per-node instrumentation can cost more than the
        // query on a plan with many rows; the total is still reported and is
        // the number wanted here.
        const { rows } = await client.query(
          `explain (analyze, timing off, format json) ${op.sql}`,
          op.param === "employeeId"
            ? [employeeId]
            : op.noCompanyParam
              ? []
              : [LOAD_COMPANY],
        );
        const plan = rows[0]["QUERY PLAN"];
        const ms = (Array.isArray(plan) ? plan[0] : plan)["Execution Time"];
        if (i >= WARMUP) timings.push(ms);
      }
      await client.query("rollback");
    } catch (err) {
      await client.query("rollback").catch(() => {});
      failure = err.message.slice(0, 90);
    }

    if (failure) {
      console.log(`  ${op.key.padEnd(36)}  ERROR  ${failure}`);
      results.push({ key: op.key, label: op.label, failed: failure });
      continue;
    }

    timings.sort((a, b) => a - b);
    const p50 = percentile(timings, 50);
    const p95 = percentile(timings, 95);
    const p99 = percentile(timings, 99);
    const pass = p95 <= op.p95;

    console.log(
      `  ${op.key.padEnd(36)} ${p50.toFixed(1).padStart(6)}  ${p95
        .toFixed(1)
        .padStart(6)}  ${p99.toFixed(1).padStart(6)}  ${String(op.p95).padStart(6)}  ${
        pass ? "ok" : "OVER"
      }`,
    );

    results.push({ key: op.key, label: op.label, p50, p95, p99, budget: op.p95, pass });
  }

  const over = results.filter((r) => r.pass === false);
  const errors = results.filter((r) => r.failed);
  console.log(
    `\n  ${results.length - over.length - errors.length} within budget, ` +
      `${over.length} over, ${errors.length} errored`,
  );

  return {
    volume: Number(counts[0].employees),
    attendanceRows: Number(counts[0].attendance),
    networkRttMs: rtt,
    results,
  };
}

// ---------------------------------------------------------------------------
// Teardown
// ---------------------------------------------------------------------------
async function teardown() {
  console.log("\n# Removing load-test data");
  // Order matters: children first, and every delete is scoped to the fictional
  // company so nothing else can be caught by it.
  for (const table of [
    // Payroll scaffolding first. `payslips` and `payroll_employee_snapshots`
    // both cascade from `payroll_runs`, but they are named explicitly so the
    // teardown reports what it removed rather than deleting tens of thousands
    // of rows silently through a foreign key.
    "payslips",
    "payroll_employee_snapshots",
    "payroll_runs",
    "payroll_periods",
    "payroll_groups",
    "notifications",
    "attendance_records",
    "leave_requests",
    "employee_assignments",
    "employees",
    "departments",
    "branches",
    // The role granted to the measuring user so RLS had something to allow.
    // Omitting it left a foreign key pointing at the company and the teardown
    // failed on the last statement, after everything else had gone.
    "user_roles",
  ]) {
    const { rowCount } = await client.query(
      `delete from public.${table} where company_id = $1`,
      [LOAD_COMPANY],
    );
    if (rowCount) console.log(`  ${table}: ${rowCount.toLocaleString()} removed`);
  }
  const { rowCount } = await client.query(
    `delete from public.companies where id = $1`,
    [LOAD_COMPANY],
  );
  // Reported on what it did, not on having reached the line: a second
  // `--teardown` printed "company removed" over an empty database.
  console.log(rowCount ? "  company removed" : "  nothing to remove");
}

// ---------------------------------------------------------------------------
await guardEnvironment();

try {
  if (has("--teardown")) {
    await teardown();
  } else if (has("--generate")) {
    await generate(Number(argValue("--generate")));
  } else if (has("--measure")) {
    await measure();
  } else if (has("--full")) {
    const all = [];
    for (const volume of [1000, 5000, 10000]) {
      await generate(volume);
      all.push(await measure());
    }
    const out = new URL("../docs/load-test-results.json", import.meta.url);
    writeFileSync(out, JSON.stringify(all, null, 2));
    console.log(`\n# Written to docs/load-test-results.json`);
    if (!has("--keep")) await teardown();
  } else {
    console.log(
      "usage: node scripts/load-test.mjs [--generate N | --measure | --teardown | --full [--keep]]",
    );
  }
} finally {
  await client.end();
}
