-- =============================================================================
-- Phase 2 / Migration 15: employee document management + private storage
-- =============================================================================
-- All file access is server-mediated: the private bucket accepts NO direct
-- client operations (no storage.objects policies for anon/authenticated).
-- Server actions check the document-level permission in the database, then
-- use the service role for storage I/O and emit short-lived signed URLs.
-- Storage paths are never authorisation.

-- ---------------------------------------------------------------------------
-- Private bucket (10 MB cap; common document/image types only)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'employee-documents', 'employee-documents', false, 10485760,
  array[
    'application/pdf',
    'image/jpeg','image/png','image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Categories (system rows seeded; administrators may add custom ones)
-- ---------------------------------------------------------------------------
create table public.document_categories (
  id           uuid primary key default gen_random_uuid(),
  key          text not null unique,
  name         text not null,
  sensitivity  text not null default 'standard'
               check (sensitivity in ('standard','confidential','medical')),
  requires_expiry boolean not null default false,
  is_system    boolean not null default false,
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now()
);

insert into public.document_categories (key, name, sensitivity, requires_expiry, is_system) values
  ('national_id',            'National ID',                'confidential', false, true),
  ('passport',               'Passport',                   'confidential', true,  true),
  ('cv',                     'Curriculum Vitae',           'standard',     false, true),
  ('employment_contract',    'Employment contract',        'confidential', false, true),
  ('offer_letter',           'Offer letter',               'confidential', false, true),
  ('qualification',          'Qualification',              'standard',     false, true),
  ('certificate',            'Certificate',                'standard',     true,  true),
  ('professional_licence',   'Professional licence',       'standard',     true,  true),
  ('confirmation_letter',    'Confirmation letter',        'standard',     false, true),
  ('promotion_letter',       'Promotion letter',           'standard',     false, true),
  ('transfer_letter',        'Transfer letter',            'standard',     false, true),
  ('salary_adjustment',      'Salary adjustment letter',   'confidential', false, true),
  ('leave_document',         'Leave supporting document',  'standard',     false, true),
  ('performance_document',   'Performance document',       'confidential', false, true),
  ('disciplinary_document',  'Disciplinary document',      'confidential', false, true),
  ('training_certificate',   'Training certificate',       'standard',     true,  true),
  ('medical_certificate',    'Medical certificate',        'medical',      false, true),
  ('policy_acknowledgement', 'Policy acknowledgement',     'standard',     false, true),
  ('asset_handover',         'Asset handover form',        'standard',     false, true),
  ('exit_document',          'Exit documentation',         'confidential', false, true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Documents and versions
-- ---------------------------------------------------------------------------
create table public.documents (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  employee_id     uuid not null references public.employees (id) on delete cascade,
  category_id     uuid not null references public.document_categories (id),
  title           text not null,
  status          text not null default 'active'
                  check (status in ('active','archived')),
  current_version integer not null default 0,
  expiry_date     date,
  archived_at     timestamptz,
  archived_by     uuid references auth.users (id),
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index idx_documents_employee on public.documents (employee_id, status);
create index idx_documents_company on public.documents (company_id, status);
create index idx_documents_expiry on public.documents (expiry_date) where expiry_date is not null;

create trigger trg_documents_updated
  before update on public.documents
  for each row execute function app.set_updated_at();

create table public.document_versions (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null references public.documents (id) on delete cascade,
  version_no   integer not null,
  storage_path text not null,
  file_name    text not null,
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0),
  note         text,
  uploaded_by  uuid references auth.users (id),
  uploaded_at  timestamptz not null default now(),
  unique (document_id, version_no),
  unique (storage_path)
);

create trigger trg_document_versions_append_only
  before update or delete on public.document_versions
  for each row execute function app.forbid_change();

-- Every view/download/upload/archive is recorded (append-only).
create table public.document_access_logs (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  version_id  uuid references public.document_versions (id),
  user_id     uuid references auth.users (id),
  action      text not null check (action in ('view','download','upload','archive','restore')),
  ip_address  text,
  occurred_at timestamptz not null default now()
);

create index idx_doc_access_document on public.document_access_logs (document_id, occurred_at desc);

create trigger trg_document_access_logs_append_only
  before update or delete on public.document_access_logs
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Required-document rules (per company / employment type)
-- ---------------------------------------------------------------------------
create table public.required_document_rules (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid references public.companies (id),   -- null = group default
  category_id     uuid not null references public.document_categories (id),
  employment_type text check (employment_type in
                    ('permanent','fixed_term','contract','temporary','intern','consultant')),
  is_mandatory    boolean not null default true,
  grace_days      integer not null default 30,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now()
);

create unique index uq_required_document_rules
  on public.required_document_rules (
    coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid),
    category_id,
    coalesce(employment_type, '*')
  );

-- ---------------------------------------------------------------------------
-- Late FKs from migration 13/14 tables to documents
-- ---------------------------------------------------------------------------
alter table public.employee_contracts
  add constraint fk_contracts_document
  foreign key (document_id) references public.documents (id);

alter table public.employee_history
  add constraint fk_history_document
  foreign key (document_id) references public.documents (id);

alter table public.employee_qualifications
  add constraint fk_qualifications_document
  foreign key (document_id) references public.documents (id);

alter table public.professional_memberships
  add constraint fk_memberships_document
  foreign key (document_id) references public.documents (id);
