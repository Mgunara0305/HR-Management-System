-- =============================================================================
-- Phase 6 / Migration 53: versioned policies and employee acknowledgement
-- (POL-001)
-- =============================================================================
--
-- A policy that changes without a new version cannot be relied on later: an
-- acknowledgement has to point at the exact text the person agreed to. Versions
-- are therefore immutable once published, and acknowledgements reference the
-- version rather than the policy.

create table public.policies (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),   -- null = group policy
  code          text not null,
  title         text not null,
  category      text not null default 'general'
                check (category in
                  ('general','conduct','hr','safety','it','finance',
                   'privacy','compliance','other')),
  description   text,
  owner_employee_id uuid references public.employees (id),
  review_cycle_months integer,
  is_archived   boolean not null default false,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index uq_policies_scope_code
  on public.policies
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_policies_updated
  before update on public.policies
  for each row execute function app.set_updated_at();

create table public.policy_versions (
  id            uuid primary key default gen_random_uuid(),
  policy_id     uuid not null references public.policies (id) on delete cascade,
  version_number integer not null,
  summary_of_changes text,
  body          text,
  document_id   uuid references public.documents (id),
  effective_from date not null,
  effective_to  date,
  -- Who must acknowledge, and by when.
  requires_acknowledgement boolean not null default true,
  acknowledgement_due_days integer not null default 14,
  applies_to_all boolean not null default true,
  status        text not null default 'draft'
                check (status in ('draft','published','superseded','withdrawn')),
  published_at  timestamptz,
  published_by  uuid references auth.users (id),
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (policy_id, version_number),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_policy_versions_policy
  on public.policy_versions (policy_id, version_number desc);

create trigger trg_policy_versions_updated
  before update on public.policy_versions
  for each row execute function app.set_updated_at();

-- Published text is what people agreed to; it cannot be edited afterwards.
create or replace function app.guard_published_policy()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if old.status in ('published','superseded')
     and (new.body is distinct from old.body
          or new.document_id is distinct from old.document_id
          or new.effective_from is distinct from old.effective_from
          or new.version_number is distinct from old.version_number) then
    raise exception 'Policy version % is published — issue a new version rather than editing this one.',
      old.version_number using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_policy_versions_published_guard
  before update on public.policy_versions
  for each row execute function app.guard_published_policy();

-- Which groups a version applies to when it is not company-wide.
create table public.policy_audiences (
  id            uuid primary key default gen_random_uuid(),
  version_id    uuid not null references public.policy_versions (id) on delete cascade,
  department_id uuid references public.departments (id),
  grade_id      uuid references public.job_grades (id),
  position_id   uuid references public.positions (id),
  branch_id     uuid references public.branches (id),
  employment_type text,
  created_at    timestamptz not null default now()
);

create index idx_policy_audiences_version on public.policy_audiences (version_id);

-- ---------------------------------------------------------------------------
-- Acknowledgements — append-only; withdrawing one is a new record, not an edit
-- ---------------------------------------------------------------------------
create table public.policy_acknowledgements (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  version_id   uuid not null references public.policy_versions (id) on delete cascade,
  employee_id  uuid not null references public.employees (id) on delete cascade,
  acknowledged_at timestamptz not null default now(),
  acknowledged_by uuid references auth.users (id),
  method       text not null default 'in_app'
               check (method in ('in_app','signed_document','training','other')),
  ip_address   text,
  note         text,
  document_id  uuid references public.documents (id),
  unique (version_id, employee_id)
);

create index idx_policy_acknowledgements_employee
  on public.policy_acknowledgements (employee_id);

create trigger trg_policy_acknowledgements_immutable
  before update or delete on public.policy_acknowledgements
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Publishing a version supersedes the previous one and notifies its audience
-- ---------------------------------------------------------------------------
create or replace function public.publish_policy_version(p_version uuid)
returns integer
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_version public.policy_versions;
  v_policy  public.policies;
  v_company uuid;
  v_notified int := 0;
  r record;
begin
  select * into v_version from public.policy_versions where id = p_version;
  if not found then
    raise exception 'Policy version not found' using errcode = '22000';
  end if;

  select * into v_policy from public.policies where id = v_version.policy_id;
  v_company := v_policy.company_id;

  if v_company is null then
    if not app.has_permission('policies.manage') then
      raise exception 'Not permitted' using errcode = '42501';
    end if;
  elsif not app.has_permission_in_company('policies.manage', v_company) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_version.status <> 'draft' then
    raise exception 'Only a draft version can be published (this one is %).',
      v_version.status using errcode = '22000';
  end if;

  -- Someone other than the author confirms the text before it binds people.
  if v_version.approved_by is null then
    raise exception 'A policy version must be approved before it is published'
      using errcode = '22000';
  end if;

  update public.policy_versions
     set status = 'superseded',
         effective_to = least(coalesce(effective_to, v_version.effective_from - 1),
                              v_version.effective_from - 1)
   where policy_id = v_version.policy_id
     and id <> p_version
     and status = 'published';

  update public.policy_versions
     set status = 'published', published_at = now(), published_by = auth.uid()
   where id = p_version;

  if v_version.requires_acknowledgement then
    for r in
      select e.id as employee_id, e.profile_id, e.company_id
      from public.employees e
      where e.record_status = 'active'
        and e.employment_status not in ('terminated','retired','deceased')
        and (v_company is null or e.company_id = v_company)
        and e.profile_id is not null
        and (v_version.applies_to_all
             or exists (
               select 1
               from public.policy_audiences pa
               left join public.employee_assignments ea
                 on ea.employee_id = e.id and ea.effective_to is null
               where pa.version_id = p_version
                 and (pa.department_id is null or pa.department_id = ea.department_id)
                 and (pa.grade_id is null or pa.grade_id = ea.job_grade_id)
                 and (pa.position_id is null or pa.position_id = ea.position_id)
                 and (pa.branch_id is null or pa.branch_id = ea.branch_id)
                 and (pa.employment_type is null
                      or pa.employment_type = e.employment_type)))
    loop
      perform app.notify_user(
        r.profile_id, 'policy.acknowledgement.required',
        'Please read and acknowledge: ' || v_policy.title,
        'A new version of this policy takes effect on '
          || to_char(v_version.effective_from, 'DD Mon YYYY') || '.',
        r.company_id, 'policy_version', p_version,
        '/policies', 'normal',
        'policy.ack:' || p_version::text || ':' || r.employee_id::text);
      v_notified := v_notified + 1;
    end loop;
  end if;

  perform app.write_audit(
    'publish', 'policy_version', p_version, v_company, null,
    jsonb_build_object('policy', v_policy.code,
                       'version', v_version.version_number,
                       'effective_from', v_version.effective_from,
                       'notified', v_notified));

  return v_notified;
end;
$$;

comment on function public.publish_policy_version(uuid) is
  'Publishes an approved policy version, supersedes the previous one, and asks its audience to acknowledge it.';

-- ---------------------------------------------------------------------------
-- Outstanding acknowledgements, computed rather than tracked separately
-- ---------------------------------------------------------------------------
create or replace function public.outstanding_policy_acknowledgements(
  p_employee uuid
)
returns table (
  version_id     uuid,
  policy_code    text,
  policy_title   text,
  version_number integer,
  effective_from date,
  due_on         date,
  is_overdue     boolean
)
language sql
stable
security invoker
as $$
  select
    pv.id,
    p.code,
    p.title,
    pv.version_number,
    pv.effective_from,
    pv.effective_from + pv.acknowledgement_due_days,
    current_date > pv.effective_from + pv.acknowledgement_due_days
  from public.policy_versions pv
  join public.policies p on p.id = pv.policy_id
  join public.employees e on e.id = p_employee
  where pv.status = 'published'
    and pv.requires_acknowledgement
    and (p.company_id is null or p.company_id = e.company_id)
    and not exists (
      select 1 from public.policy_acknowledgements a
      where a.version_id = pv.id and a.employee_id = p_employee)
  order by pv.effective_from;
$$;

comment on function public.outstanding_policy_acknowledgements(uuid) is
  'POL-001: the published policy versions an employee has not yet acknowledged.';
