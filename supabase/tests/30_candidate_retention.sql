-- =============================================================================
-- Suite 30: candidate data retention
-- =============================================================================
--
-- Automated deletion of personal data is the most dangerous thing in this
-- codebase, so this suite is written around the deletions that must NOT happen.
-- The positive case — an expired record gets anonymised — is one assertion. The
-- rest are all refusals.
--
-- The assertion that matters most is the hold placed AFTER approval. Freezing
-- a list at approval and then trusting it at execution is the obvious way to
-- build this, and it means a legal hold placed at 09:05 does nothing about a
-- purge approved at 09:00.

begin;
select plan(25);

set local role postgres;

-- ---------------------------------------------------------------------------
-- Fixtures. Fictional throughout, in a fictional company.
-- ---------------------------------------------------------------------------
create temporary table t_ids (k text primary key, v uuid);

insert into t_ids (k, v)
select 'company', id from public.companies order by created_at limit 1;

insert into t_ids (k, v)
select 'requester', id from auth.users where email = 'grouphr@zimgroup.example';
insert into t_ids (k, v)
select 'approver', id from auth.users where email = 'admin@zimgroup.example';

-- A policy, without which nothing may be deleted at all.
insert into public.retention_policies
  (company_id, record_class, retain_months, action, legal_basis,
   approved_by_name, approved_by_role, approved_on, policy_reference)
select (select v from t_ids where k = 'company'), 'candidate', 12, 'anonymise',
       'Unsuccessful applicants are kept for twelve months to answer queries about the decision, then anonymised. Fictional policy for testing.',
       'Test Approver', 'Head of HR', current_date, 'TEST-RET-001'
on conflict (company_id, record_class) do update
   set retain_months = 12, action = 'anonymise', is_active = true;

-- Six candidates, each testing one branch of the eligibility rules.
insert into public.candidates
  (id, company_id, first_name, surname, email, national_id, do_not_hire,
   retention_until, created_at, updated_at)
values
  ('cccc0001-0000-0000-0000-000000000001',
   (select v from t_ids where k = 'company'),
   'Expired', 'Applicant', 'expired@example.invalid', '00-000001-A-00', false,
   null, now() - interval '3 years', now() - interval '3 years'),
  ('cccc0002-0000-0000-0000-000000000002',
   (select v from t_ids where k = 'company'),
   'Recent', 'Applicant', 'recent@example.invalid', '00-000002-A-00', false,
   null, now() - interval '2 months', now() - interval '2 months'),
  ('cccc0003-0000-0000-0000-000000000003',
   (select v from t_ids where k = 'company'),
   'Held', 'Applicant', 'held@example.invalid', '00-000003-A-00', false,
   null, now() - interval '3 years', now() - interval '3 years'),
  ('cccc0004-0000-0000-0000-000000000004',
   (select v from t_ids where k = 'company'),
   'Donothire', 'Applicant', 'dnh@example.invalid', '00-000004-A-00', true,
   null, now() - interval '3 years', now() - interval '3 years'),
  ('cccc0005-0000-0000-0000-000000000005',
   (select v from t_ids where k = 'company'),
   'Consented', 'Applicant', 'consent@example.invalid', '00-000005-A-00', false,
   current_date + 400, now() - interval '3 years', now() - interval '3 years'),
  ('cccc0006-0000-0000-0000-000000000006',
   (select v from t_ids where k = 'company'),
   'Latehold', 'Applicant', 'latehold@example.invalid', '00-000006-A-00', false,
   null, now() - interval '3 years', now() - interval '3 years');

-- A hold on the third, placed before anything else happens.
insert into public.retention_holds
  (candidate_id, hold_type, reason, placed_by_name)
values
  ('cccc0003-0000-0000-0000-000000000003', 'legal',
   'Fictional employment tribunal claim pending', 'Test Officer');

-- ---------------------------------------------------------------------------
-- Eligibility
-- ---------------------------------------------------------------------------
select ok(
  (select eligible from public.candidate_retention_status(
     'cccc0001-0000-0000-0000-000000000001')),
  'A record past its retention period is eligible');

select ok(
  not (select eligible from public.candidate_retention_status(
     'cccc0002-0000-0000-0000-000000000002')),
  'A record inside its retention period is not');

select matches(
  (select reason from public.candidate_retention_status(
     'cccc0002-0000-0000-0000-000000000002')),
  'has not expired',
  'and says so rather than returning a bare false');

select ok(
  not (select eligible from public.candidate_retention_status(
     'cccc0003-0000-0000-0000-000000000003')),
  'A record under a legal hold is never eligible');

select matches(
  (select reason from public.candidate_retention_status(
     'cccc0003-0000-0000-0000-000000000003')),
  'hold',
  'and the hold is given as the reason');

select ok(
  not (select eligible from public.candidate_retention_status(
     'cccc0004-0000-0000-0000-000000000004')),
  'A do-not-hire record is kept so the decision stays findable');

select ok(
  not (select eligible from public.candidate_retention_status(
     'cccc0005-0000-0000-0000-000000000005')),
  'A record the candidate consented to keeping on file is kept');

-- ---------------------------------------------------------------------------
-- No policy, no deletion
-- ---------------------------------------------------------------------------
update public.retention_policies set is_active = false
 where company_id = (select v from t_ids where k = 'company');

select ok(
  not (select eligible from public.candidate_retention_status(
     'cccc0001-0000-0000-0000-000000000001')),
  'With no active policy nothing is eligible: the absence of a rule is not permission to destroy data');

-- Become the requester first. Without a signed-in user the permission check
-- fires before the policy check, and the test would pass for the wrong reason.
select set_config('request.jwt.claims',
  json_build_object('sub', (select v from t_ids where k = 'requester'),
                    'role', 'authenticated')::text, true);

select throws_ok(
  format('select public.request_retention_run(%L)',
         (select v from t_ids where k = 'company')),
  '22023',
  null,
  'A run cannot even be requested without a policy on file');

set local role postgres;
update public.retention_policies set is_active = true
 where company_id = (select v from t_ids where k = 'company');

-- ---------------------------------------------------------------------------
-- Requesting, as the requester
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', (select v from t_ids where k = 'requester'),
                    'role', 'authenticated')::text, true);

create temporary table t_run as
select public.request_retention_run(
  (select v from t_ids where k = 'company')) as id;

select isnt((select id from t_run), null, 'A run is created');

select is(
  (select status from public.retention_runs where id = (select id from t_run)),
  'pending_approval',
  'and starts pending approval rather than approved');

-- Two of the six fixtures are eligible: the plainly expired one and the one
-- that acquires a hold later. The other four are each exempt for a different
-- reason, which is the point of having six.
select ok(
  (select eligible_count from public.retention_runs where id = (select id from t_run)) >= 2,
  'with the expired records listed as eligible');

select ok(
  (select exempt_count from public.retention_runs where id = (select id from t_run)) >= 3,
  'and the held, do-not-hire and consented records listed as exempt');

select is(
  (select count(*)::int from public.retention_run_items
    where run_id = (select id from t_run)
      and candidate_id = 'cccc0003-0000-0000-0000-000000000003'
      and decision = 'exempt'),
  1, 'The held record is on the list as exempt, not silently absent');

-- A preview writes nothing to the candidate records.
select is(
  (select first_name from public.candidates
    where id = 'cccc0001-0000-0000-0000-000000000001'),
  'Expired', 'Requesting a run changes no candidate data');

-- Idempotent: asking twice on the same day is the same run.
select is(
  public.request_retention_run((select v from t_ids where k = 'company')),
  (select id from t_run),
  'Requesting again the same day returns the same run rather than a second list');

-- ---------------------------------------------------------------------------
-- Approval needs a second person
-- ---------------------------------------------------------------------------
select throws_ok(
  format('select public.approve_retention_run(%L)', (select id from t_run)),
  '42501',
  null,
  'The requester cannot approve their own deletion run');

select set_config('request.jwt.claims',
  json_build_object('sub', (select v from t_ids where k = 'approver'),
                    'role', 'authenticated')::text, true);

select lives_ok(
  format('select public.approve_retention_run(%L, %L)',
         (select id from t_run), 'Reviewed the list'),
  'A second person can approve it');

-- ---------------------------------------------------------------------------
-- The assertion this suite exists for
-- ---------------------------------------------------------------------------
--
-- A hold placed AFTER approval, on a record that was approved for deletion.
set local role postgres;
insert into public.retention_holds
  (candidate_id, hold_type, reason, placed_by_name)
values
  ('cccc0006-0000-0000-0000-000000000006', 'dispute',
   'Fictional complaint received after the run was approved', 'Test Officer');

create temporary table t_result as
select * from public.execute_retention_run((select id from t_run));

select is(
  (select outcome from public.retention_run_items
    where run_id = (select id from t_run)
      and candidate_id = 'cccc0006-0000-0000-0000-000000000006'),
  'skipped',
  'A hold placed between approval and execution stops the deletion');

select is(
  (select first_name from public.candidates
    where id = 'cccc0006-0000-0000-0000-000000000006'),
  'Latehold',
  'and the record is untouched');

-- ---------------------------------------------------------------------------
-- What did happen
-- ---------------------------------------------------------------------------
select is(
  (select first_name from public.candidates
    where id = 'cccc0001-0000-0000-0000-000000000001'),
  'Redacted', 'The expired record was anonymised');

select is(
  (select national_id from public.candidates
    where id = 'cccc0001-0000-0000-0000-000000000001'),
  null, 'and its national ID is gone');

select is(
  (select count(*)::int from public.retention_archives
    where candidate_id = 'cccc0001-0000-0000-0000-000000000001'),
  1, 'with the original archived before it was touched');

select is(
  (select snapshot #>> '{candidate,national_id}' from public.retention_archives
    where candidate_id = 'cccc0001-0000-0000-0000-000000000001'),
  '00-000001-A-00',
  'and the archive holds what the record actually said');

-- Idempotent.
select is(
  (select anonymised from public.execute_retention_run((select id from t_run))),
  (select anonymised_count from public.retention_runs where id = (select id from t_run)),
  'Executing a completed run again does nothing further');

select * from finish();
rollback;
