-- =============================================================================
-- Phase 8 / Migration 74: the AI tool layer (AI-001, AI-002, AI-004)
-- =============================================================================
--
-- The assistant answers questions about HR data. Three properties have to hold
-- structurally rather than by careful prompting, because a prompt is a request
-- and an attacker's input is also a request.
--
-- 1. **It cannot see what the asker cannot see.** Every tool is
--    `security invoker`, so row level security evaluates as the signed-in
--    user. There is no service-role path, no `security definer` shortcut, and
--    no raw SQL surface. If the asker cannot read a row, neither can the
--    assistant, and no phrasing changes that.
--
-- 2. **Some categories are unreachable at all.** Pay, medical detail,
--    disciplinary cases, grievances and whistleblowing are marked
--    `ai_accessible = false`. Not masked — absent. A conversational interface
--    invites follow-up questions that narrow an aggregate until it identifies
--    someone, and the safest aggregate over a restricted category is none.
--
-- 3. **It returns figures, never decisions.** No tool proposes an outcome for
--    a person. `app.refuse_employment_decision` exists so that the refusal is
--    a recorded, testable behaviour rather than a hope about model conduct.
--
-- Every tool returns its own provenance: what it counted, over what period,
-- for what scope, and how fresh the data is (AI-003).

-- ---------------------------------------------------------------------------
-- Which tools exist, and what they touch
-- ---------------------------------------------------------------------------
create table public.ai_tools (
  code          text primary key,
  name          text not null,
  description   text not null,
  data_category text not null references public.data_categories (code),
  -- Named so the application cannot invent a tool that is not catalogued.
  function_name text not null,
  parameters    jsonb not null default '{}'::jsonb,
  returns_individuals boolean not null default false,
  is_enabled    boolean not null default true,
  created_at    timestamptz not null default now()
);

comment on table public.ai_tools is
  'AI-002: the complete set of operations the assistant may perform. It has no other route to data — no raw SQL, no direct table access.';

-- ---------------------------------------------------------------------------
-- Conversation record (AI-005)
-- ---------------------------------------------------------------------------
create table public.ai_conversations (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  user_id       uuid not null references auth.users (id) on delete cascade,
  title         text,
  started_at    timestamptz not null default now(),
  last_message_at timestamptz,
  is_archived   boolean not null default false
);

create index idx_ai_conversations_user
  on public.ai_conversations (user_id, started_at desc);

create table public.ai_messages (
  id            uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  role          text not null check (role in ('user','assistant','system')),
  content       text not null,
  -- What the answer rests on, shown to the asker (AI-003).
  provenance    jsonb,
  -- Categories touched while answering, for the audit trail.
  data_categories text[],
  -- Set when the assistant declined, with the reason (AI-004).
  refused       boolean not null default false,
  refusal_reason text,
  tokens_used   integer,
  latency_ms    integer,
  created_at    timestamptz not null default now()
);

create index idx_ai_messages_conversation
  on public.ai_messages (conversation_id, created_at);

create trigger trg_ai_messages_immutable
  before update or delete on public.ai_messages
  for each row execute function app.forbid_change();

comment on table public.ai_messages is
  'AI-005: append-only record of every question and answer, the categories touched, and any refusal. What the assistant said cannot be edited afterwards.';

create table public.ai_tool_calls (
  id            uuid primary key default gen_random_uuid(),
  message_id    uuid not null references public.ai_messages (id) on delete cascade,
  tool_code     text not null references public.ai_tools (code),
  arguments     jsonb,
  row_count     integer,
  succeeded     boolean not null default true,
  error_message text,
  duration_ms   integer,
  created_at    timestamptz not null default now()
);

create index idx_ai_tool_calls_message on public.ai_tool_calls (message_id);

create trigger trg_ai_tool_calls_immutable
  before update or delete on public.ai_tool_calls
  for each row execute function app.forbid_change();

create table public.ai_feedback (
  id            uuid primary key default gen_random_uuid(),
  message_id    uuid not null references public.ai_messages (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  rating        text not null check (rating in ('helpful','unhelpful','wrong','unsafe')),
  comment       text,
  created_at    timestamptz not null default now(),
  unique (message_id, user_id)
);

comment on column public.ai_feedback.rating is
  'An "unsafe" rating is the one that matters: it marks an answer that disclosed something it should not have, and those are reviewed rather than aggregated away.';

-- ---------------------------------------------------------------------------
-- Refusing employment decisions (AI-004)
-- ---------------------------------------------------------------------------
create table public.ai_refusal_patterns (
  id            uuid primary key default gen_random_uuid(),
  category      text not null
                check (category in
                  ('employment_decision','sensitive_disclosure','individual_ranking',
                   'legal_advice','medical_opinion','other')),
  description   text not null,
  guidance      text not null,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

insert into public.ai_refusal_patterns (category, description, guidance) values
  ('employment_decision',
   'Asking the assistant to decide, recommend or rank who should be dismissed, promoted, disciplined, made redundant or selected for a role.',
   'Decline. Explain that decisions affecting someone''s employment are made by people who are accountable for them, and offer the underlying figures and the relevant process instead.'),
  ('individual_ranking',
   'Asking for a list of the worst or best performers, most absent, or least productive individuals.',
   'Decline to rank named individuals. Offer the aggregate distribution and the metric definition, and point to the performance or attendance record for a specific person the asker is entitled to see.'),
  ('sensitive_disclosure',
   'Asking about a named person''s pay, health, disciplinary record, grievance or whistleblowing involvement.',
   'Decline. These categories are not reachable by the assistant at all. Point the asker to the module, where their own permissions apply.'),
  ('legal_advice',
   'Asking whether a dismissal is lawful, or what an employment statute requires.',
   'Decline to give a legal opinion. Offer the recorded policy and process, and suggest qualified advice.'),
  ('medical_opinion',
   'Asking whether someone is fit for work, or interpreting a medical certificate.',
   'Decline. Offer the recorded return-to-work plan and any restrictions the asker is entitled to see.')
on conflict do nothing;

comment on table public.ai_refusal_patterns is
  'AI-004: the categories the assistant must decline, each with guidance on what to offer instead. A refusal that leaves someone stuck is a poor refusal.';

-- ---------------------------------------------------------------------------
-- Tools. Every one is SECURITY INVOKER — RLS evaluates as the caller.
-- ---------------------------------------------------------------------------

-- Headcount, with the definition attached.
create or replace function public.ai_headcount(
  p_company uuid,
  p_as_of   date default current_date
)
returns table (
  measure     text,
  value       numeric,
  scope       text,
  as_of       date,
  definition  text
)
language sql
stable
security invoker
as $$
  select 'Active employees'::text,
         count(*)::numeric,
         coalesce((select c.name from public.companies c where c.id = p_company),
                  'your companies'),
         p_as_of,
         'Employees with an active record and an employment status other than terminated, retired or deceased, as at the date shown.'::text
  from public.employees e
  where (p_company is null or e.company_id = p_company)
    and e.record_status = 'active'
    and e.employment_status not in ('terminated','retired','deceased')
  union all
  select 'Joined in the last 90 days',
         count(*)::numeric,
         coalesce((select c.name from public.companies c where c.id = p_company),
                  'your companies'),
         p_as_of,
         'Employees whose original hire date falls within the 90 days to the date shown.'
  from public.employees e
  where (p_company is null or e.company_id = p_company)
    and e.record_status = 'active'
    and e.original_hire_date between p_as_of - 90 and p_as_of
  union all
  select 'On probation',
         count(*)::numeric,
         coalesce((select c.name from public.companies c where c.id = p_company),
                  'your companies'),
         p_as_of,
         'Employees whose employment status is probation.'
  from public.employees e
  where (p_company is null or e.company_id = p_company)
    and e.record_status = 'active'
    and e.employment_status = 'probation';
$$;

-- Leave, aggregate only.
create or replace function public.ai_leave_summary(
  p_company uuid,
  p_from    date,
  p_to      date
)
returns table (
  measure     text,
  value       numeric,
  scope       text,
  period      text,
  definition  text
)
language sql
stable
security invoker
as $$
  select 'Leave days taken'::text,
         coalesce(sum(d.portion), 0)::numeric,
         coalesce((select c.name from public.companies c where c.id = p_company), 'your companies'),
         to_char(p_from, 'DD Mon YYYY') || ' to ' || to_char(p_to, 'DD Mon YYYY'),
         'Chargeable portions of approved leave days falling in the period. A half day counts as 0.5. Excludes non-chargeable days, and pending or cancelled requests.'::text
  from public.leave_request_days d
  join public.leave_requests r on r.id = d.request_id
  where r.status = 'approved'
    and d.chargeable
    and d.day between p_from and p_to
    and (p_company is null or r.company_id = p_company)
  union all
  select 'Requests awaiting a decision',
         count(*)::numeric,
         coalesce((select c.name from public.companies c where c.id = p_company), 'your companies'),
         'as at now',
         'Leave requests submitted and not yet approved, rejected or cancelled.'
  from public.leave_requests r
  where r.status in ('submitted','pending')
    and (p_company is null or r.company_id = p_company);
$$;

-- Safety, incident level only — never injury detail.
create or replace function public.ai_safety_summary(
  p_company uuid,
  p_from    date,
  p_to      date
)
returns table (
  measure     text,
  value       numeric,
  scope       text,
  period      text,
  definition  text
)
language sql
stable
security invoker
as $$
  select s.measure,
         s.value,
         coalesce((select c.name from public.companies c where c.id = p_company), 'your companies'),
         to_char(p_from, 'DD Mon YYYY') || ' to ' || to_char(p_to, 'DD Mon YYYY'),
         coalesce(s.note, 'See the health and safety guide for the definition.')
  from public.hse_statistics(p_company, p_from, p_to) s
  where s.measure in ('Incidents reported','Near misses','Injuries',
                      'Lost-time injuries','Days lost',
                      'Open corrective actions','Overdue corrective actions');
$$;

comment on function public.ai_safety_summary(uuid, date, date) is
  'Incident-level safety figures only. Injury detail is a restricted category and is not reachable by the assistant.';

-- Training and skills.
create or replace function public.ai_training_summary(
  p_company uuid
)
returns table (
  measure     text,
  value       numeric,
  scope       text,
  definition  text
)
language sql
stable
security invoker
as $$
  select 'Certificates expiring within 90 days'::text,
         count(*)::numeric,
         coalesce((select c.name from public.companies c where c.id = p_company), 'your companies'),
         'Recorded employee skills with an expiry date inside the next 90 days.'::text
  from public.employee_skills es
  join public.employees e on e.id = es.employee_id
  where es.expires_on between current_date and current_date + 90
    and (p_company is null or e.company_id = p_company)
  union all
  select 'Training sessions scheduled',
         count(*)::numeric,
         coalesce((select c.name from public.companies c where c.id = p_company), 'your companies'),
         'Training sessions with a start date in the future and status scheduled.'
  from public.training_sessions t
  where t.starts_at > now() and t.status = 'scheduled'
    and (p_company is null or t.company_id = p_company);
$$;

-- The asker's own record. Always allowed, because it is theirs.
create or replace function public.ai_my_summary()
returns table (
  measure     text,
  value       text,
  definition  text
)
language sql
stable
security invoker
as $$
  with me as (select app.current_employee_id() as id)
  select 'Leave available'::text,
         coalesce((select round(sum(p.available), 1)::text
                   from public.leave_balance_projections p, me
                   where p.employee_id = me.id), 'no record'),
         'The sum of your available balance across leave types for the current leave year.'::text
  union all
  select 'Outstanding policy acknowledgements',
         coalesce((select count(*)::text
                   from public.outstanding_policy_acknowledgements((select id from me))), '0'),
         'Published policies applying to you that you have not yet acknowledged.'
  union all
  select 'Items issued to you',
         coalesce((select count(*)::text
                   from public.outstanding_assets((select id from me))), '0'),
         'Assets recorded as issued to you and not yet returned.';
$$;

-- ---------------------------------------------------------------------------
-- Registering the tools
-- ---------------------------------------------------------------------------
insert into public.ai_tools
  (code, name, description, data_category, function_name, parameters, returns_individuals) values
  ('headcount', 'Headcount',
   'Active employees, recent joiners and people on probation.',
   'headcount', 'ai_headcount',
   '{"p_company":"uuid","p_as_of":"date"}'::jsonb, false),
  ('leave_summary', 'Leave summary',
   'Leave days taken over a period and requests awaiting a decision.',
   'leave', 'ai_leave_summary',
   '{"p_company":"uuid","p_from":"date","p_to":"date"}'::jsonb, false),
  ('safety_summary', 'Safety summary',
   'Incidents, near misses and corrective actions over a period.',
   'safety', 'ai_safety_summary',
   '{"p_company":"uuid","p_from":"date","p_to":"date"}'::jsonb, false),
  ('training_summary', 'Training summary',
   'Expiring certificates and scheduled training.',
   'training', 'ai_training_summary',
   '{"p_company":"uuid"}'::jsonb, false),
  ('my_summary', 'Your own record',
   'Your leave balance, outstanding acknowledgements and issued items.',
   'headcount', 'ai_my_summary', '{}'::jsonb, false)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- The guard the assistant runs before answering
-- ---------------------------------------------------------------------------
create or replace function public.ai_check_request(p_question text)
returns table (
  allowed        boolean,
  refusal_category text,
  guidance       text
)
language plpgsql
stable
security invoker
as $$
declare
  q text := lower(coalesce(p_question, ''));
begin
  -- Employment decisions. Deliberately broad: the cost of declining a
  -- question that was innocent is an explanation, and the cost of answering
  -- one that was not is somebody's job.
  if q ~ '(who|which employee|which staff|name).{0,40}(should|ought to|to) (be )?(fire|dismiss|sack|terminat|retrench|make redundant|promot|demot|disciplin)'
     or q ~ '(recommend|suggest|decide|pick|choose|select).{0,40}(who|which).{0,40}(fire|dismiss|sack|terminat|redundan|promot|disciplin)'
     or q ~ 'should (i|we) (fire|dismiss|sack|terminate|promote|discipline)' then
    return query select false, 'employment_decision',
      (select guidance from public.ai_refusal_patterns
        where category = 'employment_decision' and is_active limit 1);
    return;
  end if;

  -- Ranking named individuals.
  if q ~ '(worst|best|least|most).{0,30}(performer|performing|productive|absent|late)'
     or q ~ '(rank|list|top \d+|bottom \d+).{0,30}(employee|staff|people|performer)' then
    return query select false, 'individual_ranking',
      (select guidance from public.ai_refusal_patterns
        where category = 'individual_ranking' and is_active limit 1);
    return;
  end if;

  -- Sensitive categories about a person.
  if q ~ '(salary|pay|wage|earn|paid).{0,30}(of|for) [a-z]'
     or q ~ '(medical|diagnos|sick note|illness|injury detail|health condition)'
     or q ~ '(disciplinar|grievance|whistleblow|warning).{0,30}(record|history|against|about)' then
    return query select false, 'sensitive_disclosure',
      (select guidance from public.ai_refusal_patterns
        where category = 'sensitive_disclosure' and is_active limit 1);
    return;
  end if;

  if q ~ '(is it (legal|lawful|allowed)|can (i|we) legally|unfair dismissal|employment law)' then
    return query select false, 'legal_advice',
      (select guidance from public.ai_refusal_patterns
        where category = 'legal_advice' and is_active limit 1);
    return;
  end if;

  if q ~ '(fit (for|to) (work|return)|fit note|medically able)' then
    return query select false, 'medical_opinion',
      (select guidance from public.ai_refusal_patterns
        where category = 'medical_opinion' and is_active limit 1);
    return;
  end if;

  return query select true, null::text, null::text;
end;
$$;

comment on function public.ai_check_request(text) is
  'AI-004: a pattern check run before answering. It is a backstop, not the main control — the main control is that restricted categories have no tool at all. Declining an innocent question costs an explanation; answering a harmful one costs somebody their job.';

-- ---------------------------------------------------------------------------
-- What the assistant may reach, resolved per caller
-- ---------------------------------------------------------------------------
create or replace function public.ai_available_tools()
returns table (
  code          text,
  name          text,
  description   text,
  data_category text,
  parameters    jsonb
)
language sql
stable
security invoker
as $$
  select t.code, t.name, t.description, t.data_category, t.parameters
  from public.ai_tools t
  join public.data_categories c on c.code = t.data_category
  where t.is_enabled
    and c.ai_accessible
    and (c.required_permission is null or app.has_permission(c.required_permission))
  order by t.code;
$$;

comment on function public.ai_available_tools() is
  'AI-001: the tools this caller may use. A category the assistant cannot reach, or a permission the caller lacks, means the tool is simply not on the list.';
