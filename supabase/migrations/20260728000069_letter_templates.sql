-- =============================================================================
-- Phase 7 / Migration 69: HR letter templates and generation (DOC-002)
-- =============================================================================
--
-- A generated letter is a statement the organisation makes about a person, and
-- people rely on them — a bank reads an employment confirmation, a landlord
-- reads a salary letter. So:
--
--   * templates are versioned and approved before use, like policies;
--   * the merge fields a template may use are declared, so a template cannot
--     quietly pull in something the issuer is not entitled to disclose;
--   * what was actually sent is stored as rendered text, not re-rendered on
--     demand from a template that may since have changed;
--   * letters containing pay information require the compensation permission,
--     because a salary letter discloses salary.

create table public.letter_templates (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),   -- null = group template
  code          text not null,
  name          text not null,
  description   text,
  category      text not null default 'general'
                check (category in
                  ('employment','confirmation','offer','contract','disciplinary',
                   'probation','promotion','transfer','termination','reference',
                   'salary','general')),
  -- Whether the letter discloses pay. Gating on this rather than on the
  -- category means a template cannot smuggle salary into a "general" letter.
  discloses_compensation boolean not null default false,
  requires_approval_to_issue boolean not null default false,
  is_archived   boolean not null default false,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index uq_letter_templates_scope_code
  on public.letter_templates
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_letter_templates_updated
  before update on public.letter_templates
  for each row execute function app.set_updated_at();

create table public.letter_template_versions (
  id            uuid primary key default gen_random_uuid(),
  template_id   uuid not null references public.letter_templates (id) on delete cascade,
  version_number integer not null,
  subject       text,
  body          text not null,
  -- The merge fields this version is permitted to use. A field not listed is
  -- not substituted, so adding one is a deliberate, reviewable act.
  allowed_fields text[] not null default array[]::text[],
  notes         text,
  status        text not null default 'draft'
                check (status in ('draft','approved','superseded','withdrawn')),
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (template_id, version_number)
);

create index idx_letter_template_versions_template
  on public.letter_template_versions (template_id, version_number desc);

create trigger trg_letter_template_versions_updated
  before update on public.letter_template_versions
  for each row execute function app.set_updated_at();

-- An approved version is what letters were generated from; it cannot change.
create or replace function app.guard_approved_template()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if old.status in ('approved','superseded')
     and (new.body is distinct from old.body
          or new.subject is distinct from old.subject
          or new.allowed_fields is distinct from old.allowed_fields) then
    raise exception 'Template version % is approved — create a new version rather than editing it.',
      old.version_number using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_letter_template_versions_approved
  before update on public.letter_template_versions
  for each row execute function app.guard_approved_template();

-- ---------------------------------------------------------------------------
-- Generated letters
-- ---------------------------------------------------------------------------
create table public.generated_letters (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  reference     text,
  template_version_id uuid not null references public.letter_template_versions (id),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  subject       text,
  -- The text actually issued. Stored rather than re-rendered, so reprinting a
  -- letter cannot produce something different from what was sent.
  rendered_body text not null,
  merge_values  jsonb,
  purpose       text,
  addressed_to  text,
  status        text not null default 'draft'
                check (status in ('draft','pending_approval','approved','issued','void')),
  requested_by  uuid references auth.users (id),
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  issued_at     timestamptz,
  issued_by     uuid references auth.users (id),
  document_id   uuid references public.documents (id),
  void_reason   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_generated_letters_employee
  on public.generated_letters (employee_id, issued_at desc);
create index idx_generated_letters_company
  on public.generated_letters (company_id, status);

create trigger trg_generated_letters_updated
  before update on public.generated_letters
  for each row execute function app.set_updated_at();

-- An issued letter is a statement already made. It can be voided, with a
-- reason, but not rewritten.
create or replace function app.guard_issued_letter()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if old.status = 'issued'
     and (new.rendered_body is distinct from old.rendered_body
          or new.subject is distinct from old.subject
          or new.employee_id is distinct from old.employee_id) then
    raise exception 'This letter has been issued — void it and generate a new one rather than editing it.'
      using errcode = '42501';
  end if;

  if new.status = 'void' and coalesce(length(trim(new.void_reason)), 0) < 5 then
    raise exception 'Voiding a letter requires a reason' using errcode = '22000';
  end if;

  return new;
end;
$$;

create trigger trg_generated_letters_issued
  before update on public.generated_letters
  for each row execute function app.guard_issued_letter();

-- ---------------------------------------------------------------------------
-- Generation
--
-- The merge values are assembled here, from the employee record, and only the
-- fields the template version declares. A caller cannot inject a field, and a
-- template cannot reach data its issuer is not entitled to see.
-- ---------------------------------------------------------------------------
create or replace function public.generate_letter(
  p_template_version uuid,
  p_employee         uuid,
  p_purpose          text default null,
  p_addressed_to     text default null,
  p_extra            jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_version public.letter_template_versions;
  v_template public.letter_templates;
  v_emp     public.employees;
  v_id      uuid := gen_random_uuid();
  v_values  jsonb := '{}'::jsonb;
  v_body    text;
  v_subject text;
  v_field   text;
  v_company_name text;
  v_position text;
  v_salary  numeric;
  v_currency text;
begin
  select * into v_version from public.letter_template_versions
   where id = p_template_version;
  if not found then
    raise exception 'Template version not found' using errcode = '22000';
  end if;
  if v_version.status <> 'approved' then
    raise exception 'Only an approved template version can be used to generate a letter.'
      using errcode = '22000';
  end if;

  select * into v_template from public.letter_templates where id = v_version.template_id;
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    raise exception 'Employee not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('letters.generate', v_emp.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  -- A letter that states someone's pay discloses their pay.
  if v_template.discloses_compensation
     and not app.has_permission_in_company('employees.read_compensation', v_emp.company_id) then
    raise exception 'This letter discloses pay, which needs the compensation permission.'
      using errcode = '42501';
  end if;

  select c.name into v_company_name from public.companies c where c.id = v_emp.company_id;

  select coalesce(ea.job_title, p.title) into v_position
  from public.employee_assignments ea
  left join public.positions p on p.id = ea.position_id
  where ea.employee_id = p_employee and ea.effective_to is null
  order by ea.effective_from desc limit 1;

  if v_template.discloses_compensation then
    select ec.basic_salary, ec.currency_code into v_salary, v_currency
    from public.employee_compensation ec
    where ec.employee_id = p_employee and ec.effective_to is null
    order by ec.effective_from desc limit 1;
  end if;

  -- Assemble only the declared fields.
  foreach v_field in array v_version.allowed_fields loop
    v_values := v_values || jsonb_build_object(v_field,
      case v_field
        when 'employee_name' then trim(v_emp.first_name || ' ' || v_emp.surname)
        when 'employee_number' then coalesce(v_emp.employee_number, '')
        when 'company_name' then coalesce(v_company_name, '')
        when 'job_title' then coalesce(v_position, '')
        when 'start_date' then coalesce(to_char(v_emp.original_hire_date, 'DD Month YYYY'), '')
        when 'employment_type' then v_emp.employment_type
        when 'employment_status' then v_emp.employment_status
        when 'today' then to_char(current_date, 'DD Month YYYY')
        when 'basic_salary' then coalesce(to_char(v_salary, 'FM999,999,990.00'), '')
        when 'salary_currency' then coalesce(v_currency, '')
        when 'addressed_to' then coalesce(p_addressed_to, 'To whom it may concern')
        else coalesce(p_extra ->> v_field, '')
      end);
  end loop;

  -- Substitute. A placeholder for an undeclared field is left in place rather
  -- than blanked, so a template referencing something it may not use is
  -- visibly wrong instead of quietly producing an empty sentence.
  v_body := v_version.body;
  v_subject := v_version.subject;
  foreach v_field in array v_version.allowed_fields loop
    v_body := replace(v_body, '{{' || v_field || '}}', coalesce(v_values ->> v_field, ''));
    if v_subject is not null then
      v_subject := replace(v_subject, '{{' || v_field || '}}',
                           coalesce(v_values ->> v_field, ''));
    end if;
  end loop;

  insert into public.generated_letters (
    id, company_id, template_version_id, employee_id, subject, rendered_body,
    merge_values, purpose, addressed_to, status, requested_by
  ) values (
    v_id, v_emp.company_id, p_template_version, p_employee, v_subject, v_body,
    v_values, p_purpose, p_addressed_to,
    case when v_template.requires_approval_to_issue then 'pending_approval'
         else 'approved' end,
    auth.uid()
  );

  perform app.write_audit(
    'generate', 'generated_letter', v_id, v_emp.company_id, null,
    jsonb_build_object('template', v_template.code,
                       'version', v_version.version_number,
                       'employee_id', p_employee,
                       'discloses_compensation', v_template.discloses_compensation),
    p_purpose);

  return v_id;
end;
$$;

comment on function public.generate_letter(uuid, uuid, text, text, jsonb) is
  'DOC-002: renders an approved template version for an employee using only the merge fields that version declares, and stores the text actually issued.';

-- Issuing is separate from generating: somebody reads it before it goes out.
create or replace function public.issue_letter(p_letter uuid)
returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_letter public.generated_letters;
begin
  select * into v_letter from public.generated_letters where id = p_letter;
  if not found then
    raise exception 'Letter not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('letters.issue', v_letter.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_letter.status not in ('approved','draft') then
    raise exception 'A letter with status % cannot be issued.', v_letter.status
      using errcode = '22000';
  end if;

  if v_letter.status = 'draft' then
    raise exception 'This letter needs approval before it can be issued.'
      using errcode = '22000';
  end if;

  update public.generated_letters
     set status = 'issued', issued_at = now(), issued_by = auth.uid()
   where id = p_letter;

  perform app.write_audit(
    'issue', 'generated_letter', p_letter, v_letter.company_id,
    jsonb_build_object('status', v_letter.status),
    jsonb_build_object('status', 'issued', 'employee_id', v_letter.employee_id));

  return 'issued';
end;
$$;

comment on function public.issue_letter(uuid) is
  'Issues an approved letter and records who issued it and when.';
