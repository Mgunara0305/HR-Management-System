-- =============================================================================
-- Phase 8 carry-over / Migration 95: definitions for the dashboard figures
-- =============================================================================
--
-- Phase 8 established that a figure is not reportable without a stated
-- definition, and built the catalogue to hold them. The reports screen honours
-- that. The dashboard never did: it shows around twenty tiles, and only three
-- of them — active employees, new hires, contracts expiring — matched anything
-- in the catalogue.
--
-- That is the gap that mattered most, because the dashboard is the screen
-- people actually look at. "Absent today: 4" is the figure that gets repeated
-- in a stand-up, and until now nothing in the system said whether it counts
-- unexplained absence only, whether somebody on approved leave is absent, or
-- what happens to a part-day.
--
-- Every tile now resolves to a catalogue entry. Where a figure is genuinely
-- ambiguous the definition says so rather than pretending precision.

insert into public.metric_definitions
  (code, name, definition, method, unit, data_category, minimum_population,
   higher_is_better, caveat) values

  ('present_today', 'Present today',
   'Employees with a clock-in recorded for today, at the time the page was loaded.',
   'Counts attendance records for today with a clock-in. Somebody who has not yet arrived is not counted, so the figure rises through the morning and is not comparable between times of day.',
   'count', 'attendance', null, true,
   'A point-in-time reading, not a daily total. Taken at 09:00 it means something quite different from the same figure at 17:00.'),

  ('late_today', 'Late today',
   'Employees whose clock-in today was after the start time on their roster, beyond any grace period.',
   'Compares the clock-in against the rostered shift start plus the configured grace. Employees with no roster for today are excluded rather than treated as on time.',
   'count', 'attendance', null, false,
   'Excludes anybody without a roster, so a low figure can mean good timekeeping or missing rosters.'),

  ('absent_today', 'Absent today',
   'Employees rostered to work today with no clock-in and no approved leave.',
   'Rostered minus present minus on approved leave. Approved leave is not absence; unexplained non-attendance is.',
   'count', 'attendance', null, false,
   'Counts people who have not clocked in *yet*. Early in the day it overstates absence.'),

  ('on_leave_today', 'On leave today',
   'Employees with an approved leave request covering today.',
   'Counts approved leave requests spanning today, including part days as one person.',
   'count', 'leave', null, null,
   'A half-day counts as one person, so this does not sum to lost working time.'),

  ('missing_clock_outs', 'Missing clock-outs',
   'Attendance records for yesterday with a clock-in and no clock-out.',
   'Yesterday specifically, because today''s are expected to be open.',
   'count', 'attendance', null, false,
   'Usually a data-capture problem rather than an attendance one, and hours cannot be computed for these until corrected.'),

  ('unexplained_absences', 'Unexplained absences',
   'Recorded absences with no explanation submitted or accepted.',
   'Counts absence records whose explanation is missing or still pending, across the open period rather than today only.',
   'count', 'attendance', null, false,
   'Includes absences awaiting a decision, so it is not a count of confirmed unauthorised absence.'),

  ('pending_leave_approvals', 'Pending leave approvals',
   'Leave requests awaiting a decision from somebody, anywhere in the approval chain.',
   'Counts requests in a submitted or in-progress state that the viewer is entitled to see. Two people looking at this see different numbers.',
   'count', 'leave', null, false,
   'Scoped to what the viewer can approve or administer, so it is not a company total.'),

  ('approved_overtime_hours', 'Approved overtime this month',
   'Approved overtime hours in the current calendar month.',
   'Sums approved overtime minutes for the month and converts to hours, rounded. Requested but undecided overtime is excluded.',
   'hours', 'attendance', null, null,
   'Calendar month, not payroll period. Where those differ this will not match the payroll figure.'),

  ('probation_ending', 'Probation ending soon',
   'Employees whose probation period ends within the next 30 days.',
   'Counts open probation periods with an end date inside the window. Probations already overdue for a decision are included.',
   'count', 'headcount', null, null,
   'Includes overdue ones, so a persistent figure may mean decisions are not being made rather than probations approaching.'),

  ('employees_on_leave', 'On leave',
   'Employees whose employment status is currently recorded as on leave.',
   'A status on the employment record — long-term leave such as maternity or study — not the same as having an approved leave request today.',
   'count', 'headcount', null, null,
   'Distinct from "on leave today", which counts approved requests. An employee can appear in one and not the other.'),

  ('employees_suspended', 'Suspended',
   'Employees whose employment status is currently suspended.',
   'A status on the employment record. Says nothing about why, and suspension is not in itself a disciplinary finding.',
   'count', 'headcount', null, false,
   'Suspension is often precautionary. Reading it as a count of wrongdoing would be wrong and unfair to those counted.'),

  ('vacant_positions', 'Vacant positions',
   'Approved positions with no active employee assigned.',
   'Counts positions in the establishment whose headcount exceeds the number of active assignments.',
   'count', 'headcount', null, false,
   'Counts establishment gaps, not open recruitment. A vacancy nobody intends to fill still counts.'),

  ('pending_change_requests', 'Pending change requests',
   'Employee data change requests awaiting a decision.',
   'Counts requests in a submitted state that the viewer is entitled to see.',
   'count', 'headcount', null, false, null),

  ('incomplete_profiles', 'Incomplete profiles',
   'Active employees whose record is less than 60% complete against the declared required fields.',
   'Completeness is the proportion of required profile fields populated, per the profile completion view. The 60% threshold is a display choice, not a standard.',
   'percent', 'headcount', null, false,
   'The threshold is arbitrary. A record at 61% is not meaningfully better than one at 59%.'),

  ('unread_notifications', 'Unread notifications',
   'Notifications addressed to you that you have not opened.',
   'Counts your own unread notifications. Nobody sees anybody else''s.',
   'count', 'self', null, false, null),

  ('active_users', 'Active users',
   'User accounts that are active and able to sign in.',
   'Counts profiles marked active. Not the same as employees — a user may have no employee record, and an employee may have no login.',
   'count', 'headcount', null, null,
   'Do not read as a headcount. The two differ by service accounts and by employees without system access.'),

  ('accessible_companies', 'Companies you can access',
   'Companies within your permission scope.',
   'Computed from your own role assignments. Another user sees a different number.',
   'count', 'headcount', null, null, null),

  ('branch_count', 'Branches',
   'Unarchived branches in the companies you can access.',
   'Counts branch records excluding archived ones.',
   'count', 'headcount', null, null, null),

  ('department_count', 'Departments',
   'Unarchived departments in the companies you can access.',
   'Counts department records excluding archived ones.',
   'count', 'headcount', null, null, null)

on conflict (code) do update set
  name = excluded.name,
  definition = excluded.definition,
  method = excluded.method,
  caveat = excluded.caveat;

-- `self` is the category for a figure about the viewer's own record, which
-- needs no permission because it cannot show anybody else's.
insert into public.data_categories
  (code, name, description, sensitivity, ai_accessible, required_permission)
values ('self', 'Your own record',
        'Figures about the signed-in person only.', 'internal', true, null)
on conflict (code) do nothing;

-- Every dashboard tile must resolve to a definition. Asserted here so a tile
-- added later without one fails the migration rather than shipping a number
-- nobody can explain.
do $$
declare v_missing text;
begin
  select string_agg(code, ', ') into v_missing
  from (values
    ('present_today'),('late_today'),('absent_today'),('on_leave_today'),
    ('missing_clock_outs'),('unexplained_absences'),('pending_leave_approvals'),
    ('approved_overtime_hours'),('headcount'),('joiners'),('contracts_expiring'),
    ('probation_ending'),('employees_on_leave'),('employees_suspended'),
    ('vacant_positions'),('pending_change_requests'),('incomplete_profiles'),
    ('accessible_companies'),('branch_count'),('department_count'),
    ('active_users'),('unread_notifications')
  ) as required(code)
  where not exists (
    select 1 from public.metric_definitions m
    where m.code = required.code and not m.is_archived);

  if v_missing is not null then
    raise exception 'Dashboard tiles with no metric definition: %', v_missing;
  end if;
end $$;
