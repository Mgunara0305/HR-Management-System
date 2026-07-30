-- =============================================================================
-- Release candidate / Migration 101: the go-live register
-- =============================================================================
--
-- There are two ways to be wrong about whether a system can go live, and this
-- register exists to make both hard.
--
-- The first is to mistake engineering completion for readiness. Every migration
-- applies, every test passes, and none of that says whether a restore has ever
-- been rehearsed, whether anybody has signed off user acceptance, or whether a
-- single statutory rate has been authorised by somebody entitled to authorise
-- it. Code being finished is one gate out of many, and it is not the one that
-- pays people correctly.
--
-- The second is to let a gate pass by silence. A checklist where an unfilled
-- row looks the same as a satisfied one gets ticked through under deadline
-- pressure. So a gate here is in one of three states and the default is the
-- unhelpful one:
--
--   pass          — evidenced, either computed from the database or attested
--   fail          — computed, and the computation says no
--   not_evidenced — nobody has shown anything. Never treated as pass.
--
-- Gates fall into two kinds by how they are verified.
--
-- **Computed** gates are decided by querying this database. They cannot be
-- talked into passing: the uncommissioned-rates gate reads the rule sets, and
-- if a placeholder is present the gate fails regardless of what anybody says
-- about it.
--
-- **Attested** gates are things the database cannot see — that a restore was
-- performed and the data checked, that a penetration test was run, that
-- monitoring alerts reach somebody who is awake. These require a named person,
-- a date and a reference to the evidence. An attestation is append-only and
-- carries who made it, because "we tested backups" with nobody's name against
-- it is not evidence, it is a memory.
--
-- The summary refuses to return a ready verdict while any blocking gate is
-- anything other than `pass`.

-- ---------------------------------------------------------------------------
-- The gates
-- ---------------------------------------------------------------------------
create table if not exists public.go_live_gates (
  code          text primary key,
  area          text not null,
  title         text not null,
  description   text not null,

  -- Who has to do something about it. `engineering` is the only one this
  -- project can close by writing code; the rest need people, money or access
  -- that no amount of engineering substitutes for.
  owner         text not null
                check (owner in ('engineering','operations','infrastructure',
                                 'finance','legal','external')),

  verification  text not null check (verification in ('computed','attested')),
  -- What an attestation has to point at. Null for computed gates.
  evidence_required text,

  -- A non-blocking gate is recorded but does not hold up the release. Used for
  -- things that are genuinely desirable rather than genuinely required.
  is_blocking   boolean not null default true,
  display_order integer not null default 100,
  created_at    timestamptz not null default now()
);

comment on table public.go_live_gates is
  'Every condition that must hold before production. Computed gates are decided by querying the database; attested gates need a named person and a reference to evidence. An unfilled gate is never a pass.';

-- ---------------------------------------------------------------------------
-- Attestations
-- ---------------------------------------------------------------------------
create table if not exists public.go_live_attestations (
  id            uuid primary key default gen_random_uuid(),
  gate_code     text not null references public.go_live_gates (code),

  -- Named, not just a user id: the person accountable may not be the person
  -- who typed it, and six months later the reader needs the name.
  attested_by_user uuid references auth.users (id),
  attested_by_name text not null,
  attested_by_role text not null,
  attested_at   timestamptz not null default now(),

  -- Where the evidence actually is. A drill report, a test certificate, a
  -- signed minute. Free text because it will be a path or a reference number
  -- and pretending otherwise produces a field people paste "yes" into.
  evidence_reference text not null,
  notes         text,

  -- An attestation can be superseded but never edited or deleted, so the
  -- register keeps the history of what was believed and when.
  superseded_by uuid references public.go_live_attestations (id),

  environment   text not null default 'production'
                check (environment in ('development','staging','production')),

  constraint go_live_attestation_evidence_meaningful
    check (length(trim(evidence_reference)) >= 8)
);

comment on constraint go_live_attestation_evidence_meaningful
  on public.go_live_attestations is
  'An evidence reference of "yes" or "done" is not evidence. Eight characters is a low bar and still rejects the reflex answer.';

create index if not exists idx_go_live_attestations_gate
  on public.go_live_attestations (gate_code, attested_at desc);

alter table public.go_live_gates enable row level security;
alter table public.go_live_gates force row level security;
alter table public.go_live_attestations enable row level security;
alter table public.go_live_attestations force row level security;

revoke all on public.go_live_gates from public, anon, authenticated;
revoke all on public.go_live_attestations from public, anon, authenticated;
grant select on public.go_live_gates to authenticated;
grant select on public.go_live_attestations to authenticated;

-- Readable by anybody who can already see the organisation. The register says
-- what is not yet done, which is exactly the thing that should not be
-- discoverable only by the person who benefits from it being overlooked.
create policy go_live_gates_read on public.go_live_gates
  for select to authenticated using (true);

create policy go_live_attestations_read on public.go_live_attestations
  for select to authenticated using (true);

-- Attestations are append-only. Wrong ones are superseded, not erased.
create trigger trg_go_live_attestations_immutable
  before update or delete on public.go_live_attestations
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- The gate catalogue
-- ---------------------------------------------------------------------------
insert into public.go_live_gates
  (code, area, title, description, owner, verification, evidence_required,
   is_blocking, display_order) values

-- Engineering, computed --------------------------------------------------
('schema_migrations_replay', 'engineering',
 'Migrations replay into an empty database',
 'The full migration set applies in order to a fresh database with no manual intervention. Migrations are the only source of truth for schema, so one that only works against the current database is not a migration.',
 'engineering', 'attested', 'Output of scripts/rehearse-migrations.mjs', true, 10),

('rls_forced_everywhere', 'engineering',
 'Row level security is enabled and forced on every table',
 'Computed. A table added after the hardening migration does not inherit its guarantees, and RLS that is enabled but not forced is bypassed by the table owner.',
 'engineering', 'computed', null, true, 11),

('no_client_structural_privileges', 'engineering',
 'No client role holds TRUNCATE, TRIGGER or REFERENCES',
 'Computed. RLS does not restrain TRUNCATE: a policy that returns no rows does nothing to stop the table being emptied.',
 'engineering', 'computed', null, true, 12),

('jobs_reachable', 'engineering',
 'Every scheduled job is executable by the worker and by nobody else',
 'Computed. Both directions matter: a job the scheduler cannot call never runs, and a job a browser can call is an employee triggering payroll-adjacent work.',
 'engineering', 'computed', null, true, 13),

('no_public_buckets', 'engineering',
 'No storage bucket is public',
 'Computed. Employee documents and rendered exports both live in storage; a public bucket makes the URL the authorisation.',
 'engineering', 'computed', null, true, 14),

-- Payroll commissioning, computed ----------------------------------------
('statutory_rates_commissioned', 'payroll',
 'Every statutory rule in use carries authorised figures',
 'Computed from the commissioning register. Placeholder or unsourced rates block payroll finalisation at the database level, not by policy.',
 'finance', 'computed', null, true, 20),

('travel_rates_commissioned', 'expenses',
 'Travel and per diem rates carry authorised figures',
 'Computed. Same rule as statutory rates: nobody is reimbursed against a placeholder.',
 'finance', 'computed', null, true, 21),

('no_test_data_in_production', 'payroll',
 'No record marked as test exists in the production environment',
 'Computed. Test rule sets and test payroll runs are fenced by triggers, but their presence in production means the environment was cloned rather than built.',
 'engineering', 'computed', null, true, 22),

('parallel_payroll_reconciled', 'payroll',
 'Two parallel payroll cycles reconcile with no unexplained variance',
 'Computed from the parallel-run comparisons. An unexplained variance of any size blocks sign-off; a cent that cannot be accounted for is a rounding rule nobody has written down.',
 'finance', 'computed', null, true, 23),

('payroll_signed_off', 'payroll',
 'Payroll commissioning signed off by three different people',
 'Preparer, verifier and approver, none of them the same person. Attested against the completed commissioning checklist.',
 'finance', 'attested', 'Completed docs/PAYROLL_COMMISSIONING_CHECKLIST.md with three signatures', true, 24),

-- Infrastructure, attested ------------------------------------------------
('staging_environment', 'infrastructure',
 'A staging environment exists, separate from development and production',
 'Separate Supabase project, separate hosting, separate secrets, built from migrations rather than cloned. Cloning development carries the fictional data the commissioning apparatus exists to keep out.',
 'infrastructure', 'attested', 'Staging project reference and the output of the zero-fiction checks in docs/STAGING_COMMISSIONING_GUIDE.md', true, 30),

('backup_restore_drill', 'infrastructure',
 'A restore has been performed and the restored data verified',
 'Not "backups are enabled". A backup nobody has restored is a hypothesis. The drill must record how long it took and what was checked afterwards, because recovery time is the number that matters when it is needed.',
 'infrastructure', 'attested', 'Drill report with timings, the restore point used, and the post-restore verification performed', true, 31),

('monitoring_and_alerting', 'infrastructure',
 'Monitoring is configured and alerts reach somebody',
 'Including the negative case: an alert that fires into an unwatched inbox is not monitoring. Must cover the signals in docs/MONITORING.md and confirm no log carries payroll figures, bank details, medical or grievance content.',
 'infrastructure', 'attested', 'Alert routing configuration and evidence of a test alert being received and acknowledged', true, 32),

('secrets_rotated_for_production', 'infrastructure',
 'Production secrets are distinct from development and have been rotated',
 'A development service-role key that also works in production makes every laptop that has ever held it a production credential.',
 'infrastructure', 'attested', 'Rotation record naming each secret rotated and the date, with no secret values', true, 33),

('load_tested_at_target_volume', 'engineering',
 'Performance measured at the expected employee volume',
 'Measured, not estimated, at the volumes the group actually expects, with thresholds stated in advance so the result can fail.',
 'engineering', 'attested', 'docs/LOAD_TEST_RESULTS.md with p50/p95/p99 per operation against declared thresholds', true, 34),

-- Acceptance and assurance, attested --------------------------------------
('uat_signed_off', 'acceptance',
 'User acceptance testing completed and signed off per role',
 'Including the permission-denial cases. A UAT that only tests what each role can do never discovers what they can also do.',
 'operations', 'attested', 'Completed UAT scripts with tester names, dates and outcomes per role', true, 40),

('security_review_completed', 'assurance',
 'Security review completed and findings closed or accepted',
 'Findings may be accepted rather than fixed, but acceptance needs a name against it.',
 'external', 'attested', 'Review report with each finding marked fixed or accepted, and by whom', true, 41),

('data_protection_assessment', 'assurance',
 'Data protection impact assessment completed',
 'The system holds medical records, disciplinary findings, grievances and salaries for a whole group. Zimbabwe''s Data Protection Act applies and the assessment is not optional.',
 'legal', 'attested', 'Completed assessment referencing the categories held and the lawful basis for each', true, 42),

('retention_policy_agreed', 'assurance',
 'Retention periods agreed and configured',
 'How long candidate records, disciplinary findings and payroll data are kept, decided by somebody entitled to decide it rather than defaulted to forever.',
 'legal', 'attested', 'Signed retention schedule and the configuration matching it', true, 43),

('support_and_escalation', 'operations',
 'Support and escalation arrangements are in place',
 'Who is called when payroll fails on the 25th, and what they are authorised to do.',
 'operations', 'attested', 'Escalation matrix with names, hours and authority levels', true, 44),

('training_delivered', 'operations',
 'Administrators and approvers have been trained',
 'Specifically the people who approve payroll, handle grievances and administer permissions — the three places where a mistake is expensive and hard to reverse.',
 'operations', 'attested', 'Attendance record per role trained', false, 45)

on conflict (code) do update set
  area = excluded.area,
  title = excluded.title,
  description = excluded.description,
  owner = excluded.owner,
  verification = excluded.verification,
  evidence_required = excluded.evidence_required,
  is_blocking = excluded.is_blocking,
  display_order = excluded.display_order;

-- ---------------------------------------------------------------------------
-- The register
-- ---------------------------------------------------------------------------
create or replace function public.go_live_register()
returns table (
  code           text,
  area           text,
  title          text,
  owner          text,
  verification   text,
  is_blocking    boolean,
  status         text,
  detail         text,
  evidence       text,
  attested_by    text,
  attested_at    timestamptz
)
language plpgsql
stable
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_rls_gaps        integer;
  v_priv_gaps       integer;
  v_job_gaps        integer;
  v_public_buckets  integer;
  v_statutory       integer;
  v_travel          integer;
  v_test_records    integer;
  v_variances       integer;
  v_is_production   boolean;
begin
  select coalesce((select (value #>> '{}') = 'production'
                   from public.system_settings
                   where category = 'system' and key = 'environment'), false)
    into v_is_production;

  select count(*) into v_rls_gaps
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and (not c.relrowsecurity or not c.relforcerowsecurity);

  select count(*) into v_priv_gaps
  from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon','authenticated')
    and privilege_type in ('TRUNCATE','TRIGGER','REFERENCES');

  select count(*) into v_job_gaps
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'run_leave_accrual','run_carry_forward_expiry','detect_absences',
      'finalise_attendance','run_onboarding_reminders',
      'run_certificate_expiry_notices','run_probation_reminders',
      'run_performance_reminders','run_hse_reminders','run_relations_reminders',
      'expire_disciplinary_sanctions','run_report_schedules',
      'claim_export_jobs','complete_export_job','fail_export_job',
      'expire_export_artefacts','run_report_as','notify_export_ready')
    and (not has_function_privilege('service_role', p.oid::regprocedure::text, 'execute')
         or has_function_privilege('authenticated', p.oid::regprocedure::text, 'execute')
         or has_function_privilege('anon', p.oid::regprocedure::text, 'execute'));

  select count(*) into v_public_buckets from storage.buckets where public;

  select count(*) into v_statutory
  from public.statutory_rule_sets s
  where not coalesce(s.is_test, false)
    and (s.source_reference is null or s.source_reference ilike '%placeholder%');

  select count(*) into v_travel
  from public.per_diem_rates p
  where p.source_reference is null or p.source_reference ilike '%placeholder%';

  select (select count(*) from public.statutory_rule_sets where is_test)
       + (select count(*) from public.payroll_runs where is_test)
    into v_test_records;

  -- `app.parallel_run_open_variances` answers for one comparison, so this asks
  -- it about every comparison rather than about a view that does not exist.
  select coalesce(sum(n), 0) into v_variances
  from public.parallel_payroll_comparisons c
  cross join lateral (
    select count(*) as n from app.parallel_run_open_variances(c.id)
  ) v;

  return query
  with computed as (
    select 'rls_forced_everywhere'::text as c,
           case when v_rls_gaps = 0 then 'pass' else 'fail' end as s,
           v_rls_gaps || ' table(s) without forced row level security' as d
    union all select 'no_client_structural_privileges',
           case when v_priv_gaps = 0 then 'pass' else 'fail' end,
           v_priv_gaps || ' structural grant(s) held by anon or authenticated'
    union all select 'jobs_reachable',
           case when v_job_gaps = 0 then 'pass' else 'fail' end,
           v_job_gaps || ' job function(s) unreachable by the worker or reachable from a browser'
    union all select 'no_public_buckets',
           case when v_public_buckets = 0 then 'pass' else 'fail' end,
           v_public_buckets || ' public storage bucket(s)'
    union all select 'statutory_rates_commissioned',
           case when v_statutory = 0 then 'pass' else 'fail' end,
           v_statutory || ' statutory rule set(s) without an authorised source'
    union all select 'travel_rates_commissioned',
           case when v_travel = 0 then 'pass' else 'fail' end,
           v_travel || ' travel rate(s) without an authorised source'
    union all select 'no_test_data_in_production',
           case when not v_is_production then 'not_applicable'
                when v_test_records = 0 then 'pass' else 'fail' end,
           case when not v_is_production
                then 'Not a production environment; ' || v_test_records
                     || ' test record(s) present, which is expected here'
                else v_test_records || ' record(s) marked as test' end
    union all select 'parallel_payroll_reconciled',
           case when v_variances = 0
                     and exists (select 1 from public.parallel_payroll_comparisons)
                then 'pass'
                when not exists (select 1 from public.parallel_payroll_comparisons)
                then 'not_evidenced'
                else 'fail' end,
           case when not exists (select 1 from public.parallel_payroll_comparisons)
                then 'No parallel run has been performed'
                else v_variances || ' unexplained variance(s) open' end
  ),
  latest as (
    select distinct on (a.gate_code)
           a.gate_code, a.attested_by_name, a.attested_by_role,
           a.attested_at, a.evidence_reference
    from public.go_live_attestations a
    where a.superseded_by is null
    order by a.gate_code, a.attested_at desc
  )
  select
    g.code, g.area, g.title, g.owner, g.verification, g.is_blocking,
    coalesce(
      case when g.verification = 'computed' then cm.s
           when l.gate_code is not null then 'pass' end,
      'not_evidenced')::text,
    coalesce(
      case when g.verification = 'computed' then cm.d
           when l.gate_code is not null then 'Attested' end,
      'Nothing has been provided. ' || coalesce(g.evidence_required, ''))::text,
    l.evidence_reference,
    case when l.gate_code is not null
         then l.attested_by_name || ' (' || l.attested_by_role || ')' end,
    l.attested_at
  from public.go_live_gates g
  left join computed as cm on cm.c = g.code
  left join latest   as l  on l.gate_code = g.code
  order by g.display_order, g.code;
end;
$$;

comment on function public.go_live_register() is
  'Every go-live gate with its status. Computed gates are decided by querying this database and cannot be talked into passing; attested gates are not_evidenced until somebody named provides a reference to evidence.';

revoke all on function public.go_live_register() from public, anon;
grant execute on function public.go_live_register() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The verdict
-- ---------------------------------------------------------------------------
--
-- One row, so that "are we ready" has one answer. It says NOT READY unless
-- every blocking gate passes, and it counts what is outstanding rather than
-- summarising it away.
create or replace function public.go_live_verdict()
returns table (
  verdict            text,
  blocking_total     integer,
  blocking_passed    integer,
  blocking_failed    integer,
  blocking_unevidenced integer,
  engineering_outstanding integer,
  external_outstanding    integer,
  summary            text
)
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  with r as (select * from public.go_live_register() where is_blocking),
  t as (
    select
      count(*)::int                                              as total,
      count(*) filter (where status in ('pass','not_applicable'))::int as passed,
      count(*) filter (where status = 'fail')::int               as failed,
      count(*) filter (where status = 'not_evidenced')::int      as unevidenced,
      count(*) filter (where status not in ('pass','not_applicable')
                         and owner = 'engineering')::int         as eng,
      count(*) filter (where status not in ('pass','not_applicable')
                         and owner <> 'engineering')::int        as ext
    from r
  )
  select
    case when t.failed = 0 and t.unevidenced = 0
         then 'READY' else 'NOT READY' end,
    t.total, t.passed, t.failed, t.unevidenced, t.eng, t.ext,
    case when t.failed = 0 and t.unevidenced = 0
      then 'Every blocking gate is evidenced.'
      else t.failed || ' gate(s) failing and ' || t.unevidenced
           || ' with no evidence. ' || t.eng
           || ' of those are engineering''s; ' || t.ext
           || ' need people, access or authority outside this codebase. '
           || 'Engineering completion is not readiness and this figure is why.'
    end
  from t;
$$;

comment on function public.go_live_verdict() is
  'One row answering whether the system can go live. NOT READY unless every blocking gate passes. Separates what engineering can still close from what needs somebody outside the codebase.';

revoke all on function public.go_live_verdict() from public, anon;
grant execute on function public.go_live_verdict() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Recording an attestation
-- ---------------------------------------------------------------------------
create or replace function public.attest_go_live_gate(
  p_gate      text,
  p_name      text,
  p_role      text,
  p_evidence  text,
  p_notes     text default null,
  p_environment text default 'production'
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_gate public.go_live_gates;
  v_id uuid;
begin
  if not app.has_permission('settings.manage') then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  select * into v_gate from public.go_live_gates where code = p_gate;
  if v_gate.code is null then
    raise exception 'No such gate: %', p_gate using errcode = 'P0002';
  end if;

  -- A computed gate is decided by the database. Letting somebody attest one
  -- would make the register exactly as trustworthy as a spreadsheet.
  if v_gate.verification = 'computed' then
    raise exception
      'Gate % is computed from the database and cannot be attested. Fix the underlying condition.',
      p_gate using errcode = '22023';
  end if;

  -- Supersede the previous attestation rather than replacing it, so the
  -- register keeps what was believed and when.
  update public.go_live_attestations set superseded_by = gen_random_uuid()
   where gate_code = p_gate and superseded_by is null;

  insert into public.go_live_attestations
    (gate_code, attested_by_user, attested_by_name, attested_by_role,
     evidence_reference, notes, environment)
  values
    (p_gate, auth.uid(), trim(p_name), trim(p_role),
     trim(p_evidence), p_notes, p_environment)
  returning id into v_id;

  perform app.write_audit(
    'attest', 'go_live_gate', v_id, null, null,
    jsonb_build_object('gate', p_gate, 'by', p_name, 'role', p_role));

  return v_id;
end;
$$;

revoke all on function public.attest_go_live_gate(text, text, text, text, text, text)
  from public, anon;
grant execute on function public.attest_go_live_gate(text, text, text, text, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
do $$
declare
  v_verdict text;
  v_missing text;
begin
  -- Every computed gate must actually be computed, or it reads as
  -- not_evidenced forever and looks like somebody's paperwork problem rather
  -- than a hole in this function.
  --
  -- The tell is the detail text, not the status. A computed gate may honestly
  -- be `not_evidenced` — "no parallel run has been performed" is a computed
  -- answer, and the right one. What must never appear against a computed gate
  -- is the fallback text, which means the register had no branch for it.
  select string_agg(g.code, ', ') into v_missing
  from public.go_live_gates g
  join public.go_live_register() r on r.code = g.code
  where g.verification = 'computed'
    and r.detail like 'Nothing has been provided.%';

  if v_missing is not null then
    raise exception 'Computed gates the register does not compute: %', v_missing;
  end if;

  select verdict into v_verdict from public.go_live_verdict();
  raise notice 'Go-live verdict: %', v_verdict;

  -- Nothing has been attested yet, so a READY verdict here would mean the
  -- register counts silence as evidence — the exact failure it exists to stop.
  if v_verdict = 'READY'
     and not exists (select 1 from public.go_live_attestations) then
    raise exception
      'The register reports READY with no attestations recorded; silence is being counted as evidence';
  end if;
end $$;
