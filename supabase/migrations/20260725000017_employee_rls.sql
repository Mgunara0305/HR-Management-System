-- =============================================================================
-- Phase 2 / Migration 17: employee access helpers and RLS for every new table
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function app.current_employee_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.id from public.employees e
  where e.profile_id = auth.uid() and e.record_status = 'active'
  limit 1;
$$;

-- True when the caller manages the target employee anywhere up the current
-- primary reporting chain (bounded depth).
create or replace function app.is_manager_of(target_employee uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_me      uuid := app.current_employee_id();
  v_current uuid;
  v_depth   int := 0;
begin
  if v_me is null or v_me = target_employee then
    return false;
  end if;
  select a.manager_employee_id into v_current
  from public.employee_assignments a
  where a.employee_id = target_employee
    and a.effective_to is null and a.assignment_type = 'primary';
  while v_current is not null and v_depth < 12 loop
    if v_current = v_me then
      return true;
    end if;
    select a.manager_employee_id into v_current
    from public.employee_assignments a
    where a.employee_id = v_current
      and a.effective_to is null and a.assignment_type = 'primary';
    v_depth := v_depth + 1;
  end loop;
  return false;
end;
$$;

-- Central visibility rule: self, manager (active records only), or the
-- employees.read permission within the employee's company. Archived records
-- are restricted to the permission path (and the person themselves).
create or replace function app.can_view_employee(emp uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.employees e
    where e.id = emp
      and (
        e.profile_id = auth.uid()
        or (e.record_status = 'active' and app.is_manager_of(emp))
        or (e.record_status <> 'draft'
            and app.has_permission_in_company('employees.read', e.company_id))
        or (e.record_status = 'draft'
            and app.has_permission_in_company('employees.manage', e.company_id))
      )
  );
$$;

create or replace function app.can_manage_employee(emp uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.employees e
    where e.id = emp
      and app.has_permission_in_company('employees.manage', e.company_id)
  );
$$;

grant execute on function app.current_employee_id() to authenticated;
grant execute on function app.is_manager_of(uuid) to authenticated;
grant execute on function app.can_view_employee(uuid) to authenticated;
grant execute on function app.can_manage_employee(uuid) to authenticated;

-- App-facing wrapper (PostgREST exposes public only).
create or replace function public.current_employee_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.current_employee_id();
$$;

grant execute on function public.current_employee_id() to authenticated;

-- ---------------------------------------------------------------------------
-- employees
-- ---------------------------------------------------------------------------
alter table public.employees enable row level security;

create policy employees_select on public.employees
  for select to authenticated
  using ((select app.can_view_employee(id)));

create policy employees_insert on public.employees
  for insert to authenticated
  with check ((select app.has_permission_in_company('employees.manage', company_id)));

create policy employees_update on public.employees
  for update to authenticated
  using ((select app.has_permission_in_company('employees.manage', company_id)))
  with check ((select app.has_permission_in_company('employees.manage', company_id)));

-- ---------------------------------------------------------------------------
-- Identity details: hard permission gate (self may view own)
-- ---------------------------------------------------------------------------
alter table public.employee_identity_details enable row level security;

create policy identity_select on public.employee_identity_details
  for select to authenticated
  using (
    exists (
      select 1 from public.employees e
      where e.id = employee_id
        and (
          e.profile_id = auth.uid()
          or app.has_permission_in_company('employees.read_identity', e.company_id)
        )
    )
  );

create policy identity_write on public.employee_identity_details
  for all to authenticated
  using (
    exists (
      select 1 from public.employees e
      where e.id = employee_id
        and app.has_permission_in_company('employees.manage', e.company_id)
        and app.has_permission_in_company('employees.read_identity', e.company_id)
    )
  )
  with check (
    exists (
      select 1 from public.employees e
      where e.id = employee_id
        and app.has_permission_in_company('employees.manage', e.company_id)
        and app.has_permission_in_company('employees.read_identity', e.company_id)
    )
  );

-- ---------------------------------------------------------------------------
-- Person-scoped child tables (addresses, contacts, family)
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'employee_addresses','emergency_contacts','dependants','beneficiaries',
    'employee_qualifications','employee_skills','employee_languages',
    'professional_memberships','work_experience'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);

    execute format($p$
      create policy %I_select on public.%I
        for select to authenticated
        using ((select app.can_view_employee(employee_id)))
    $p$, t, t);

    execute format($p$
      create policy %I_write on public.%I
        for all to authenticated
        using ((select app.can_manage_employee(employee_id)))
        with check ((select app.can_manage_employee(employee_id)))
    $p$, t, t);
  end loop;
end
$$;

-- Employees maintain their own emergency contacts (ESS requirement).
create policy emergency_contacts_self on public.emergency_contacts
  for all to authenticated
  using (
    exists (select 1 from public.employees e
            where e.id = employee_id and e.profile_id = auth.uid())
  )
  with check (
    exists (select 1 from public.employees e
            where e.id = employee_id and e.profile_id = auth.uid())
  );

-- Skills catalogue: readable by active users; HR may extend it.
alter table public.skills enable row level security;

create policy skills_select on public.skills
  for select to authenticated
  using ((select app.is_active_user()));

create policy skills_insert on public.skills
  for insert to authenticated
  with check ((select app.has_permission('employees.manage')));

-- ---------------------------------------------------------------------------
-- Contracts and assignments
-- ---------------------------------------------------------------------------
alter table public.employee_contracts enable row level security;

create policy contracts_select on public.employee_contracts
  for select to authenticated
  using ((select app.can_view_employee(employee_id)));

create policy contracts_write on public.employee_contracts
  for all to authenticated
  using ((select app.can_manage_employee(employee_id)))
  with check ((select app.can_manage_employee(employee_id)));

alter table public.employee_assignments enable row level security;

create policy assignments_select on public.employee_assignments
  for select to authenticated
  using ((select app.can_view_employee(employee_id)));

create policy assignments_write on public.employee_assignments
  for all to authenticated
  using ((select app.can_manage_employee(employee_id)))
  with check ((select app.can_manage_employee(employee_id)));

-- ---------------------------------------------------------------------------
-- History: readable like the employee; writes only via definer functions
-- ---------------------------------------------------------------------------
alter table public.employee_history enable row level security;

create policy history_select on public.employee_history
  for select to authenticated
  using ((select app.can_view_employee(employee_id)));

-- ---------------------------------------------------------------------------
-- Notes: HR-only; the employee never sees notes about themselves.
-- Confidential notes need the extra permission.
-- ---------------------------------------------------------------------------
alter table public.employee_notes enable row level security;

create policy notes_select on public.employee_notes
  for select to authenticated
  using (
    author_id = auth.uid()
    or (
      (select app.has_permission_in_company('employees.read', company_id))
      and (
        not is_confidential
        or (select app.has_permission_in_company('employees.read_notes_confidential', company_id))
      )
    )
  );

create policy notes_insert on public.employee_notes
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and (select app.has_permission_in_company('employees.manage', company_id))
  );

create policy notes_update on public.employee_notes
  for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------------
alter table public.document_categories add column employee_can_view boolean not null default true;
alter table public.document_categories add column employee_can_upload boolean not null default false;

update public.document_categories set employee_can_view = false
 where key in ('disciplinary_document','performance_document','exit_document');
update public.document_categories set employee_can_upload = true
 where key in ('national_id','passport','cv','qualification','certificate',
               'professional_licence','medical_certificate','leave_document',
               'policy_acknowledgement','training_certificate');

alter table public.document_categories enable row level security;

create policy document_categories_select on public.document_categories
  for select to authenticated
  using ((select app.is_active_user()));

create policy document_categories_write on public.document_categories
  for all to authenticated
  using ((select app.has_permission('settings.manage')) and not is_system)
  with check ((select app.has_permission('settings.manage')));

-- Central document visibility rule.
create or replace function app.can_view_document(doc uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.documents d
    join public.document_categories c on c.id = d.category_id
    join public.employees e on e.id = d.employee_id
    where d.id = doc
      and (
        -- The employee themselves, for categories they may see
        (e.profile_id = auth.uid() and c.employee_can_view)
        -- Managers: standard categories of active reports only
        or (c.sensitivity = 'standard'
            and e.record_status = 'active'
            and app.is_manager_of(d.employee_id))
        -- Staff with document permissions, stepped by sensitivity
        or (
          app.has_permission_in_company('documents.read', d.company_id)
          and (
            c.sensitivity = 'standard'
            or (c.sensitivity = 'confidential'
                and app.has_permission_in_company('documents.read_confidential', d.company_id))
            or (c.sensitivity = 'medical'
                and app.has_permission_in_company('employees.read_medical', d.company_id))
          )
        )
      )
  );
$$;

grant execute on function app.can_view_document(uuid) to authenticated;

alter table public.documents enable row level security;

create policy documents_select on public.documents
  for select to authenticated
  using ((select app.can_view_document(id)));

create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    (select app.has_permission_in_company('documents.manage', company_id))
    or exists (
      -- Self-upload into categories flagged for employee upload
      select 1 from public.employees e
      join public.document_categories c on c.id = category_id
      where e.id = employee_id
        and e.profile_id = auth.uid()
        and c.employee_can_upload
    )
  );

create policy documents_update on public.documents
  for update to authenticated
  using ((select app.has_permission_in_company('documents.manage', company_id)))
  with check ((select app.has_permission_in_company('documents.manage', company_id)));

alter table public.document_versions enable row level security;

create policy document_versions_select on public.document_versions
  for select to authenticated
  using ((select app.can_view_document(document_id)));

create policy document_versions_insert on public.document_versions
  for insert to authenticated
  with check (
    exists (
      select 1 from public.documents d
      where d.id = document_id
        and (
          (select app.has_permission_in_company('documents.manage', d.company_id))
          or exists (
            select 1 from public.employees e
            join public.document_categories c on c.id = d.category_id
            where e.id = d.employee_id
              and e.profile_id = auth.uid()
              and c.employee_can_upload
          )
        )
    )
  );

alter table public.document_access_logs enable row level security;

create policy doc_access_select on public.document_access_logs
  for select to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id
        and (select app.has_permission_in_company('documents.manage', d.company_id))
    )
    or (select app.has_permission('audit.read'))
  );

create policy doc_access_insert on public.document_access_logs
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and (select app.can_view_document(document_id))
  );

alter table public.required_document_rules enable row level security;

create policy required_rules_select on public.required_document_rules
  for select to authenticated
  using ((select app.is_active_user()));

create policy required_rules_write on public.required_document_rules
  for all to authenticated
  using (
    case when company_id is null
      then (select app.has_permission('documents.manage'))
      else (select app.has_permission_in_company('documents.manage', company_id))
    end
  )
  with check (
    case when company_id is null
      then (select app.has_permission('documents.manage'))
      else (select app.has_permission_in_company('documents.manage', company_id))
    end
  );

-- ---------------------------------------------------------------------------
-- Change requests
-- ---------------------------------------------------------------------------
alter table public.employee_change_requests enable row level security;

create policy change_requests_select on public.employee_change_requests
  for select to authenticated
  using (
    requested_by = auth.uid()
    or exists (select 1 from public.employees e
               where e.id = employee_id and e.profile_id = auth.uid())
    or (select app.is_manager_of(employee_id))
    or (select app.has_permission_in_company('employees.read', company_id))
  );

create policy change_requests_insert on public.employee_change_requests
  for insert to authenticated
  with check (
    requested_by = auth.uid()
    and status = 'pending'
    and (
      exists (select 1 from public.employees e
              where e.id = employee_id and e.profile_id = auth.uid())
      or (select app.is_manager_of(employee_id))
      or (select app.has_permission_in_company('employees.manage', company_id))
    )
  );

-- Requesters may cancel their own pending request; approvers decide.
-- Apply happens exclusively through public.apply_change_request().
create policy change_requests_update on public.employee_change_requests
  for update to authenticated
  using (
    status = 'pending'
    and (
      requested_by = auth.uid()
      or (select app.has_permission_in_company('employees.approve_changes', company_id))
    )
  )
  with check (
    (requested_by = auth.uid() and status = 'cancelled')
    or (
      (select app.has_permission_in_company('employees.approve_changes', company_id))
      and status in ('approved','rejected')
    )
  );

-- ---------------------------------------------------------------------------
-- Imports
-- ---------------------------------------------------------------------------
alter table public.employee_import_jobs enable row level security;

create policy import_jobs_all on public.employee_import_jobs
  for all to authenticated
  using ((select app.has_permission_in_company('employees.import', company_id)))
  with check (
    (select app.has_permission_in_company('employees.import', company_id))
    and created_by = auth.uid()
  );

alter table public.employee_import_rows enable row level security;

create policy import_rows_all on public.employee_import_rows
  for all to authenticated
  using (
    exists (select 1 from public.employee_import_jobs j
            where j.id = job_id
              and (select app.has_permission_in_company('employees.import', j.company_id)))
  )
  with check (
    exists (select 1 from public.employee_import_jobs j
            where j.id = job_id
              and (select app.has_permission_in_company('employees.import', j.company_id)))
  );
