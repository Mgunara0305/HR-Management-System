-- pgTAP: Phase 8 governed metrics, reports, export audit and search.
--
-- The property under test throughout is that a report is not a query someone
-- wrote — it is a catalogue entry naming a function that runs as the caller.
-- Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(34);

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- The catalogue is honest about itself
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.report_definitions r
   where not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'public' and p.proname = r.source_function)),
  0, 'Every report names a function that exists');

select is(
  (select count(*)::int from public.report_definitions r
   where not exists (select 1 from public.permissions p where p.key = r.required_permission)),
  0, 'Every report names a permission that exists');

select is(
  (select count(*)::int from public.report_definitions r
   where not exists (select 1 from public.data_categories c where c.code = r.data_category)),
  0, 'Every report names a data category that exists');

select is(
  (select count(*)::int from public.metric_definitions
   where definition = '' or method = ''),
  0, 'No metric carries an empty definition or method');

-- A metric without a definition is not reportable — that is the whole point of
-- the catalogue, so assert it rather than trusting the seed.
select ok(
  (select count(*) from public.metric_definitions) >= 10,
  'The metric catalogue is populated');

select ok(
  (select caveat is not null from public.metric_definitions where code = 'turnover_rate'),
  'Turnover rate carries a caveat, because the figure misleads without one');

select ok(
  (select caveat is not null from public.metric_definitions where code = 'incident_count'),
  'Incident count carries a caveat about reporting culture');

-- ---------------------------------------------------------------------------
-- Reports run as the caller
-- ---------------------------------------------------------------------------
select ok(
  (select count(*) from public.report_headcount(null, current_date)) > 0,
  'A group HR administrator sees headcount rows');

select ok(
  (select count(*) from public.report_leave_balances(null)) > 0,
  'A group HR administrator sees leave balances');

-- Same function, different caller, fewer rows. This is the property that makes
-- one catalogue safe for everybody.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.report_leave_balances(null)
   where employee_number <> 'ACA-0004'),
  0, 'Every leave balance row an ordinary employee sees is their own');

select is(
  (select count(*)::int from public.report_payroll_summary(null)),
  0, 'An ordinary employee sees no payroll runs');

-- ---------------------------------------------------------------------------
-- The fix from migration 79 — "mine" is not "everybody's"
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.role_permissions rp
   join public.roles r on r.id = rp.role_id
   join public.permissions p on p.id = rp.permission_id
   where r.key in ('employee','viewer') and p.key = 'assets.read'),
  0, 'assets.read is no longer granted to employee or viewer');

select is(
  (select count(*)::int from public.role_permissions rp
   join public.roles r on r.id = rp.role_id
   join public.permissions p on p.id = rp.permission_id
   where r.key in ('employee','viewer') and p.key = 'training.read'),
  0, 'training.read is no longer granted to employee or viewer');

-- ...but the self-service need it was wrongly satisfying still works.
select ok(
  (select count(*) from public.assets) >= 1,
  'An employee can still see an asset issued to them');

select ok(
  (select count(*) from public.training_courses) >= 1,
  'An employee can still browse the course catalogue');

select ok(
  (select count(*) from public.training_enrolments) >= 1,
  'An employee can still see their own training enrolment');

-- The standing check that should stop a sixth occurrence.
select ok(
  (select count(*) from app.company_wide_read_grants()
   where used_by_policies > 0) = 0,
  'No .read permission held by employee or viewer is treated as company-wide by any policy');

-- ---------------------------------------------------------------------------
-- Search discloses nothing extra
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select ok(
  (select count(*) from public.global_search('Chikafu', 20)) >= 1,
  'Search finds an employee by surname for someone entitled to see them');

select is(
  (select count(*)::int from public.global_search('', 20)),
  0, 'An empty search term returns nothing rather than everything');

select is(
  (select count(*)::int from public.global_search('   ', 20)),
  0, 'A whitespace-only term returns nothing');

select ok(
  (select count(*) from public.global_search('a', 100)) >= 40,
  'A broad search returns many rows to a group HR administrator');

-- Search must never surface the categories that a mere count would betray.
select is(
  (select count(*)::int from public.global_search('a', 100)
   where entity_type in ('discipline','grievance','whistleblowing','case')),
  0, 'Search never returns disciplinary, grievance or whistleblowing records');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

-- The narrowing that matters: the same broad term returns materially fewer
-- rows to someone with less access. The administrator's figure is asserted
-- above, so this comparison is against a known number rather than itself.
select ok(
  (select count(*) from public.global_search('a', 100)) < 40,
  'A broad search returns far fewer rows to an ordinary employee than to an administrator');

select is(
  (select count(*)::int from public.global_search('a', 100)
   where entity_type = 'report'),
  0, 'An employee sees no reports in search, holding none of their permissions');

-- ---------------------------------------------------------------------------
-- Export audit
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select lives_ok($$
  select public.record_report_export(
    'headcount', '22222222-2222-2222-2222-222222222211', 'csv', 14, null, 'download')
$$, 'An export the caller could run is recorded');

select is(
  (select data_category from public.report_exports
   where report_code = 'headcount' order by created_at desc limit 1),
  'headcount', 'The export records which category of data left the system');

select ok(
  (select row_count from public.report_exports
   where report_code = 'headcount' order by created_at desc limit 1) = 14,
  'The export records how many rows left');

-- An employee cannot record an export of a report they could not run: the
-- audit trail must not be paddable with exports that never happened.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select throws_ok($$
  select public.record_report_export(
    'payroll_summary', '22222222-2222-2222-2222-222222222211', 'csv', 999, null, 'download')
$$, '42501', null,
  'An employee cannot record an export of the payroll summary');

-- Export records are append-only.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

with attempted as (
  update public.report_exports set row_count = 0
  where report_code = 'headcount' returning 1
)
select is((select count(*)::int from attempted), 0,
  'An export record cannot be edited after the fact');

-- ---------------------------------------------------------------------------
-- Notification categories (NTF-001)
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.notification_categories
   where is_mandatory and mandatory_reason is null),
  0, 'Every mandatory category states why it is mandatory');

select ok(
  (select is_mandatory from public.notification_categories where code = 'discipline'),
  'A disciplinary notification cannot be switched off');

select ok(
  not (select is_mandatory from public.notification_categories where code = 'training'),
  'A training notification can be switched off');

-- Mandatory means "cannot be disabled", not "use every channel".
select is(
  (select count(*)::int from app.notification_channels(
     '11111111-1111-1111-1111-111111111102', 'discipline.hearing.scheduled')
   where channel = 'whatsapp' and enabled),
  0, 'A mandatory category still respects which channels suit it');

select ok(
  (select enabled from app.notification_channels(
     '11111111-1111-1111-1111-111111111102', 'discipline.hearing.scheduled')
   where channel = 'email'),
  'A mandatory category is delivered on its declared channels');

select * from finish();
rollback;
