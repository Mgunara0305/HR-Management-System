-- =============================================================================
-- Phase 7 / Migration 65: HR helpdesk — tickets, SLAs, messages, escalation,
-- resolution and satisfaction (HLP-001)
-- =============================================================================
--
-- Service levels are configuration, not code: an organisation decides what
-- "urgent" means to it, and that decision changes. Due times are computed from
-- the configured target so a ticket cannot claim to be within SLA against a
-- target nobody agreed to.
--
-- A helpdesk ticket often carries something personal — a pay query, a
-- complaint about a manager, a question about sick leave. It is visible to the
-- person who raised it and the people handling it, and not to their manager.

create table public.helpdesk_categories (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  code          text not null,
  name          text not null,
  description   text,
  -- Target response and resolution, in working hours, per priority.
  default_priority text not null default 'normal'
                check (default_priority in ('low','normal','high','urgent')),
  is_confidential boolean not null default false,
  assigned_team text,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index uq_helpdesk_categories_scope_code
  on public.helpdesk_categories
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_helpdesk_categories_updated
  before update on public.helpdesk_categories
  for each row execute function app.set_updated_at();

create table public.helpdesk_sla_targets (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  category_id   uuid references public.helpdesk_categories (id),
  priority      text not null check (priority in ('low','normal','high','urgent')),
  respond_within_hours numeric(8,2) not null check (respond_within_hours > 0),
  resolve_within_hours numeric(8,2) not null check (resolve_within_hours > 0),
  effective_from date not null default current_date,
  effective_to  date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index uq_helpdesk_sla_scope
  on public.helpdesk_sla_targets (
    company_id,
    coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid),
    priority, effective_from);

create trigger trg_helpdesk_sla_targets_updated
  before update on public.helpdesk_sla_targets
  for each row execute function app.set_updated_at();

create table public.helpdesk_tickets (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  reference     text,
  category_id   uuid references public.helpdesk_categories (id),
  raised_by_employee_id uuid not null references public.employees (id) on delete cascade,
  -- HR may raise a ticket on someone's behalf, e.g. from a phone call.
  raised_on_behalf boolean not null default false,
  subject       text not null,
  detail        text not null,
  priority      text not null default 'normal'
                check (priority in ('low','normal','high','urgent')),
  is_confidential boolean not null default false,
  assigned_to_employee_id uuid references public.employees (id),
  status        text not null default 'open'
                check (status in
                  ('open','acknowledged','in_progress','waiting_on_employee',
                   'resolved','closed','cancelled')),
  opened_at     timestamptz not null default now(),
  first_response_at timestamptz,
  resolved_at   timestamptz,
  closed_at     timestamptz,
  -- Computed from the SLA in force when the ticket was opened, so a later
  -- change to the target cannot make a breached ticket look compliant.
  respond_due_at timestamptz,
  resolve_due_at timestamptz,
  sla_target_id uuid references public.helpdesk_sla_targets (id),
  escalated_at  timestamptz,
  escalated_to_employee_id uuid references public.employees (id),
  escalation_reason text,
  resolution    text,
  -- Satisfaction is the employee's own judgement of the answer.
  satisfaction_rating integer check (satisfaction_rating between 1 and 5),
  satisfaction_comment text,
  satisfaction_at timestamptz,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_helpdesk_tickets_raiser
  on public.helpdesk_tickets (raised_by_employee_id, status);
create index idx_helpdesk_tickets_assignee
  on public.helpdesk_tickets (assigned_to_employee_id, status);
create index idx_helpdesk_tickets_due
  on public.helpdesk_tickets (resolve_due_at)
  where status not in ('resolved','closed','cancelled');

create trigger trg_helpdesk_tickets_updated
  before update on public.helpdesk_tickets
  for each row execute function app.set_updated_at();

-- Stamp the SLA at the moment the ticket is opened.
create or replace function app.apply_helpdesk_sla()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_sla public.helpdesk_sla_targets;
begin
  select * into v_sla
  from public.helpdesk_sla_targets s
  where s.company_id = new.company_id
    and s.priority = new.priority
    and s.effective_from <= current_date
    and (s.effective_to is null or s.effective_to >= current_date)
    and (s.category_id is null or s.category_id = new.category_id)
  order by (s.category_id is not null) desc, s.effective_from desc
  limit 1;

  if v_sla.id is not null then
    new.sla_target_id  := v_sla.id;
    new.respond_due_at := new.opened_at
                          + (v_sla.respond_within_hours || ' hours')::interval;
    new.resolve_due_at := new.opened_at
                          + (v_sla.resolve_within_hours || ' hours')::interval;
  end if;

  return new;
end;
$$;

create trigger trg_helpdesk_tickets_sla
  before insert on public.helpdesk_tickets
  for each row execute function app.apply_helpdesk_sla();

-- Record the first response and the resolution as they happen.
create or replace function app.stamp_helpdesk_progress()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.status in ('resolved','closed') and old.status not in ('resolved','closed') then
    new.resolved_at := coalesce(new.resolved_at, now());
    if coalesce(length(trim(new.resolution)), 0) < 5 then
      raise exception 'Resolving a ticket requires a note saying what was done'
        using errcode = '22000';
    end if;
  end if;
  if new.status = 'closed' then
    new.closed_at := coalesce(new.closed_at, now());
  end if;
  return new;
end;
$$;

create trigger trg_helpdesk_tickets_progress
  before update on public.helpdesk_tickets
  for each row execute function app.stamp_helpdesk_progress();

create table public.helpdesk_messages (
  id            uuid primary key default gen_random_uuid(),
  ticket_id     uuid not null references public.helpdesk_tickets (id) on delete cascade,
  direction     text not null
                check (direction in ('from_employee','to_employee','internal')),
  body          text not null,
  author_user_id uuid references auth.users (id),
  document_id   uuid references public.documents (id),
  created_at    timestamptz not null default now()
);

create index idx_helpdesk_messages_ticket
  on public.helpdesk_messages (ticket_id, created_at);

create trigger trg_helpdesk_messages_immutable
  before update or delete on public.helpdesk_messages
  for each row execute function app.forbid_change();

-- The first reply to the employee is the first response, whenever it happens.
create or replace function app.stamp_first_response()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.direction = 'to_employee' then
    update public.helpdesk_tickets
       set first_response_at = coalesce(first_response_at, new.created_at),
           status = case when status = 'open' then 'acknowledged' else status end
     where id = new.ticket_id;
  end if;
  return new;
end;
$$;

create trigger trg_helpdesk_messages_first_response
  after insert on public.helpdesk_messages
  for each row execute function app.stamp_first_response();

-- ---------------------------------------------------------------------------
-- Satisfaction is recorded by the person who raised the ticket
-- ---------------------------------------------------------------------------
create or replace function public.rate_helpdesk_ticket(
  p_ticket  uuid,
  p_rating  integer,
  p_comment text default null
) returns integer
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_ticket public.helpdesk_tickets;
begin
  select * into v_ticket from public.helpdesk_tickets where id = p_ticket;
  if not found then
    raise exception 'Ticket not found' using errcode = '22000';
  end if;

  if not app.is_own_employee(v_ticket.raised_by_employee_id) then
    raise exception 'Only the person who raised a ticket can rate the answer'
      using errcode = '42501';
  end if;

  if v_ticket.status not in ('resolved','closed') then
    raise exception 'A ticket can be rated once it has been resolved'
      using errcode = '22000';
  end if;

  if p_rating < 1 or p_rating > 5 then
    raise exception 'A rating must be between 1 and 5' using errcode = '22000';
  end if;

  update public.helpdesk_tickets
     set satisfaction_rating = p_rating,
         satisfaction_comment = p_comment,
         satisfaction_at = now()
   where id = p_ticket;

  return p_rating;
end;
$$;

comment on function public.rate_helpdesk_ticket(uuid, integer, text) is
  'Records the raiser''s satisfaction with a resolved ticket. Only they can rate it.';

-- ---------------------------------------------------------------------------
-- SLA performance, computed against the target that applied at the time
-- ---------------------------------------------------------------------------
create or replace function public.helpdesk_sla_performance(
  p_company uuid,
  p_from    date,
  p_to      date
)
returns table (
  measure text,
  value   numeric,
  note    text
)
language sql
stable
security invoker
as $$
  with t as (
    select * from public.helpdesk_tickets
    where company_id = p_company
      and opened_at::date between p_from and p_to
  )
  select 'Tickets opened'::text, count(*)::numeric, null::text from t
  union all
  select 'Resolved', count(*)::numeric, null from t where resolved_at is not null
  union all
  select 'Responded within target',
         count(*)::numeric,
         'Measured against the target stamped when the ticket was opened'
    from t where first_response_at is not null and respond_due_at is not null
      and first_response_at <= respond_due_at
  union all
  select 'Response target missed', count(*)::numeric, null
    from t where respond_due_at is not null
      and coalesce(first_response_at, now()) > respond_due_at
  union all
  select 'Resolved within target', count(*)::numeric, null
    from t where resolved_at is not null and resolve_due_at is not null
      and resolved_at <= resolve_due_at
  union all
  select 'Still open past target', count(*)::numeric, null
    from t where resolved_at is null and resolve_due_at is not null
      and resolve_due_at < now()
  union all
  select 'Average satisfaction',
         round(avg(satisfaction_rating), 2),
         case when count(satisfaction_rating) < 5
              then 'Too few ratings to read anything into'
              else null end
    from t;
$$;

comment on function public.helpdesk_sla_performance(uuid, date, date) is
  'HLP-001: helpdesk performance against the SLA in force when each ticket was opened.';

-- ---------------------------------------------------------------------------
-- Escalate tickets past their target
-- ---------------------------------------------------------------------------
create or replace function public.run_helpdesk_escalation()
returns jsonb
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_escalated int := 0;
  r record;
begin
  for r in
    select t.id, t.reference, t.subject, t.company_id, t.resolve_due_at,
           e.profile_id
    from public.helpdesk_tickets t
    left join public.employees e on e.id = t.assigned_to_employee_id
    where t.status not in ('resolved','closed','cancelled')
      and t.resolve_due_at is not null
      and t.resolve_due_at < now()
      and t.escalated_at is null
  loop
    update public.helpdesk_tickets
       set escalated_at = now(),
           escalation_reason = 'Passed its resolution target'
     where id = r.id;

    if r.profile_id is not null then
      perform app.notify_user(
        r.profile_id, 'helpdesk.ticket.escalated',
        'Ticket past its target: ' || coalesce(r.reference, r.subject),
        'This ticket passed its resolution target on '
          || to_char(r.resolve_due_at, 'DD Mon YYYY HH24:MI') || '.',
        r.company_id, 'helpdesk_ticket', r.id, '/helpdesk', 'high',
        'helpdesk.escalated:' || r.id::text);
    end if;

    v_escalated := v_escalated + 1;
  end loop;

  return jsonb_build_object('escalated', v_escalated);
end;
$$;

comment on function public.run_helpdesk_escalation() is
  'Escalates tickets that have passed their resolution target and notifies whoever holds them.';

revoke all on function public.run_helpdesk_escalation() from public, anon, authenticated;
