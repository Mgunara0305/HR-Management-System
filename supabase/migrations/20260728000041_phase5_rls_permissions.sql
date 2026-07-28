-- =============================================================================
-- Phase 5 / Migration 41: permissions and row level security for recruitment,
-- onboarding, probation, performance, training and succession
-- =============================================================================
--
-- Visibility rules that shape this file:
--   * Candidate data is personal data about people outside the organisation.
--     Only recruitment holders see it. Managers do not get it by hierarchy.
--   * An employee always sees their own goals, reviews, skills and training —
--     but a review only once it has been shared with them, because an
--     in-progress draft is not yet a statement about them.
--   * A line manager sees their reports' goals, reviews and development, using
--     the existing app.is_manager_of rather than a new hierarchy.
--   * Improvement plans are sensitive: employee, their manager, and HR only.
--   * Succession and retention assessments are restricted to succession
--     holders. Being discussed as a successor — or as a retention risk — is
--     not something the subject or their manager is automatically shown.

-- ---------------------------------------------------------------------------
-- Permission catalogue additions
-- ---------------------------------------------------------------------------
insert into public.permissions (key, domain, description, is_sensitive) values
  ('recruitment.approve',   'recruitment', 'Approve workforce requests and job offers', true),
  ('recruitment.export',    'recruitment', 'Export recruitment and candidate data', true),
  ('onboarding.read',       'onboarding',  'View onboarding plans and probation records', false),
  ('onboarding.manage',     'onboarding',  'Manage onboarding plans, tasks and probation decisions', true),
  ('performance.calibrate', 'performance', 'Run calibration sessions and adjust ratings', true),
  ('performance.read_own',  'performance', 'View own goals, reviews and development', false),
  ('performance.export',    'performance', 'Export performance data', true),
  ('succession.read',       'succession',  'View critical roles, successors and retention assessments', true),
  ('succession.manage',     'succession',  'Manage succession plans, career paths and retention assessments', true)
on conflict (key) do nothing;

-- Super admin holds everything in the new domains.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'super_admin'
  and p.domain in ('recruitment','onboarding','performance','succession','training')
on conflict do nothing;

-- Sensible defaults for the roles that already exist. Deployments can change
-- these; they are a starting point, not a policy.
select app.grant_role_permissions('group_hr_director', array[
  'recruitment.read','recruitment.manage','recruitment.approve','recruitment.export',
  'onboarding.read','onboarding.manage',
  'performance.read','performance.manage','performance.calibrate','performance.export',
  'training.read','training.manage',
  'succession.read','succession.manage']);

select app.grant_role_permissions('company_hr_manager', array[
  'recruitment.read','recruitment.manage',
  'onboarding.read','onboarding.manage',
  'performance.read','performance.manage',
  'training.read','training.manage']);

select app.grant_role_permissions('line_manager', array[
  'onboarding.read','performance.read_own','training.read']);

select app.grant_role_permissions('employee', array[
  'performance.read_own','training.read']);

select app.grant_role_permissions('auditor', array[
  'recruitment.read','onboarding.read','performance.read','training.read','succession.read']);

-- ---------------------------------------------------------------------------
-- Helper: may the caller see this employee's talent records?
-- ---------------------------------------------------------------------------
create or replace function app.can_view_talent(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select app.is_own_employee(p_employee)
      or app.is_manager_of(p_employee)
      or exists (
        select 1 from public.employees e
        where e.id = p_employee
          and (app.has_permission_in_company('performance.manage', e.company_id)
               or app.has_permission_in_company('performance.read', e.company_id))
      );
$$;

comment on function app.can_view_talent(uuid) is
  'True when the caller is the employee, their manager, or holds performance permissions in that company.';

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere in this phase
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'workforce_requests','vacancies','job_postings','candidates','recruitment_stages',
    'applications','application_stage_history','talent_pools','talent_pool_members',
    'interview_criteria','application_screenings','interviews','interview_panellists',
    'interview_scorecards','interview_scores','background_checks','job_offers',
    'onboarding_templates','onboarding_template_tasks','onboarding_plans','onboarding_tasks',
    'probation_periods','probation_objectives','probation_checkins',
    'rating_scales','rating_scale_points','competency_frameworks','competencies',
    'competency_assignments','performance_cycles','performance_cycle_participants',
    'employee_goals','goal_progress_updates','performance_evidence','performance_reviews',
    'review_goal_ratings','review_competency_ratings',
    'calibration_sessions','calibration_participants','calibration_adjustments',
    'improvement_plans','improvement_plan_objectives','improvement_plan_checkins',
    'skills','role_skill_requirements','employee_skills','training_providers',
    'training_courses','training_course_skills','training_budgets','training_plans',
    'training_plan_items','training_sessions','training_enrolments',
    'critical_roles','succession_candidates','career_paths','employee_career_interests',
    'retention_assessments'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Recruitment: company-scoped, recruitment permissions only
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'workforce_requests','vacancies','candidates','applications','talent_pools',
    'job_offers'
  ] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user())
             and (select app.has_permission_in_company('recruitment.read', company_id)))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using ((select app.has_permission_in_company('recruitment.manage', company_id)))
      with check ((select app.has_permission_in_company('recruitment.manage', company_id)))
    $p$, t, t);
  end loop;
end $$;

-- Internal applicants may see their own application to a vacancy here.
create policy applications_select_own on public.applications
  for select to authenticated
  using (exists (select 1 from public.candidates c
                 where c.id = candidate_id
                   and c.employee_id is not null
                   and (select app.is_own_employee(c.employee_id))));

-- Configuration catalogues: readable in scope, writable with recruitment.manage
do $$
declare t text;
begin
  foreach t in array array['recruitment_stages','interview_criteria'] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user())
             and (company_id is null or (select app.in_company_scope(company_id))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (case when company_id is null
               then (select app.has_permission('recruitment.manage'))
               else (select app.has_permission_in_company('recruitment.manage', company_id)) end)
      with check (case when company_id is null
               then (select app.has_permission('recruitment.manage'))
               else (select app.has_permission_in_company('recruitment.manage', company_id)) end)
    $p$, t, t);
  end loop;
end $$;

-- Children of a vacancy or application inherit that record's access.
create policy job_postings_all on public.job_postings
  for all to authenticated
  using (exists (select 1 from public.vacancies v where v.id = vacancy_id
                 and (select app.has_permission_in_company('recruitment.read', v.company_id))))
  with check (exists (select 1 from public.vacancies v where v.id = vacancy_id
                 and (select app.has_permission_in_company('recruitment.manage', v.company_id))));

do $$
declare t text;
begin
  foreach t in array array[
    'application_stage_history','application_screenings','interviews','background_checks'
  ] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using (exists (select 1 from public.applications a where a.id = application_id
                     and (select app.has_permission_in_company('recruitment.read', a.company_id))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (exists (select 1 from public.applications a where a.id = application_id
                     and (select app.has_permission_in_company('recruitment.manage', a.company_id))))
      with check (exists (select 1 from public.applications a where a.id = application_id
                     and (select app.has_permission_in_company('recruitment.manage', a.company_id))))
    $p$, t, t);
  end loop;
end $$;

-- Panellists and scorecards hang off an interview.
create policy interview_panellists_all on public.interview_panellists
  for all to authenticated
  using (exists (select 1 from public.interviews i
                 join public.applications a on a.id = i.application_id
                 where i.id = interview_id
                   and (select app.has_permission_in_company('recruitment.read', a.company_id))))
  with check (exists (select 1 from public.interviews i
                 join public.applications a on a.id = i.application_id
                 where i.id = interview_id
                   and (select app.has_permission_in_company('recruitment.manage', a.company_id))));

create policy interview_scorecards_all on public.interview_scorecards
  for all to authenticated
  using (exists (select 1 from public.interviews i
                 join public.applications a on a.id = i.application_id
                 where i.id = interview_id
                   and (select app.has_permission_in_company('recruitment.read', a.company_id))))
  with check (exists (select 1 from public.interviews i
                 join public.applications a on a.id = i.application_id
                 where i.id = interview_id
                   and (select app.has_permission_in_company('recruitment.manage', a.company_id))));

create policy interview_scores_all on public.interview_scores
  for all to authenticated
  using (exists (select 1 from public.interview_scorecards sc
                 join public.interviews i on i.id = sc.interview_id
                 join public.applications a on a.id = i.application_id
                 where sc.id = scorecard_id
                   and (select app.has_permission_in_company('recruitment.read', a.company_id))))
  with check (exists (select 1 from public.interview_scorecards sc
                 join public.interviews i on i.id = sc.interview_id
                 join public.applications a on a.id = i.application_id
                 where sc.id = scorecard_id
                   and (select app.has_permission_in_company('recruitment.manage', a.company_id))));

create policy talent_pool_members_all on public.talent_pool_members
  for all to authenticated
  using (exists (select 1 from public.talent_pools p where p.id = pool_id
                 and (select app.has_permission_in_company('recruitment.read', p.company_id))))
  with check (exists (select 1 from public.talent_pools p where p.id = pool_id
                 and (select app.has_permission_in_company('recruitment.manage', p.company_id))));

-- ---------------------------------------------------------------------------
-- Onboarding templates (configuration)
-- ---------------------------------------------------------------------------
create policy onboarding_templates_select on public.onboarding_templates
  for select to authenticated
  using ((select app.is_active_user())
         and (company_id is null or (select app.in_company_scope(company_id))));
create policy onboarding_templates_write on public.onboarding_templates
  for all to authenticated
  using (case when company_id is null
           then (select app.has_permission('onboarding.manage'))
           else (select app.has_permission_in_company('onboarding.manage', company_id)) end)
  with check (case when company_id is null
           then (select app.has_permission('onboarding.manage'))
           else (select app.has_permission_in_company('onboarding.manage', company_id)) end);

create policy onboarding_template_tasks_all on public.onboarding_template_tasks
  for all to authenticated
  using (exists (select 1 from public.onboarding_templates t where t.id = template_id
                 and (t.company_id is null or (select app.in_company_scope(t.company_id)))))
  with check (exists (select 1 from public.onboarding_templates t where t.id = template_id
                 and case when t.company_id is null
                       then (select app.has_permission('onboarding.manage'))
                       else (select app.has_permission_in_company('onboarding.manage', t.company_id)) end));

-- ---------------------------------------------------------------------------
-- Onboarding plans and tasks: employee, manager, or onboarding permission
-- ---------------------------------------------------------------------------
create policy onboarding_plans_select on public.onboarding_plans
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('onboarding.read', company_id)));
create policy onboarding_plans_write on public.onboarding_plans
  for all to authenticated
  using ((select app.has_permission_in_company('onboarding.manage', company_id)))
  with check ((select app.has_permission_in_company('onboarding.manage', company_id)));

create policy onboarding_tasks_select on public.onboarding_tasks
  for select to authenticated
  using (exists (select 1 from public.onboarding_plans p where p.id = plan_id
                 and ((select app.is_own_employee(p.employee_id))
                      or (select app.is_manager_of(p.employee_id))
                      or (select app.has_permission_in_company('onboarding.read', p.company_id)))));
-- A task owner completes their own task; HR manages the whole plan.
create policy onboarding_tasks_write on public.onboarding_tasks
  for update to authenticated
  using (exists (select 1 from public.onboarding_plans p where p.id = plan_id
                 and ((select app.has_permission_in_company('onboarding.manage', p.company_id))
                      or (owner_employee_id is not null
                          and (select app.is_own_employee(owner_employee_id)))
                      or (select app.is_manager_of(p.employee_id)))))
  with check (exists (select 1 from public.onboarding_plans p where p.id = plan_id
                 and ((select app.has_permission_in_company('onboarding.manage', p.company_id))
                      or (owner_employee_id is not null
                          and (select app.is_own_employee(owner_employee_id)))
                      or (select app.is_manager_of(p.employee_id)))));
create policy onboarding_tasks_insert on public.onboarding_tasks
  for insert to authenticated
  with check (exists (select 1 from public.onboarding_plans p where p.id = plan_id
                 and (select app.has_permission_in_company('onboarding.manage', p.company_id))));
create policy onboarding_tasks_delete on public.onboarding_tasks
  for delete to authenticated
  using (exists (select 1 from public.onboarding_plans p where p.id = plan_id
                 and (select app.has_permission_in_company('onboarding.manage', p.company_id))));

-- ---------------------------------------------------------------------------
-- Probation
-- ---------------------------------------------------------------------------
create policy probation_periods_select on public.probation_periods
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('onboarding.read', company_id)));
create policy probation_periods_write on public.probation_periods
  for all to authenticated
  using ((select app.has_permission_in_company('onboarding.manage', company_id)))
  with check ((select app.has_permission_in_company('onboarding.manage', company_id)));

do $$
declare t text;
begin
  foreach t in array array['probation_objectives','probation_checkins'] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using (exists (select 1 from public.probation_periods p where p.id = probation_id
                     and ((select app.is_own_employee(p.employee_id))
                          or (select app.is_manager_of(p.employee_id))
                          or (select app.has_permission_in_company('onboarding.read', p.company_id)))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (exists (select 1 from public.probation_periods p where p.id = probation_id
                     and ((select app.has_permission_in_company('onboarding.manage', p.company_id))
                          or (select app.is_manager_of(p.employee_id)))))
      with check (exists (select 1 from public.probation_periods p where p.id = probation_id
                     and ((select app.has_permission_in_company('onboarding.manage', p.company_id))
                          or (select app.is_manager_of(p.employee_id)))))
    $p$, t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Performance configuration: readable in scope, writable with performance.manage
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['rating_scales','competency_frameworks','skills'] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user())
             and (company_id is null or (select app.in_company_scope(company_id))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (case when company_id is null
               then (select app.has_permission('performance.manage'))
               else (select app.has_permission_in_company('performance.manage', company_id)) end)
      with check (case when company_id is null
               then (select app.has_permission('performance.manage'))
               else (select app.has_permission_in_company('performance.manage', company_id)) end)
    $p$, t, t);
  end loop;
end $$;

create policy rating_scale_points_select on public.rating_scale_points
  for select to authenticated
  using (exists (select 1 from public.rating_scales s where s.id = scale_id
                 and (s.company_id is null or (select app.in_company_scope(s.company_id)))));
create policy rating_scale_points_write on public.rating_scale_points
  for all to authenticated
  using (exists (select 1 from public.rating_scales s where s.id = scale_id
                 and case when s.company_id is null
                       then (select app.has_permission('performance.manage'))
                       else (select app.has_permission_in_company('performance.manage', s.company_id)) end))
  with check (exists (select 1 from public.rating_scales s where s.id = scale_id
                 and case when s.company_id is null
                       then (select app.has_permission('performance.manage'))
                       else (select app.has_permission_in_company('performance.manage', s.company_id)) end));

create policy competencies_select on public.competencies
  for select to authenticated
  using (exists (select 1 from public.competency_frameworks f where f.id = framework_id
                 and (f.company_id is null or (select app.in_company_scope(f.company_id)))));
create policy competencies_write on public.competencies
  for all to authenticated
  using (exists (select 1 from public.competency_frameworks f where f.id = framework_id
                 and case when f.company_id is null
                       then (select app.has_permission('performance.manage'))
                       else (select app.has_permission_in_company('performance.manage', f.company_id)) end))
  with check (exists (select 1 from public.competency_frameworks f where f.id = framework_id
                 and case when f.company_id is null
                       then (select app.has_permission('performance.manage'))
                       else (select app.has_permission_in_company('performance.manage', f.company_id)) end));

create policy competency_assignments_select on public.competency_assignments
  for select to authenticated
  using ((select app.is_active_user())
         and (company_id is null or (select app.in_company_scope(company_id))));
create policy competency_assignments_write on public.competency_assignments
  for all to authenticated
  using (case when company_id is null
           then (select app.has_permission('performance.manage'))
           else (select app.has_permission_in_company('performance.manage', company_id)) end)
  with check (case when company_id is null
           then (select app.has_permission('performance.manage'))
           else (select app.has_permission_in_company('performance.manage', company_id)) end);

create policy role_skill_requirements_select on public.role_skill_requirements
  for select to authenticated
  using ((select app.is_active_user())
         and (company_id is null or (select app.in_company_scope(company_id))));
create policy role_skill_requirements_write on public.role_skill_requirements
  for all to authenticated
  using (case when company_id is null
           then (select app.has_permission('training.manage'))
           else (select app.has_permission_in_company('training.manage', company_id)) end)
  with check (case when company_id is null
           then (select app.has_permission('training.manage'))
           else (select app.has_permission_in_company('training.manage', company_id)) end);

-- Cycles are visible to everyone in scope: people need to know a cycle is open.
create policy performance_cycles_select on public.performance_cycles
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));
create policy performance_cycles_write on public.performance_cycles
  for all to authenticated
  using ((select app.has_permission_in_company('performance.manage', company_id)))
  with check ((select app.has_permission_in_company('performance.manage', company_id)));

create policy performance_cycle_participants_select on public.performance_cycle_participants
  for select to authenticated
  using ((select app.can_view_talent(employee_id)));
create policy performance_cycle_participants_write on public.performance_cycle_participants
  for all to authenticated
  using (exists (select 1 from public.performance_cycles c where c.id = cycle_id
                 and (select app.has_permission_in_company('performance.manage', c.company_id))))
  with check (exists (select 1 from public.performance_cycles c where c.id = cycle_id
                 and (select app.has_permission_in_company('performance.manage', c.company_id))));

-- ---------------------------------------------------------------------------
-- Goals: own, reports', or performance permission
-- ---------------------------------------------------------------------------
create policy employee_goals_select on public.employee_goals
  for select to authenticated
  using ((select app.can_view_talent(employee_id)));
create policy employee_goals_write on public.employee_goals
  for all to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('performance.manage', company_id)))
  with check ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('performance.manage', company_id)));

create policy goal_progress_updates_select on public.goal_progress_updates
  for select to authenticated
  using (exists (select 1 from public.employee_goals g where g.id = goal_id
                 and (select app.can_view_talent(g.employee_id))));
create policy goal_progress_updates_insert on public.goal_progress_updates
  for insert to authenticated
  with check (exists (select 1 from public.employee_goals g where g.id = goal_id
                 and ((select app.is_own_employee(g.employee_id))
                      or (select app.is_manager_of(g.employee_id))
                      or (select app.has_permission_in_company('performance.manage', g.company_id)))));

create policy performance_evidence_select on public.performance_evidence
  for select to authenticated
  using ((select app.can_view_talent(employee_id)));
create policy performance_evidence_write on public.performance_evidence
  for all to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('performance.manage', company_id)))
  with check ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('performance.manage', company_id)));

-- ---------------------------------------------------------------------------
-- Reviews: an employee sees their own only once it has been shared
-- ---------------------------------------------------------------------------
create policy performance_reviews_select on public.performance_reviews
  for select to authenticated
  using (
    (select app.is_manager_of(employee_id))
    or (select app.has_permission_in_company('performance.read', company_id))
    or (select app.has_permission_in_company('performance.manage', company_id))
    or ((select app.is_own_employee(employee_id))
        and status in ('shared','acknowledged','finalised'))
  );
create policy performance_reviews_write on public.performance_reviews
  for all to authenticated
  using ((select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('performance.manage', company_id)))
  with check ((select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('performance.manage', company_id)));
-- The employee may record their own self-assessment and acknowledgement.
create policy performance_reviews_self on public.performance_reviews
  for update to authenticated
  using ((select app.is_own_employee(employee_id))
         and status in ('self_assessment','shared'))
  with check ((select app.is_own_employee(employee_id)));

do $$
declare t text;
begin
  foreach t in array array['review_goal_ratings','review_competency_ratings'] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using (exists (select 1 from public.performance_reviews r where r.id = review_id
                     and ((select app.is_manager_of(r.employee_id))
                          or (select app.has_permission_in_company('performance.read', r.company_id))
                          or (select app.has_permission_in_company('performance.manage', r.company_id))
                          or ((select app.is_own_employee(r.employee_id))
                              and r.status in ('shared','acknowledged','finalised')))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (exists (select 1 from public.performance_reviews r where r.id = review_id
                     and ((select app.is_manager_of(r.employee_id))
                          or (select app.is_own_employee(r.employee_id))
                          or (select app.has_permission_in_company('performance.manage', r.company_id)))))
      with check (exists (select 1 from public.performance_reviews r where r.id = review_id
                     and ((select app.is_manager_of(r.employee_id))
                          or (select app.is_own_employee(r.employee_id))
                          or (select app.has_permission_in_company('performance.manage', r.company_id)))))
    $p$, t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Calibration: restricted to calibration holders. Being discussed in a
-- calibration panel is not something an employee or their manager is shown.
-- ---------------------------------------------------------------------------
create policy calibration_sessions_select on public.calibration_sessions
  for select to authenticated
  using ((select app.has_permission_in_company('performance.calibrate', company_id))
         or (select app.has_permission_in_company('performance.manage', company_id)));
create policy calibration_sessions_write on public.calibration_sessions
  for all to authenticated
  using ((select app.has_permission_in_company('performance.calibrate', company_id)))
  with check ((select app.has_permission_in_company('performance.calibrate', company_id)));

create policy calibration_participants_all on public.calibration_participants
  for all to authenticated
  using (exists (select 1 from public.calibration_sessions s where s.id = session_id
                 and (select app.has_permission_in_company('performance.calibrate', s.company_id))))
  with check (exists (select 1 from public.calibration_sessions s where s.id = session_id
                 and (select app.has_permission_in_company('performance.calibrate', s.company_id))));

create policy calibration_adjustments_select on public.calibration_adjustments
  for select to authenticated
  using (exists (select 1 from public.calibration_sessions s where s.id = session_id
                 and ((select app.has_permission_in_company('performance.calibrate', s.company_id))
                      or (select app.has_permission_in_company('performance.manage', s.company_id)))));
create policy calibration_adjustments_insert on public.calibration_adjustments
  for insert to authenticated
  with check (exists (select 1 from public.calibration_sessions s where s.id = session_id
                 and (select app.has_permission_in_company('performance.calibrate', s.company_id))));

-- ---------------------------------------------------------------------------
-- Improvement plans: employee, their manager, and HR only
-- ---------------------------------------------------------------------------
create policy improvement_plans_select on public.improvement_plans
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('performance.manage', company_id)));
create policy improvement_plans_write on public.improvement_plans
  for all to authenticated
  using ((select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('performance.manage', company_id)))
  with check ((select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('performance.manage', company_id)));

do $$
declare t text;
begin
  foreach t in array array['improvement_plan_objectives','improvement_plan_checkins'] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using (exists (select 1 from public.improvement_plans p where p.id = plan_id
                     and ((select app.is_own_employee(p.employee_id))
                          or (select app.is_manager_of(p.employee_id))
                          or (select app.has_permission_in_company('performance.manage', p.company_id)))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (exists (select 1 from public.improvement_plans p where p.id = plan_id
                     and ((select app.is_manager_of(p.employee_id))
                          or (select app.has_permission_in_company('performance.manage', p.company_id)))))
      with check (exists (select 1 from public.improvement_plans p where p.id = plan_id
                     and ((select app.is_manager_of(p.employee_id))
                          or (select app.has_permission_in_company('performance.manage', p.company_id)))))
    $p$, t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Training
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['training_providers','training_courses'] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user())
             and (company_id is null or (select app.in_company_scope(company_id))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (case when company_id is null
               then (select app.has_permission('training.manage'))
               else (select app.has_permission_in_company('training.manage', company_id)) end)
      with check (case when company_id is null
               then (select app.has_permission('training.manage'))
               else (select app.has_permission_in_company('training.manage', company_id)) end)
    $p$, t, t);
  end loop;
end $$;

create policy training_course_skills_all on public.training_course_skills
  for all to authenticated
  using (exists (select 1 from public.training_courses c where c.id = course_id
                 and (c.company_id is null or (select app.in_company_scope(c.company_id)))))
  with check (exists (select 1 from public.training_courses c where c.id = course_id
                 and case when c.company_id is null
                       then (select app.has_permission('training.manage'))
                       else (select app.has_permission_in_company('training.manage', c.company_id)) end));

-- Budgets are financial: training managers only, not every employee.
create policy training_budgets_select on public.training_budgets
  for select to authenticated
  using ((select app.has_permission_in_company('training.read', company_id))
         and (select app.has_permission_in_company('training.manage', company_id)));
create policy training_budgets_write on public.training_budgets
  for all to authenticated
  using ((select app.has_permission_in_company('training.manage', company_id)))
  with check ((select app.has_permission_in_company('training.manage', company_id)));

create policy training_sessions_select on public.training_sessions
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));
create policy training_sessions_write on public.training_sessions
  for all to authenticated
  using ((select app.has_permission_in_company('training.manage', company_id)))
  with check ((select app.has_permission_in_company('training.manage', company_id)));

create policy training_plans_select on public.training_plans
  for select to authenticated
  using ((employee_id is not null and (select app.can_view_talent(employee_id)))
         or (select app.has_permission_in_company('training.read', company_id)));
create policy training_plans_write on public.training_plans
  for all to authenticated
  using ((select app.has_permission_in_company('training.manage', company_id))
         or (employee_id is not null and (select app.is_manager_of(employee_id))))
  with check ((select app.has_permission_in_company('training.manage', company_id))
         or (employee_id is not null and (select app.is_manager_of(employee_id))));

create policy training_plan_items_all on public.training_plan_items
  for all to authenticated
  using (exists (select 1 from public.training_plans p where p.id = plan_id
                 and ((p.employee_id is not null and (select app.can_view_talent(p.employee_id)))
                      or (select app.has_permission_in_company('training.read', p.company_id)))))
  with check (exists (select 1 from public.training_plans p where p.id = plan_id
                 and ((select app.has_permission_in_company('training.manage', p.company_id))
                      or (p.employee_id is not null and (select app.is_manager_of(p.employee_id))))));

create policy training_enrolments_select on public.training_enrolments
  for select to authenticated
  using ((select app.can_view_talent(employee_id))
         or exists (select 1 from public.training_sessions s where s.id = session_id
                    and (select app.has_permission_in_company('training.read', s.company_id))));
create policy training_enrolments_write on public.training_enrolments
  for all to authenticated
  using (exists (select 1 from public.training_sessions s where s.id = session_id
                 and (select app.has_permission_in_company('training.manage', s.company_id))))
  with check (exists (select 1 from public.training_sessions s where s.id = session_id
                 and (select app.has_permission_in_company('training.manage', s.company_id))));

create policy employee_skills_select on public.employee_skills
  for select to authenticated
  using ((select app.can_view_talent(employee_id))
         or (select app.has_permission_in_company('training.read', company_id)));
create policy employee_skills_write on public.employee_skills
  for all to authenticated
  using ((select app.has_permission_in_company('training.manage', company_id))
         or (select app.is_manager_of(employee_id)))
  with check ((select app.has_permission_in_company('training.manage', company_id))
         or (select app.is_manager_of(employee_id)));

-- ---------------------------------------------------------------------------
-- Succession: restricted. Career interests belong to the employee.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['critical_roles','career_paths','retention_assessments'] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.has_permission_in_company('succession.read', company_id)))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using ((select app.has_permission_in_company('succession.manage', company_id)))
      with check ((select app.has_permission_in_company('succession.manage', company_id)))
    $p$, t, t);
  end loop;
end $$;

create policy succession_candidates_select on public.succession_candidates
  for select to authenticated
  using (exists (select 1 from public.critical_roles r where r.id = critical_role_id
                 and (select app.has_permission_in_company('succession.read', r.company_id))));
create policy succession_candidates_write on public.succession_candidates
  for all to authenticated
  using (exists (select 1 from public.critical_roles r where r.id = critical_role_id
                 and (select app.has_permission_in_company('succession.manage', r.company_id))))
  with check (exists (select 1 from public.critical_roles r where r.id = critical_role_id
                 and (select app.has_permission_in_company('succession.manage', r.company_id))));

-- An employee's stated career aspirations are their own to record.
create policy employee_career_interests_select on public.employee_career_interests
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or exists (select 1 from public.employees e where e.id = employee_id
                    and (select app.has_permission_in_company('succession.read', e.company_id))));
create policy employee_career_interests_write on public.employee_career_interests
  for all to authenticated
  using ((select app.is_own_employee(employee_id))
         or exists (select 1 from public.employees e where e.id = employee_id
                    and (select app.has_permission_in_company('succession.manage', e.company_id))))
  with check ((select app.is_own_employee(employee_id))
         or exists (select 1 from public.employees e where e.id = employee_id
                    and (select app.has_permission_in_company('succession.manage', e.company_id))));

-- ---------------------------------------------------------------------------
-- Table privileges — deny-by-default, matching ADR-009
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'workforce_requests','vacancies','job_postings','candidates','recruitment_stages',
    'applications','application_stage_history','talent_pools','talent_pool_members',
    'interview_criteria','application_screenings','interviews','interview_panellists',
    'interview_scorecards','interview_scores','background_checks','job_offers',
    'onboarding_templates','onboarding_template_tasks','onboarding_plans','onboarding_tasks',
    'probation_periods','probation_objectives','probation_checkins',
    'rating_scales','rating_scale_points','competency_frameworks','competencies',
    'competency_assignments','performance_cycles','performance_cycle_participants',
    'employee_goals','goal_progress_updates','performance_evidence','performance_reviews',
    'review_goal_ratings','review_competency_ratings',
    'calibration_sessions','calibration_participants','calibration_adjustments',
    'improvement_plans','improvement_plan_objectives','improvement_plan_checkins',
    'skills','role_skill_requirements','employee_skills','training_providers',
    'training_courses','training_course_skills','training_budgets','training_plans',
    'training_plan_items','training_sessions','training_enrolments',
    'critical_roles','succession_candidates','career_paths','employee_career_interests',
    'retention_assessments'
  ] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Functions: explicit grants, never PUBLIC (ADR-009 / migration 12).
do $$
declare f text;
begin
  foreach f in array array[
    'public.decide_workforce_request(uuid, text, text)',
    'public.decide_job_offer(uuid, text, text)',
    'public.convert_candidate_to_employee(uuid)',
    'public.create_onboarding_plan(uuid, uuid, date, uuid)',
    'public.decide_probation(uuid, text, text, date)',
    'public.explain_performance_review(uuid)',
    'public.calculate_review_score(uuid)',
    'public.apply_calibration(uuid, uuid, numeric, text)',
    'public.finalise_performance_review(uuid, text)',
    'public.close_improvement_plan(uuid, text, text, date)',
    'public.analyse_skill_gaps(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
