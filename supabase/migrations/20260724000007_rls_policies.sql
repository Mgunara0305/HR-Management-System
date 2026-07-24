-- =============================================================================
-- Phase 1 / Migration 7: Row Level Security for every Phase 1 table
-- =============================================================================
-- Deny by default: RLS is enabled on all tables; only the policies below
-- grant access. The service role bypasses RLS and is used exclusively by
-- server-only modules.

-- ---------------------------------------------------------------------------
-- Organisation structure
-- ---------------------------------------------------------------------------
alter table public.organisations enable row level security;

create policy organisations_select on public.organisations
  for select to authenticated
  using ((select app.is_active_user()));

create policy organisations_update on public.organisations
  for update to authenticated
  using ((select app.has_permission('organisation.manage')))
  with check ((select app.has_permission('organisation.manage')));

create policy organisations_insert on public.organisations
  for insert to authenticated
  with check ((select app.has_permission('organisation.manage')));

-- Companies: visible only inside the user's company scope.
alter table public.companies enable row level security;

create policy companies_select on public.companies
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(id)));

create policy companies_insert on public.companies
  for insert to authenticated
  with check ((select app.has_permission('organisation.manage')));

create policy companies_update on public.companies
  for update to authenticated
  using ((select app.has_permission_in_company('organisation.manage', id)))
  with check ((select app.has_permission_in_company('organisation.manage', id)));

-- Shared pattern for company-scoped structure tables.
do $$
declare
  t text;
begin
  foreach t in array array[
    'locations','branches','divisions','departments','teams','cost_centres',
    'job_families','job_grades','positions','working_calendars'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);

    execute format($p$
      create policy %I_select on public.%I
        for select to authenticated
        using (
          (select app.is_active_user())
          and (select app.in_company_scope(company_id))
        )
    $p$, t, t);

    execute format($p$
      create policy %I_insert on public.%I
        for insert to authenticated
        with check (
          (select app.has_permission_in_company('organisation.manage', company_id))
        )
    $p$, t, t);

    execute format($p$
      create policy %I_update on public.%I
        for update to authenticated
        using (
          (select app.has_permission_in_company('organisation.manage', company_id))
        )
        with check (
          (select app.has_permission_in_company('organisation.manage', company_id))
        )
    $p$, t, t);
  end loop;
end
$$;

-- Child tables that inherit company scope through their parent.
alter table public.position_headcount enable row level security;

create policy position_headcount_select on public.position_headcount
  for select to authenticated
  using (exists (
    select 1 from public.positions p
    where p.id = position_id and (select app.in_company_scope(p.company_id))
  ));

create policy position_headcount_write on public.position_headcount
  for insert to authenticated
  with check (exists (
    select 1 from public.positions p
    where p.id = position_id
      and (select app.has_permission_in_company('organisation.manage', p.company_id))
  ));

alter table public.reporting_lines enable row level security;

create policy reporting_lines_select on public.reporting_lines
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));

create policy reporting_lines_write on public.reporting_lines
  for insert to authenticated
  with check ((select app.has_permission_in_company('organisation.manage', company_id)));

alter table public.calendar_working_days enable row level security;

create policy calendar_working_days_select on public.calendar_working_days
  for select to authenticated
  using (exists (
    select 1 from public.working_calendars c
    where c.id = calendar_id and (select app.in_company_scope(c.company_id))
  ));

create policy calendar_working_days_write on public.calendar_working_days
  for all to authenticated
  using (exists (
    select 1 from public.working_calendars c
    where c.id = calendar_id
      and (select app.has_permission_in_company('organisation.manage', c.company_id))
  ))
  with check (exists (
    select 1 from public.working_calendars c
    where c.id = calendar_id
      and (select app.has_permission_in_company('organisation.manage', c.company_id))
  ));

alter table public.public_holidays enable row level security;

create policy public_holidays_select on public.public_holidays
  for select to authenticated
  using (
    (select app.is_active_user())
    and (company_id is null or (select app.in_company_scope(company_id)))
  );

create policy public_holidays_write on public.public_holidays
  for all to authenticated
  using (
    case when company_id is null
      then (select app.has_permission('organisation.manage'))
      else (select app.has_permission_in_company('organisation.manage', company_id))
    end
  )
  with check (
    case when company_id is null
      then (select app.has_permission('organisation.manage'))
      else (select app.has_permission_in_company('organisation.manage', company_id))
    end
  );

-- ---------------------------------------------------------------------------
-- Identity and access
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

create policy profiles_select_self on public.profiles
  for select to authenticated
  using (id = auth.uid());

create policy profiles_select_admin on public.profiles
  for select to authenticated
  using ((select app.has_permission('users.read')));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid() and is_active)
  with check (id = auth.uid());

create policy profiles_update_admin on public.profiles
  for update to authenticated
  using ((select app.has_permission('users.manage')))
  with check ((select app.has_permission('users.manage')));

alter table public.roles enable row level security;

create policy roles_select on public.roles
  for select to authenticated
  using ((select app.is_active_user()));

create policy roles_write on public.roles
  for all to authenticated
  using ((select app.has_permission('roles.manage')))
  with check ((select app.has_permission('roles.manage')));

alter table public.permissions enable row level security;

create policy permissions_select on public.permissions
  for select to authenticated
  using ((select app.is_active_user()));

alter table public.role_permissions enable row level security;

create policy role_permissions_select on public.role_permissions
  for select to authenticated
  using ((select app.is_active_user()));

create policy role_permissions_write on public.role_permissions
  for all to authenticated
  using ((select app.has_permission('roles.manage')))
  with check ((select app.has_permission('roles.manage')));

alter table public.user_roles enable row level security;

create policy user_roles_select_self on public.user_roles
  for select to authenticated
  using (user_id = auth.uid());

create policy user_roles_select_admin on public.user_roles
  for select to authenticated
  using ((select app.has_permission('users.read')));

create policy user_roles_write on public.user_roles
  for all to authenticated
  using ((select app.has_permission('users.manage')))
  with check ((select app.has_permission('users.manage')));

do $$
declare
  t text;
begin
  foreach t in array array[
    'user_company_scopes','user_branch_scopes','user_department_scopes'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);

    execute format($p$
      create policy %I_select_self on public.%I
        for select to authenticated
        using (user_id = auth.uid())
    $p$, t, t);

    execute format($p$
      create policy %I_select_admin on public.%I
        for select to authenticated
        using ((select app.has_permission('users.read')))
    $p$, t, t);

    execute format($p$
      create policy %I_write on public.%I
        for all to authenticated
        using ((select app.has_permission('users.manage')))
        with check ((select app.has_permission('users.manage')))
    $p$, t, t);
  end loop;
end
$$;

alter table public.delegated_approvals enable row level security;

create policy delegated_approvals_select on public.delegated_approvals
  for select to authenticated
  using (
    delegator_user_id = auth.uid()
    or delegate_user_id = auth.uid()
    or (select app.has_permission('users.read'))
  );

create policy delegated_approvals_insert on public.delegated_approvals
  for insert to authenticated
  with check (
    delegator_user_id = auth.uid()
    or (select app.has_permission('users.manage'))
  );

create policy delegated_approvals_update on public.delegated_approvals
  for update to authenticated
  using (
    delegator_user_id = auth.uid()
    or (select app.has_permission('users.manage'))
  )
  with check (
    delegator_user_id = auth.uid()
    or (select app.has_permission('users.manage'))
  );

alter table public.login_history enable row level security;

create policy login_history_select_self on public.login_history
  for select to authenticated
  using (user_id = auth.uid());

create policy login_history_select_admin on public.login_history
  for select to authenticated
  using ((select app.has_permission('audit.read')));

alter table public.security_events enable row level security;

create policy security_events_select on public.security_events
  for select to authenticated
  using ((select app.has_permission('audit.read')));

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------
alter table public.audit_logs enable row level security;

create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    (select app.has_permission('audit.read'))
    and (company_id is null or (select app.in_company_scope(company_id)))
  );
-- No insert/update/delete policies: writes go through app.write_audit or the
-- service role only.

-- ---------------------------------------------------------------------------
-- Workflow
-- ---------------------------------------------------------------------------
alter table public.workflow_definitions enable row level security;

create policy workflow_definitions_select on public.workflow_definitions
  for select to authenticated
  using (
    (select app.is_active_user())
    and (company_id is null or (select app.in_company_scope(company_id)))
  );

create policy workflow_definitions_write on public.workflow_definitions
  for all to authenticated
  using (
    case when company_id is null
      then (select app.has_permission('settings.manage'))
      else (select app.has_permission_in_company('settings.manage', company_id))
    end
  )
  with check (
    case when company_id is null
      then (select app.has_permission('settings.manage'))
      else (select app.has_permission_in_company('settings.manage', company_id))
    end
  );

alter table public.workflow_steps enable row level security;

create policy workflow_steps_select on public.workflow_steps
  for select to authenticated
  using (exists (
    select 1 from public.workflow_definitions d
    where d.id = definition_id
      and (d.company_id is null or (select app.in_company_scope(d.company_id)))
  ));

create policy workflow_steps_write on public.workflow_steps
  for all to authenticated
  using (exists (
    select 1 from public.workflow_definitions d
    where d.id = definition_id
      and case when d.company_id is null
        then (select app.has_permission('settings.manage'))
        else (select app.has_permission_in_company('settings.manage', d.company_id))
      end
  ))
  with check (exists (
    select 1 from public.workflow_definitions d
    where d.id = definition_id
      and case when d.company_id is null
        then (select app.has_permission('settings.manage'))
        else (select app.has_permission_in_company('settings.manage', d.company_id))
      end
  ));

alter table public.workflow_instances enable row level security;

create policy workflow_instances_select on public.workflow_instances
  for select to authenticated
  using (
    requested_by = auth.uid()
    or (select app.has_permission_in_company('workflows.read', company_id))
  );

alter table public.workflow_actions enable row level security;

create policy workflow_actions_select on public.workflow_actions
  for select to authenticated
  using (exists (
    select 1 from public.workflow_instances i
    where i.id = instance_id
      and (
        i.requested_by = auth.uid()
        or (select app.has_permission_in_company('workflows.read', i.company_id))
      )
  ));

-- Instance/action writes go through server-side domain services (service role
-- or definer functions added with each domain in later phases).

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

-- Users may only flip their own read state.
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

alter table public.notification_preferences enable row level security;

create policy notification_preferences_own on public.notification_preferences
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

alter table public.notification_deliveries enable row level security;

create policy notification_deliveries_select on public.notification_deliveries
  for select to authenticated
  using (exists (
    select 1 from public.notifications n
    where n.id = notification_id and n.user_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- Jobs and settings
-- ---------------------------------------------------------------------------
alter table public.scheduled_jobs enable row level security;

create policy scheduled_jobs_select on public.scheduled_jobs
  for select to authenticated
  using ((select app.has_permission('settings.read')));

create policy scheduled_jobs_write on public.scheduled_jobs
  for all to authenticated
  using ((select app.has_permission('settings.manage')))
  with check ((select app.has_permission('settings.manage')));

alter table public.job_runs enable row level security;

create policy job_runs_select on public.job_runs
  for select to authenticated
  using ((select app.has_permission('settings.read')));

alter table public.system_settings enable row level security;

create policy system_settings_select on public.system_settings
  for select to authenticated
  using (
    (select app.has_permission('settings.read'))
    and (company_id is null or (select app.in_company_scope(company_id)))
  );

create policy system_settings_write on public.system_settings
  for all to authenticated
  using (
    case when company_id is null
      then (select app.has_permission('settings.manage'))
      else (select app.has_permission_in_company('settings.manage', company_id))
    end
  )
  with check (
    case when company_id is null
      then (select app.has_permission('settings.manage'))
      else (select app.has_permission_in_company('settings.manage', company_id))
    end
  );

alter table public.numbering_sequences enable row level security;

create policy numbering_sequences_select on public.numbering_sequences
  for select to authenticated
  using ((select app.has_permission_in_company('settings.read', company_id)));

create policy numbering_sequences_write on public.numbering_sequences
  for all to authenticated
  using ((select app.has_permission_in_company('settings.manage', company_id)))
  with check ((select app.has_permission_in_company('settings.manage', company_id)));
