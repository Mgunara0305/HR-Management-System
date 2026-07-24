-- =============================================================================
-- Phase 1 / Migration 6: effective-dated system settings and numbering
-- =============================================================================

-- Effective-dated configuration. company_id null = group-level default.
-- Reads resolve the row valid for the requested date, preferring the
-- company-specific value over the group default.
create table public.system_settings (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid references public.companies (id),
  category       text not null,          -- e.g. 'general', 'leave', 'payroll', 'branding'
  key            text not null,          -- e.g. 'date_format'
  value          jsonb not null,
  effective_from date not null default current_date,
  effective_to   date,
  note           text,
  created_by     uuid references auth.users (id),
  updated_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create unique index uq_system_settings_scope
  on public.system_settings (
    coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid),
    category, key, effective_from
  );

create index idx_system_settings_lookup
  on public.system_settings (category, key, effective_from desc);

create trigger trg_system_settings_updated
  before update on public.system_settings
  for each row execute function app.set_updated_at();

-- Resolve a setting for a company on a date (company value wins over group).
create or replace function app.get_setting(
  p_category   text,
  p_key        text,
  p_company_id uuid default null,
  p_on_date    date default current_date
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select value from (
    select value,
           (company_id is not null)::int as specificity,
           effective_from
    from public.system_settings
    where category = p_category
      and key = p_key
      and (company_id = p_company_id or company_id is null)
      and effective_from <= p_on_date
      and (effective_to is null or effective_to >= p_on_date)
  ) s
  order by specificity desc, effective_from desc
  limit 1;
$$;

grant execute on function app.get_setting(text, text, uuid, date) to authenticated, service_role;

-- Per-company document/entity numbering (employee numbers, case numbers...).
create table public.numbering_sequences (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  entity      text not null,            -- e.g. 'employee', 'hr_ticket'
  prefix      text not null default '',
  padding     integer not null default 4 check (padding between 0 and 12),
  next_value  bigint not null default 1,
  updated_at  timestamptz not null default now(),
  unique (company_id, entity)
);

create trigger trg_numbering_sequences_updated
  before update on public.numbering_sequences
  for each row execute function app.set_updated_at();

-- Atomically allocate the next number for an entity in a company.
create or replace function app.next_number(p_company_id uuid, p_entity text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_prefix  text;
  v_padding integer;
  v_value   bigint;
begin
  update public.numbering_sequences
     set next_value = next_value + 1
   where company_id = p_company_id and entity = p_entity
   returning prefix, padding, next_value - 1 into v_prefix, v_padding, v_value;

  if v_value is null then
    insert into public.numbering_sequences (company_id, entity, next_value)
    values (p_company_id, p_entity, 2)
    on conflict (company_id, entity) do update
      set next_value = public.numbering_sequences.next_value + 1
    returning prefix, padding, next_value - 1 into v_prefix, v_padding, v_value;
  end if;

  return v_prefix || lpad(v_value::text, greatest(v_padding, length(v_value::text)), '0');
end;
$$;

grant execute on function app.next_number(uuid, text) to authenticated, service_role;
