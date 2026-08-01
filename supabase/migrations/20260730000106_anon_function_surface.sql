-- =============================================================================
-- Release candidate / Migration 106: twenty-nine functions the anon key could call
-- =============================================================================
--
-- The security review asked a question nothing had asked before: which
-- functions can the `anon` role execute? Twenty-nine, all of them
-- SECURITY DEFINER, including
--
--     set_employee_compensation      calculate_payroll_run
--     generate_bank_batch            generate_payroll_journal
--     publish_payslips               transition_payroll_run
--     decide_leave_request           finalize_employee
--     apply_change_request           reconcile_payroll_run
--
-- `anon` is the unauthenticated role. Its key is shipped to the browser by
-- design and is not a secret. SECURITY DEFINER means the function runs with its
-- owner's rights and row level security does not apply inside it.
--
-- This was tested rather than assumed. Calling `calculate_payroll_run` over
-- PostgREST with nothing but the public anon key returned:
--
--     {"code":"P0002","message":"Payroll run not found"}
--
-- Not "permission denied". The call reached the run lookup, which means no
-- authorisation ran before it. With a real run id, an unauthenticated caller
-- could have triggered a payroll calculation.
--
-- The cause is the same one migration 99 dealt with on the job functions, from
-- the opposite direction: Postgres grants EXECUTE to PUBLIC on every function
-- it creates, and these were never revoked. `anon` inherits PUBLIC. Nobody
-- granted anything; the default did.
--
-- Two functions stay reachable by `anon`, deliberately:
--
--     submit_anonymous_report        open_anonymous_report
--
-- They exist so that raising a concern or checking on one needs no account, and
-- `getAnonymousReportingSupabase` uses a session-less client for exactly that
-- reason — attaching a JWT would let the database know who lodged an anonymous
-- report. That is the whole point of the channel and it is not an oversight.

do $$
declare
  r record;
  v_fixed integer := 0;
begin
  for r in
    select p.oid::regprocedure::text as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      -- The anonymous whistleblowing channel keeps its grant.
      and p.proname not in ('submit_anonymous_report', 'open_anonymous_report')
      and has_function_privilege('anon', p.oid, 'execute')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);

    -- The scheduler's functions stay out of the browser entirely; migration 99
    -- settled that and this must not hand them back.
    if r.proname in (
      'run_leave_accrual','run_carry_forward_expiry','detect_absences',
      'finalise_attendance','run_onboarding_reminders',
      'run_certificate_expiry_notices','run_probation_reminders',
      'run_performance_reminders','run_hse_reminders','run_relations_reminders',
      'expire_disciplinary_sanctions','run_report_schedules','claim_export_jobs',
      'complete_export_job','fail_export_job','expire_export_artefacts',
      'run_report_as','notify_export_ready','execute_retention_run',
      'run_retention_sweep')
    then
      execute format('revoke all on function %s from authenticated', r.sig);
      execute format('grant execute on function %s to service_role', r.sig);
    else
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;

    v_fixed := v_fixed + 1;
  end loop;

  raise notice 'Removed the anon grant from % security-definer function(s)', v_fixed;
end $$;

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
--
-- Asserted in both directions, because each half is a different failure. Left
-- reachable, an unauthenticated caller runs payroll. Revoked too far, a signed-
-- in user cannot do their job and the breakage surfaces as a support ticket
-- rather than as a test.
do $$
declare
  v_exposed text;
  v_missing text;
begin
  select string_agg(p.proname, ', ' order by p.proname) into v_exposed
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('submit_anonymous_report', 'open_anonymous_report');

  if v_exposed is not null then
    raise exception
      'Security-definer functions still reachable by the anon key: %', v_exposed;
  end if;

  -- The anonymous channel must still work, or whistleblowing quietly stops.
  select string_agg(f, ', ') into v_missing
  from unnest(array['submit_anonymous_report', 'open_anonymous_report']) f
  where not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = f
      and has_function_privilege('anon', p.oid, 'execute'));

  if v_missing is not null then
    raise exception
      'The anonymous reporting channel lost its anon grant: %', v_missing;
  end if;

  -- A representative sample of the functions the application calls as a
  -- signed-in user. If the revoke went too far these are the first to break.
  select string_agg(f, ', ') into v_missing
  from unnest(array['submit_leave_request', 'decide_leave_request',
                    'record_clock_event', 'calculate_payroll_run',
                    'set_employee_compensation', 'apply_change_request',
                    'current_employee_id', 'request_report_export']) f
  where exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = f)
    and not exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = f
        and has_function_privilege('authenticated', p.oid, 'execute'));

  if v_missing is not null then
    raise exception
      'Signed-in users can no longer execute: %', v_missing;
  end if;
end $$;
