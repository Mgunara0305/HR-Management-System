-- =============================================================================
-- Phase 2 / Migration 16: employee change requests, imports, profile
-- completion, and the transactional apply/finalise functions
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Change requests (employee data-change workflow)
-- ---------------------------------------------------------------------------
create table public.employee_change_requests (
  id               uuid primary key default gen_random_uuid(),
  employee_id      uuid not null references public.employees (id) on delete cascade,
  company_id       uuid not null references public.companies (id),
  request_type     text not null check (request_type in
                     ('personal_correction','contact_change','emergency_contact_change',
                      'address_change','department_transfer','branch_transfer',
                      'company_transfer','position_change','manager_change',
                      'status_change','contract_renewal')),
  current_values   jsonb not null default '{}'::jsonb,
  requested_values jsonb not null,
  reason           text,
  effective_date   date not null default current_date,
  status           text not null default 'pending'
                   check (status in ('pending','approved','rejected','cancelled','applied')),
  requested_by     uuid not null references public.profiles (id),
  decided_by       uuid references public.profiles (id),
  decided_at       timestamptz,
  decision_note    text,
  applied_at       timestamptz,
  history_id       uuid references public.employee_history (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index idx_change_requests_employee on public.employee_change_requests (employee_id, created_at desc);
create index idx_change_requests_pending on public.employee_change_requests (company_id, status)
  where status = 'pending';

create trigger trg_change_requests_updated
  before update on public.employee_change_requests
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Import jobs and rows
-- ---------------------------------------------------------------------------
create table public.employee_import_jobs (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  kind        text not null check (kind in
                ('employees','qualifications','skills','dependants','history','document_register')),
  file_name   text not null,
  status      text not null default 'uploaded'
              check (status in ('uploaded','mapped','validated','failed','imported','cancelled')),
  column_mapping jsonb not null default '{}'::jsonb,
  totals      jsonb not null default '{}'::jsonb,   -- {rows, valid, invalid, imported}
  created_by  uuid not null references public.profiles (id),
  created_at  timestamptz not null default now(),
  finished_at timestamptz,
  updated_at  timestamptz not null default now()
);

create index idx_import_jobs_company on public.employee_import_jobs (company_id, created_at desc);

create trigger trg_import_jobs_updated
  before update on public.employee_import_jobs
  for each row execute function app.set_updated_at();

create table public.employee_import_rows (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.employee_import_jobs (id) on delete cascade,
  row_no      integer not null,
  raw         jsonb not null,
  parsed      jsonb,
  status      text not null default 'pending'
              check (status in ('pending','valid','invalid','imported','skipped')),
  errors      jsonb not null default '[]'::jsonb,
  employee_id uuid references public.employees (id),
  unique (job_id, row_no)
);

create index idx_import_rows_job on public.employee_import_rows (job_id, status);

-- ---------------------------------------------------------------------------
-- Profile completion (security_invoker view: caller's RLS applies)
-- ---------------------------------------------------------------------------
create or replace view public.employee_profile_completion
with (security_invoker = true) as
select
  e.id as employee_id,
  e.company_id,
  (
    (e.first_name <> '')::int + (e.surname <> '')::int +
    (e.date_of_birth is not null)::int + (e.gender <> 'unspecified')::int +
    (e.phone is not null)::int +
    (coalesce(e.personal_email, e.work_email) is not null)::int +
    (e.original_hire_date is not null)::int +
    (e.photo_path is not null)::int +
    exists(select 1 from public.employee_identity_details i
           where i.employee_id = e.id and i.national_id is not null)::int +
    exists(select 1 from public.employee_addresses a
           where a.employee_id = e.id and a.is_current)::int +
    exists(select 1 from public.emergency_contacts c where c.employee_id = e.id)::int +
    exists(select 1 from public.employee_assignments s
           where s.employee_id = e.id and s.effective_to is null)::int +
    exists(select 1 from public.employee_contracts k
           where k.employee_id = e.id and k.status = 'active')::int +
    exists(select 1 from public.employee_qualifications q where q.employee_id = e.id)::int +
    exists(select 1 from public.documents d
           where d.employee_id = e.id and d.status = 'active')::int
  ) * 100 / 15 as completion_percent
from public.employees e
where e.record_status <> 'draft';

-- ---------------------------------------------------------------------------
-- Finalise a draft employee: allocate the number, activate, open history —
-- one transaction, idempotent (re-running on an active employee is an error).
-- Caller permission is checked by the server action; this function re-checks.
-- ---------------------------------------------------------------------------
create or replace function public.finalize_employee(
  p_employee_id uuid,
  p_effective_date date default current_date,
  p_reason text default null
)
returns text  -- the allocated employee number
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_emp public.employees%rowtype;
  v_number text;
begin
  select * into v_emp from public.employees where id = p_employee_id for update;
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  if not app.has_permission_in_company('employees.manage', v_emp.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if v_emp.record_status <> 'draft' then
    raise exception 'Employee is not a draft' using errcode = '22000';
  end if;
  if v_emp.first_name = '' or v_emp.surname = '' then
    raise exception 'First name and surname are required' using errcode = '22000';
  end if;
  if not exists (select 1 from public.employee_assignments a
                 where a.employee_id = p_employee_id and a.effective_to is null) then
    raise exception 'An organisational assignment is required' using errcode = '22000';
  end if;

  v_number := app.next_number(v_emp.company_id, 'employee');

  update public.employees
     set record_status = 'active',
         employee_number = v_number,
         original_hire_date = coalesce(original_hire_date, p_effective_date),
         current_start_date = coalesce(current_start_date, p_effective_date),
         updated_by = auth.uid()
   where id = p_employee_id;

  insert into public.employee_history (
    employee_id, company_id, change_type, new_values,
    effective_date, reason, requested_by, approved_by
  ) values (
    p_employee_id, v_emp.company_id, 'hired',
    jsonb_build_object('employee_number', v_number),
    p_effective_date, p_reason, auth.uid(), auth.uid()
  );

  return v_number;
end;
$$;

grant execute on function public.finalize_employee(uuid, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Apply an approved change request transactionally and idempotently.
-- Handles snapshot fields, assignment succession, and history in one place.
-- ---------------------------------------------------------------------------
create or replace function public.apply_change_request(
  p_request_id uuid,
  p_decision_note text default null
)
returns uuid  -- history id
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_req public.employee_change_requests%rowtype;
  v_history_id uuid;
  v_open public.employee_assignments%rowtype;
  v_change_type text;
  v_new jsonb;
begin
  select * into v_req from public.employee_change_requests
   where id = p_request_id for update;
  if not found then
    raise exception 'Change request not found' using errcode = 'P0002';
  end if;
  if not app.has_permission_in_company('employees.approve_changes', v_req.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  -- Idempotency: only a pending request can be applied; retries are no-ops.
  if v_req.status = 'applied' then
    return v_req.history_id;
  end if;
  if v_req.status <> 'pending' then
    raise exception 'Request is % and cannot be applied', v_req.status
      using errcode = '22000';
  end if;

  v_new := v_req.requested_values;

  if v_req.request_type in ('personal_correction','contact_change') then
    update public.employees e
       set title           = coalesce(v_new->>'title', e.title),
           first_name      = coalesce(v_new->>'first_name', e.first_name),
           middle_names    = coalesce(v_new->>'middle_names', e.middle_names),
           surname         = coalesce(v_new->>'surname', e.surname),
           preferred_name  = coalesce(v_new->>'preferred_name', e.preferred_name),
           marital_status  = coalesce(v_new->>'marital_status', e.marital_status),
           phone           = coalesce(v_new->>'phone', e.phone),
           alt_phone       = coalesce(v_new->>'alt_phone', e.alt_phone),
           personal_email  = coalesce(v_new->>'personal_email', e.personal_email::text)::citext,
           updated_by      = auth.uid()
     where e.id = v_req.employee_id;
    v_change_type := case v_req.request_type
      when 'contact_change' then 'contact_change' else 'detail_correction' end;

  elsif v_req.request_type = 'status_change' then
    update public.employees
       set employment_status = v_new->>'employment_status',
           updated_by = auth.uid()
     where id = v_req.employee_id;
    v_change_type := 'status_change';

  elsif v_req.request_type in ('department_transfer','branch_transfer','company_transfer',
                               'position_change','manager_change') then
    select * into v_open from public.employee_assignments
     where employee_id = v_req.employee_id
       and effective_to is null and assignment_type = 'primary'
       for update;
    if not found then
      raise exception 'Employee has no open assignment' using errcode = '22000';
    end if;

    -- Close the current assignment the day before the change takes effect.
    update public.employee_assignments
       set effective_to = v_req.effective_date - 1
     where id = v_open.id;

    insert into public.employee_assignments (
      employee_id, company_id, branch_id, division_id, department_id, team_id,
      cost_centre_id, location_id, position_id, job_grade_id, job_title,
      manager_employee_id, dotted_manager_employee_id, assignment_type,
      effective_from, change_reason, created_by
    ) values (
      v_req.employee_id,
      coalesce((v_new->>'company_id')::uuid, v_open.company_id),
      coalesce((v_new->>'branch_id')::uuid, v_open.branch_id),
      coalesce((v_new->>'division_id')::uuid, v_open.division_id),
      coalesce((v_new->>'department_id')::uuid, v_open.department_id),
      coalesce((v_new->>'team_id')::uuid, v_open.team_id),
      coalesce((v_new->>'cost_centre_id')::uuid, v_open.cost_centre_id),
      coalesce((v_new->>'location_id')::uuid, v_open.location_id),
      coalesce((v_new->>'position_id')::uuid, v_open.position_id),
      coalesce((v_new->>'job_grade_id')::uuid, v_open.job_grade_id),
      coalesce(v_new->>'job_title', v_open.job_title),
      coalesce((v_new->>'manager_employee_id')::uuid, v_open.manager_employee_id),
      v_open.dotted_manager_employee_id,
      'primary', v_req.effective_date, v_req.reason, auth.uid()
    );

    if v_req.request_type = 'company_transfer' then
      update public.employees
         set company_id = coalesce((v_new->>'company_id')::uuid, company_id),
             updated_by = auth.uid()
       where id = v_req.employee_id;
    end if;

    v_change_type := case v_req.request_type
      when 'department_transfer' then 'transfer_department'
      when 'branch_transfer'     then 'transfer_branch'
      when 'company_transfer'    then 'transfer_company'
      when 'position_change'     then 'position_change'
      else 'manager_change' end;

  elsif v_req.request_type in ('address_change','emergency_contact_change') then
    -- Applied by the server action to the child tables; the function records
    -- the decision and history so approval remains transactional.
    v_change_type := case v_req.request_type
      when 'address_change' then 'address_change'
      else 'emergency_contact_change' end;

  elsif v_req.request_type = 'contract_renewal' then
    update public.employee_contracts
       set status = 'renewed'
     where employee_id = v_req.employee_id and status = 'active';
    insert into public.employee_contracts (
      employee_id, company_id, contract_type, start_date, end_date,
      notice_period_days, status, created_by
    ) values (
      v_req.employee_id, v_req.company_id,
      coalesce(v_new->>'contract_type', 'fixed_term'),
      v_req.effective_date,
      (v_new->>'end_date')::date,
      coalesce((v_new->>'notice_period_days')::int, 30),
      'active', auth.uid()
    );
    v_change_type := 'contract_renewal';
  else
    raise exception 'Unsupported request type %', v_req.request_type
      using errcode = '22000';
  end if;

  insert into public.employee_history (
    employee_id, company_id, change_type, previous_values, new_values,
    effective_date, reason, requested_by, approved_by
  ) values (
    v_req.employee_id, v_req.company_id, v_change_type,
    v_req.current_values, v_req.requested_values,
    v_req.effective_date, v_req.reason,
    (select p.id from public.profiles p where p.id = v_req.requested_by),
    auth.uid()
  )
  returning id into v_history_id;

  update public.employee_change_requests
     set status = 'applied',
         decided_by = auth.uid(),
         decided_at = coalesce(decided_at, now()),
         decision_note = coalesce(p_decision_note, decision_note),
         applied_at = now(),
         history_id = v_history_id
   where id = p_request_id;

  return v_history_id;
end;
$$;

grant execute on function public.apply_change_request(uuid, text) to authenticated;
