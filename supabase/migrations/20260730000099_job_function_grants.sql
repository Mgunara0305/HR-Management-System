-- =============================================================================
-- Release candidate / Migration 99: the scheduled jobs could never run
-- =============================================================================
--
-- Two independent faults, each sufficient on its own to stop every background
-- job in the system, and both invisible to the tests that existed.
--
-- **The proxy answered the scheduler with a redirect.** `/api/jobs/*` was not
-- in the public-path list, so an unauthenticated POST from a scheduler was
-- sent to `/login` — a 307, which a cron runner treats as success. Fixed in
-- `src/proxy.ts`.
--
-- **Seven job functions were not executable by the service role.** Each was
-- written with `revoke all on function ... from public, anon, authenticated`,
-- which reads like "lock this down to the scheduler" and does not do that:
-- `revoke ... from public` removes the default PUBLIC grant from *every* role,
-- including `service_role`. Nothing then granted it back. Calling any of them
-- as the worker returns "permission denied for function".
--
-- The affected jobs were onboarding reminders, probation reminders,
-- performance reminders, health-and-safety reminders, employee-relations
-- reminders, training-certificate expiry notices, disciplinary-sanction expiry
-- and the report schedules. None of them had ever run.
--
-- Every pgTAP suite passed throughout, because they all call these functions
-- as `postgres`, which owns them. The tests were asking a question the
-- scheduler never gets to ask.
--
-- The grants are below. The check at the bottom is the part that matters: it
-- fails the migration if a job function is ever again left unreachable.

grant execute on function public.run_onboarding_reminders()            to service_role;
grant execute on function public.run_probation_reminders(integer)      to service_role;
grant execute on function public.run_performance_reminders()           to service_role;
grant execute on function public.run_hse_reminders()                   to service_role;
grant execute on function public.run_relations_reminders()             to service_role;
grant execute on function public.run_certificate_expiry_notices(integer) to service_role;
grant execute on function public.expire_disciplinary_sanctions()       to service_role;
grant execute on function public.run_report_schedules(date)            to service_role;

-- The ones that were already reachable, restated so the set is declared in one
-- place rather than inferred from which migration happened to get it right.
grant execute on function public.run_leave_accrual(date, uuid, boolean) to service_role;
grant execute on function public.run_carry_forward_expiry(date)         to service_role;
grant execute on function public.detect_absences(date, uuid)            to service_role;
grant execute on function public.finalise_attendance(date, uuid)        to service_role;

-- ---------------------------------------------------------------------------
-- The mirror-image fault
-- ---------------------------------------------------------------------------
--
-- Four of these were reachable by any signed-in user: `run_leave_accrual`,
-- `run_carry_forward_expiry`, `detect_absences` and `finalise_attendance`.
-- They had simply never been revoked, and EXECUTE is granted to PUBLIC by
-- default on every function Postgres creates.
--
-- The consequence was not theoretical. Any employee with a session could post
-- to PostgREST and run leave accrual for the whole company, expire everybody's
-- carry-forward, or finalise a day's attendance — operations that write to
-- balances people are paid against.
--
-- Note the revoke below names `public` as well as `anon` and `authenticated`.
-- Revoking from `authenticated` alone does nothing while the PUBLIC grant
-- stands, because `authenticated` inherits it. Getting that wrong is what
-- produced both halves of this migration.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure::text as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'run_leave_accrual','run_carry_forward_expiry','detect_absences',
        'finalise_attendance','run_onboarding_reminders',
        'run_certificate_expiry_notices','run_probation_reminders',
        'run_performance_reminders','run_hse_reminders',
        'run_relations_reminders','expire_disciplinary_sanctions',
        'run_report_schedules','claim_export_jobs','complete_export_job',
        'fail_export_job','expire_export_artefacts','run_report_as',
        'notify_export_ready')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Self-check
-- ---------------------------------------------------------------------------
--
-- A job the scheduler cannot call is a job that does not exist. Asserted in
-- both directions: reachable by the worker, unreachable from a browser.
do $$
declare
  r record;
  v_unreachable text := '';
  v_exposed     text := '';
begin
  for r in
    select p.oid::regprocedure::text as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'run_leave_accrual','run_carry_forward_expiry','detect_absences',
        'finalise_attendance','run_onboarding_reminders',
        'run_certificate_expiry_notices','run_probation_reminders',
        'run_performance_reminders','run_hse_reminders',
        'run_relations_reminders','expire_disciplinary_sanctions',
        'run_report_schedules','claim_export_jobs','complete_export_job',
        'fail_export_job','expire_export_artefacts','run_report_as',
        'notify_export_ready')
  loop
    if not has_function_privilege('service_role', r.sig, 'execute') then
      v_unreachable := v_unreachable || r.sig || ', ';
    end if;
    if has_function_privilege('authenticated', r.sig, 'execute')
       or has_function_privilege('anon', r.sig, 'execute') then
      v_exposed := v_exposed || r.sig || ', ';
    end if;
  end loop;

  if v_unreachable <> '' then
    raise exception 'Scheduled job functions the worker cannot execute: %',
      rtrim(v_unreachable, ', ');
  end if;
  if v_exposed <> '' then
    raise exception 'Scheduled job functions reachable from a browser: %',
      rtrim(v_exposed, ', ');
  end if;
end $$;
