-- =============================================================================
-- Phase 7 / Migration 66: surveys, anonymous responses, suggestions,
-- recognition and awards (ENG-001)
-- =============================================================================
--
-- An anonymous survey has the same problem as anonymous whistleblowing, plus
-- one more.
--
-- The first: a response must carry no link to the respondent. It does not —
-- `survey_responses` has no employee column at all on an anonymous survey, and
-- a trigger refuses one.
--
-- The second is subtler and is where most "anonymous" surveys actually leak.
-- If results can be filtered by department, and a department has three people,
-- the filter identifies them. Worse, if two people answered and one is known,
-- the other is deduced. So results are suppressed below a configured minimum,
-- the demographic attributes captured on a response are limited to what the
-- survey declares it will report on, and the suppression is applied in the
-- database rather than left to whoever writes the report.

create table public.surveys (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  code          text not null,
  title         text not null,
  description   text,
  purpose       text,
  survey_type   text not null default 'engagement'
                check (survey_type in
                  ('engagement','pulse','onboarding','exit','training','custom')),
  is_anonymous  boolean not null default true,
  -- Results are hidden for any group smaller than this. Configuration,
  -- because the right threshold depends on the size of the organisation.
  minimum_responses_to_report integer not null default 5
                check (minimum_responses_to_report >= 3),
  -- Which attributes may be captured on a response and reported on. Anything
  -- not listed is never stored, so it cannot be used to narrow a group.
  report_by_department boolean not null default false,
  report_by_grade      boolean not null default false,
  report_by_branch     boolean not null default false,
  report_by_tenure     boolean not null default false,
  opens_on      date,
  closes_on     date,
  status        text not null default 'draft'
                check (status in ('draft','open','closed','archived','cancelled')),
  published_at  timestamptz,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, code),
  check (closes_on is null or opens_on is null or closes_on >= opens_on)
);

create index idx_surveys_company on public.surveys (company_id, status);

create trigger trg_surveys_updated
  before update on public.surveys
  for each row execute function app.set_updated_at();

create table public.survey_questions (
  id            uuid primary key default gen_random_uuid(),
  survey_id     uuid not null references public.surveys (id) on delete cascade,
  question_order integer not null,
  question      text not null,
  question_type text not null default 'scale'
                check (question_type in
                  ('scale','single_choice','multiple_choice','yes_no','free_text')),
  -- Scales are configuration, like every other scale in this system.
  scale_min     integer,
  scale_max     integer,
  scale_min_label text,
  scale_max_label text,
  choices       jsonb,
  is_required   boolean not null default true,
  -- Free text is where anonymity most often breaks: people describe their own
  -- situation. The flag warns reporters to handle it accordingly.
  may_identify_respondent boolean not null default false,
  created_at    timestamptz not null default now(),
  unique (survey_id, question_order)
);

create index idx_survey_questions_survey
  on public.survey_questions (survey_id, question_order);

-- ---------------------------------------------------------------------------
-- Responses
-- ---------------------------------------------------------------------------
create table public.survey_responses (
  id            uuid primary key default gen_random_uuid(),
  survey_id     uuid not null references public.surveys (id) on delete cascade,
  -- Populated ONLY when the survey is not anonymous.
  employee_id   uuid references public.employees (id) on delete cascade,
  -- Demographics copied at response time, and only those the survey declared.
  department_id uuid references public.departments (id),
  grade_id      uuid references public.job_grades (id),
  branch_id     uuid references public.branches (id),
  tenure_band   text,
  submitted_at  timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

create index idx_survey_responses_survey on public.survey_responses (survey_id);

-- An anonymous survey stores nothing that identifies a respondent, and only
-- the demographics it declared it would report on.
create or replace function app.guard_survey_anonymity()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  s public.surveys;
begin
  select * into s from public.surveys where id = new.survey_id;

  if s.is_anonymous and new.employee_id is not null then
    raise exception 'An anonymous survey cannot record who responded.'
      using errcode = '22000';
  end if;

  -- Strip any attribute the survey did not declare. Storing an extra one is
  -- how a group of five becomes a group of one.
  if not s.report_by_department then new.department_id := null; end if;
  if not s.report_by_grade      then new.grade_id := null; end if;
  if not s.report_by_branch     then new.branch_id := null; end if;
  if not s.report_by_tenure     then new.tenure_band := null; end if;

  return new;
end;
$$;

create trigger trg_survey_responses_anonymity
  before insert or update on public.survey_responses
  for each row execute function app.guard_survey_anonymity();

create table public.survey_answers (
  id            uuid primary key default gen_random_uuid(),
  response_id   uuid not null references public.survey_responses (id) on delete cascade,
  question_id   uuid not null references public.survey_questions (id) on delete cascade,
  numeric_answer numeric(10,2),
  text_answer   text,
  choice_answer jsonb,
  created_at    timestamptz not null default now(),
  unique (response_id, question_id)
);

create index idx_survey_answers_question on public.survey_answers (question_id);

-- Responses and answers are a record of what someone said; they are not edited.
create trigger trg_survey_answers_immutable
  before update or delete on public.survey_answers
  for each row execute function app.forbid_change();

-- Who has responded, for a named survey, without revealing what they said.
create table public.survey_participation (
  id           uuid primary key default gen_random_uuid(),
  survey_id    uuid not null references public.surveys (id) on delete cascade,
  employee_id  uuid not null references public.employees (id) on delete cascade,
  invited_at   timestamptz not null default now(),
  responded_at timestamptz,
  unique (survey_id, employee_id)
);

create index idx_survey_participation_employee
  on public.survey_participation (employee_id);

comment on table public.survey_participation is
  'Tracks who was invited and whether they responded — never what they said. On an anonymous survey this is the only employee link, and it is deliberately separate from the response.';

-- ---------------------------------------------------------------------------
-- Results, with suppression applied in the database
-- ---------------------------------------------------------------------------
create or replace function public.survey_results(
  p_survey uuid,
  p_group_by text default 'none'   -- none | department | grade | branch | tenure
)
returns table (
  group_label   text,
  question      text,
  question_type text,
  response_count integer,
  average_score numeric,
  is_suppressed boolean,
  note          text
)
language plpgsql
stable
security invoker
as $$
declare
  s public.surveys;
begin
  select * into s from public.surveys where id = p_survey;
  if not found then
    return;   -- RLS may legitimately hide it; say nothing rather than leak
  end if;

  -- Refuse to group by an attribute the survey did not declare: it was never
  -- captured, and pretending otherwise would produce a misleading empty split.
  if (p_group_by = 'department' and not s.report_by_department)
     or (p_group_by = 'grade'   and not s.report_by_grade)
     or (p_group_by = 'branch'  and not s.report_by_branch)
     or (p_group_by = 'tenure'  and not s.report_by_tenure) then
    raise exception 'This survey did not collect % information, so results cannot be split by it.',
      p_group_by using errcode = '22000';
  end if;

  return query
  with grouped as (
    select
      case p_group_by
        when 'department' then coalesce(d.name, 'Not stated')
        when 'grade'      then coalesce(g.name, 'Not stated')
        when 'branch'     then coalesce(b.name, 'Not stated')
        when 'tenure'     then coalesce(r.tenure_band, 'Not stated')
        else 'All respondents'
      end as grp,
      q.question as qtext,
      q.question_type as qtype,
      a.numeric_answer
    from public.survey_responses r
    join public.survey_answers a on a.response_id = r.id
    join public.survey_questions q on q.id = a.question_id
    left join public.departments d on d.id = r.department_id
    left join public.job_grades g on g.id = r.grade_id
    left join public.branches b on b.id = r.branch_id
    where r.survey_id = p_survey
  ),
  counts as (
    select grp, qtext, qtype,
           count(*)::int as n,
           round(avg(numeric_answer), 2) as avg_score
    from grouped
    group by grp, qtext, qtype
  )
  select
    c.grp,
    c.qtext,
    c.qtype,
    case when c.n >= s.minimum_responses_to_report then c.n else 0 end,
    case when c.n >= s.minimum_responses_to_report then c.avg_score else null end,
    c.n < s.minimum_responses_to_report,
    case when c.n < s.minimum_responses_to_report
         then 'Fewer than ' || s.minimum_responses_to_report
              || ' responses — withheld so individuals cannot be identified'
         else null end
  from counts c
  order by c.grp, c.qtext;
end;
$$;

comment on function public.survey_results(uuid, text) is
  'ENG-001: survey results with small-group suppression applied here rather than left to the caller. A group below the survey''s configured minimum returns no figures at all.';

-- ---------------------------------------------------------------------------
-- Suggestions
-- ---------------------------------------------------------------------------
create table public.suggestions (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  reference     text,
  is_anonymous  boolean not null default false,
  submitted_by_employee_id uuid references public.employees (id),
  title         text not null,
  detail        text not null,
  category      text,
  submitted_on  date not null default current_date,
  status        text not null default 'received'
                check (status in
                  ('received','under_review','accepted','implemented',
                   'declined','duplicate')),
  reviewer_employee_id uuid references public.employees (id),
  response      text,
  decided_at    timestamptz,
  implemented_on date,
  estimated_benefit text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_suggestions_company on public.suggestions (company_id, status);

create trigger trg_suggestions_updated
  before update on public.suggestions
  for each row execute function app.set_updated_at();

create or replace function app.guard_suggestion_anonymity()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.is_anonymous and new.submitted_by_employee_id is not null then
    raise exception 'An anonymous suggestion cannot record who made it.'
      using errcode = '22000';
  end if;
  return new;
end;
$$;

create trigger trg_suggestions_anonymity
  before insert or update on public.suggestions
  for each row execute function app.guard_suggestion_anonymity();

-- ---------------------------------------------------------------------------
-- Recognition and awards
-- ---------------------------------------------------------------------------
create table public.recognition_types (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  code          text not null,
  name          text not null,
  description   text,
  -- Some recognition carries a payment; that makes it payroll's business.
  has_monetary_value boolean not null default false,
  default_amount numeric(16,2),
  currency_code text,
  requires_approval boolean not null default false,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index uq_recognition_types_scope_code
  on public.recognition_types
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_recognition_types_updated
  before update on public.recognition_types
  for each row execute function app.set_updated_at();

create table public.recognitions (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  recognition_type_id uuid not null references public.recognition_types (id),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  nominated_by_employee_id uuid references public.employees (id),
  reason        text not null,
  awarded_on    date not null default current_date,
  is_public     boolean not null default true,
  monetary_amount numeric(16,2),
  currency_code text,
  status        text not null default 'awarded'
                check (status in ('nominated','approved','awarded','declined','withdrawn')),
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  payroll_run_id uuid references public.payroll_runs (id),
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_recognitions_employee
  on public.recognitions (employee_id, awarded_on desc);

create trigger trg_recognitions_updated
  before update on public.recognitions
  for each row execute function app.set_updated_at();

-- Nobody nominates themselves, and recognition carrying money is approved.
create or replace function app.guard_recognition()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_type public.recognition_types;
begin
  if new.nominated_by_employee_id is not null
     and new.nominated_by_employee_id = new.employee_id then
    raise exception 'An employee cannot nominate themselves'
      using errcode = '22000';
  end if;

  select * into v_type from public.recognition_types
   where id = new.recognition_type_id;

  if coalesce(new.monetary_amount, 0) > 0 and new.status = 'awarded'
     and v_type.requires_approval and new.approved_by is null then
    raise exception 'Recognition carrying a payment must be approved before it is awarded'
      using errcode = '22000';
  end if;

  return new;
end;
$$;

create trigger trg_recognitions_guard
  before insert or update on public.recognitions
  for each row execute function app.guard_recognition();
