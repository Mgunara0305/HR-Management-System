-- =============================================================================
-- Phase 9 / Migration 93: statutory instruments are compliance documents, not
-- employee documents
-- =============================================================================
--
-- Migration 92 bound `source_document_id` to `public.documents`, which was
-- wrong on two counts, both surfaced by the payroll lifecycle test rather than
-- by reading the schema.
--
-- `public.documents` is the employee document register: `employee_id` is NOT
-- NULL, so a statutory instrument cannot be stored there at all. And its row
-- level security is employee-scoped, so even if it could be, the payroll
-- manager commissioning a tax table would not be able to see the instrument
-- they had just attached — the test failed with the payroll manager seeing
-- zero documents while the owner saw two.
--
-- A Finance Act schedule is not somebody's employment record. It belongs to the
-- group, it is read by whoever administers payroll, and it is kept because a
-- reviewer must be able to go back to it years later.

create table public.commissioning_documents (
  id            uuid primary key default gen_random_uuid(),
  -- Null for a group-wide instrument. A national tax table belongs to nobody
  -- in particular; a company travel policy belongs to one company.
  company_id    uuid references public.companies (id),
  kind          text not null
                check (kind in ('statutory_instrument','company_policy',
                                'board_minute','council_agreement','other')),
  title         text not null,
  reference     text not null,
  issuing_body  text,
  published_on  date,
  -- Where the copy is held. A path into private storage, or — where the
  -- original is a paper document — where to find it.
  storage_path  text,
  external_url  text,
  physical_location text,
  notes         text,
  uploaded_by   uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint commissioning_documents_locatable
    check (storage_path is not null
           or external_url is not null
           or physical_location is not null)
);

comment on table public.commissioning_documents is
  'The instruments and policies that authorise commissioned figures. Separate from the employee document register because a tax table is not an employment record: it belongs to the group rather than a person, and it is read by whoever administers payroll.';

comment on constraint commissioning_documents_locatable on public.commissioning_documents is
  'A document record that does not say where the document is holds no evidence. Physical location is accepted because some instruments only exist on paper.';

create index idx_commissioning_documents_company
  on public.commissioning_documents (company_id);
create index idx_commissioning_documents_kind
  on public.commissioning_documents (kind);

create trigger trg_commissioning_documents_updated
  before update on public.commissioning_documents
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Repoint the commissioning bindings
-- ---------------------------------------------------------------------------
alter table public.statutory_rule_sets
  drop constraint if exists statutory_rule_sets_source_document_id_fkey;
alter table public.statutory_rule_sets
  add constraint statutory_rule_sets_source_document_id_fkey
  foreign key (source_document_id)
  references public.commissioning_documents (id);

alter table public.per_diem_rates
  drop constraint if exists per_diem_rates_policy_document_id_fkey;
alter table public.per_diem_rates
  add constraint per_diem_rates_policy_document_id_fkey
  foreign key (policy_document_id)
  references public.commissioning_documents (id);

alter table public.mileage_rates
  drop constraint if exists mileage_rates_policy_document_id_fkey;
alter table public.mileage_rates
  add constraint mileage_rates_policy_document_id_fkey
  foreign key (policy_document_id)
  references public.commissioning_documents (id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.commissioning_documents enable row level security;
alter table public.commissioning_documents force row level security;
revoke all on public.commissioning_documents from anon, authenticated;
grant select, insert, update, delete on public.commissioning_documents to authenticated;

-- Readable by anyone who can read payroll or audit: the point of keeping the
-- instrument is that a figure can be checked against it, and a document only
-- its uploader can see does not serve that.
create policy commissioning_documents_select on public.commissioning_documents
  for select to authenticated
  using ((select app.has_permission('payroll.read'))
         or (select app.has_permission('payroll.configure'))
         or (select app.has_permission('audit.read'))
         or (company_id is not null
             and (select app.has_permission_in_company('expenses.manage', company_id))));

create policy commissioning_documents_write on public.commissioning_documents
  for all to authenticated
  using ((select app.has_permission('payroll.configure')))
  with check ((select app.has_permission('payroll.configure')));
