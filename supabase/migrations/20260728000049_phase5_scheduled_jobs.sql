-- =============================================================================
-- Phase 5 / Migration 49: scheduled work — onboarding reminders and
-- escalations, certificate expiry notices, and probation and review deadlines
-- =============================================================================
--
-- ONB-001 requires reminders and escalations; TRN-001 requires certificate
-- expiry to be managed rather than merely recorded. Each function is
-- idempotent through the notification logical key, so a retry or a double
-- schedule cannot deliver the same message twice.

-- ---------------------------------------------------------------------------
-- Onboarding: mark overdue tasks, remind their owners, escalate stragglers
-- ---------------------------------------------------------------------------
create or replace function public.run_onboarding_reminders()
returns jsonb
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_overdue int := 0;
  v_reminded int := 0;
  v_escalated int := 0;
  r record;
begin
  -- A task past its due date is overdue, whoever forgot it.
  update public.onboarding_tasks
     set status = 'overdue'
   where status in ('pending', 'in_progress')
     and due_date is not null
     and due_date < current_date;
  get diagnostics v_overdue = row_count;

  -- Remind the owner ahead of the due date, once.
  for r in
    select t.id, t.title, t.due_date, t.plan_id, p.company_id, p.employee_id,
           e.profile_id as owner_profile
    from public.onboarding_tasks t
    join public.onboarding_plans p on p.id = t.plan_id
    left join public.employees e on e.id = t.owner_employee_id
    where t.status in ('pending', 'in_progress')
      and t.due_date is not null
      and t.due_date <= current_date + 3
      and t.reminder_sent_at is null
      and e.profile_id is not null
  loop
    perform app.notify_user(
      r.owner_profile, 'onboarding.task.due',
      'Onboarding task due: ' || r.title,
      'This task is due on ' || to_char(r.due_date, 'DD Mon YYYY') || '.',
      r.company_id, 'onboarding_task', r.id,
      '/onboarding/' || r.plan_id, 'normal',
      'onboarding.task.due:' || r.id::text);

    update public.onboarding_tasks set reminder_sent_at = now() where id = r.id;
    v_reminded := v_reminded + 1;
  end loop;

  -- Escalate to whoever holds onboarding.manage in that company when a
  -- mandatory task has been overdue for too long.
  for r in
    select t.id, t.title, t.due_date, t.plan_id, p.company_id
    from public.onboarding_tasks t
    join public.onboarding_plans p on p.id = t.plan_id
    where t.status = 'overdue'
      and t.is_mandatory
      and t.escalated_at is null
      and t.due_date < current_date - coalesce(
            (select tt.escalate_after_days
             from public.onboarding_template_tasks tt
             where tt.id = t.template_task_id), 7)
  loop
    perform app.notify_user(
      ur.user_id, 'onboarding.task.escalated',
      'Onboarding task overdue: ' || r.title,
      'A mandatory onboarding task has been overdue since '
        || to_char(r.due_date, 'DD Mon YYYY') || '.',
      r.company_id, 'onboarding_task', r.id,
      '/onboarding/' || r.plan_id, 'high',
      'onboarding.task.escalated:' || r.id::text)
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions pm on pm.id = rp.permission_id
    where pm.key = 'onboarding.manage'
      and (ur.company_id = r.company_id or ur.company_id is null);

    update public.onboarding_tasks set escalated_at = now() where id = r.id;
    v_escalated := v_escalated + 1;
  end loop;

  return jsonb_build_object('marked_overdue', v_overdue,
                            'reminded', v_reminded,
                            'escalated', v_escalated);
end;
$$;

comment on function public.run_onboarding_reminders() is
  'Marks overdue onboarding tasks, reminds their owners once, and escalates overdue mandatory tasks to onboarding managers.';

-- ---------------------------------------------------------------------------
-- Certificates and skills nearing expiry
-- ---------------------------------------------------------------------------
create or replace function public.run_certificate_expiry_notices(
  p_days_ahead int default 60
)
returns jsonb
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_notified int := 0;
  r record;
begin
  for r in
    select es.id, es.employee_id, es.expires_on, es.company_id,
           s.name as skill_name, e.profile_id
    from public.employee_skills es
    join public.skills s on s.id = es.skill_id
    join public.employees e on e.id = es.employee_id
    where es.expires_on is not null
      and es.expires_on <= current_date + p_days_ahead
      and es.expires_on >= current_date - 30
      and e.profile_id is not null
      and e.employment_status not in ('terminated', 'retired', 'deceased')
  loop
    perform app.notify_user(
      r.profile_id, 'training.certificate.expiring',
      r.skill_name || ' certificate expires soon',
      'Your ' || r.skill_name || ' certificate expires on '
        || to_char(r.expires_on, 'DD Mon YYYY') || '.',
      r.company_id, 'employee_skill', r.id,
      '/my/training', 'normal',
      -- One notice per certificate per expiry date, so renewing and
      -- re-expiring later produces a fresh notice rather than silence.
      'training.certificate.expiring:' || r.id::text || ':' || r.expires_on::text);
    v_notified := v_notified + 1;
  end loop;

  return jsonb_build_object('notified', v_notified, 'days_ahead', p_days_ahead);
end;
$$;

comment on function public.run_certificate_expiry_notices(int) is
  'Notifies employees whose recorded certificates expire within the given window.';

-- ---------------------------------------------------------------------------
-- Probation periods approaching their end date
-- ---------------------------------------------------------------------------
create or replace function public.run_probation_reminders(
  p_days_ahead int default 14
)
returns jsonb
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_notified int := 0;
  r record;
begin
  for r in
    select pp.id, pp.end_date, pp.company_id, pp.employee_id,
           e.first_name || ' ' || e.surname as employee_name,
           a.manager_employee_id,
           m.profile_id as manager_profile
    from public.probation_periods pp
    join public.employees e on e.id = pp.employee_id
    left join public.employee_assignments a
      on a.employee_id = pp.employee_id and a.effective_to is null
    left join public.employees m on m.id = a.manager_employee_id
    where pp.status in ('active', 'extended')
      and pp.end_date <= current_date + p_days_ahead
      and m.profile_id is not null
  loop
    perform app.notify_user(
      r.manager_profile, 'probation.ending',
      'Probation ending: ' || r.employee_name,
      'Probation ends on ' || to_char(r.end_date, 'DD Mon YYYY')
        || '. Assess the objectives and record a decision.',
      r.company_id, 'probation_period', r.id,
      '/onboarding/probation/' || r.id, 'high',
      'probation.ending:' || r.id::text || ':' || r.end_date::text);
    v_notified := v_notified + 1;
  end loop;

  return jsonb_build_object('notified', v_notified);
end;
$$;

comment on function public.run_probation_reminders(int) is
  'Reminds line managers of probation periods ending within the given window.';

-- ---------------------------------------------------------------------------
-- Performance cycle deadlines
-- ---------------------------------------------------------------------------
create or replace function public.run_performance_reminders()
returns jsonb
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_notified int := 0;
  r record;
begin
  -- Self-assessment outstanding as the deadline approaches.
  for r in
    select rv.id, rv.company_id, c.self_assessment_due, c.name as cycle_name,
           e.profile_id
    from public.performance_reviews rv
    join public.performance_cycles c on c.id = rv.cycle_id
    join public.employees e on e.id = rv.employee_id
    where c.status in ('self_assessment', 'goal_setting')
      and c.self_assessment_due is not null
      and c.self_assessment_due <= current_date + 7
      and rv.self_submitted_at is null
      and e.profile_id is not null
  loop
    perform app.notify_user(
      r.profile_id, 'performance.self_assessment.due',
      'Self-assessment due for ' || r.cycle_name,
      'Your self-assessment is due on '
        || to_char(r.self_assessment_due, 'DD Mon YYYY') || '.',
      r.company_id, 'performance_review', r.id,
      '/my/performance', 'normal',
      'performance.self.due:' || r.id::text || ':' || r.self_assessment_due::text);
    v_notified := v_notified + 1;
  end loop;

  -- Manager review outstanding as the deadline approaches.
  for r in
    select rv.id, rv.company_id, c.manager_review_due, c.name as cycle_name,
           m.profile_id
    from public.performance_reviews rv
    join public.performance_cycles c on c.id = rv.cycle_id
    join public.employees m on m.id = rv.reviewer_employee_id
    where c.status in ('manager_review', 'self_assessment')
      and c.manager_review_due is not null
      and c.manager_review_due <= current_date + 7
      and rv.manager_submitted_at is null
      and m.profile_id is not null
  loop
    perform app.notify_user(
      r.profile_id, 'performance.manager_review.due',
      'Reviews due for ' || r.cycle_name,
      'A review you own is due on '
        || to_char(r.manager_review_due, 'DD Mon YYYY') || '.',
      r.company_id, 'performance_review', r.id,
      '/performance/reviews/' || r.id, 'normal',
      'performance.manager.due:' || r.id::text || ':' || r.manager_review_due::text);
    v_notified := v_notified + 1;
  end loop;

  return jsonb_build_object('notified', v_notified);
end;
$$;

comment on function public.run_performance_reminders() is
  'Reminds employees and reviewers of outstanding assessments as cycle deadlines approach.';

-- These run from the scheduled-job endpoint under the service role only.
do $$
declare f text;
begin
  foreach f in array array[
    'public.run_onboarding_reminders()',
    'public.run_certificate_expiry_notices(int)',
    'public.run_probation_reminders(int)',
    'public.run_performance_reminders()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
