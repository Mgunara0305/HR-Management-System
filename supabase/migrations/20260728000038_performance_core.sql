-- =============================================================================
-- Phase 5 / Migration 38: performance cycles, rating scales, competencies,
-- goals/KRAs/KPIs, evidence, reviews and explainable scoring (PRF-001, PRF-002)
-- =============================================================================
--
-- The governing constraint here is PRF-002: every score and every ranking must
-- be explainable. Nothing in this design produces a number that cannot be
-- decomposed into the weights, ratings and evidence that generated it, and the
-- decomposition is computed from the stored lines rather than remembered
-- separately — so it cannot drift from the figure it claims to explain.
--
-- Rating scales are data. There is no 1-to-5 anywhere in this schema.

-- ---------------------------------------------------------------------------
-- Rating scales
-- ---------------------------------------------------------------------------
create table public.rating_scales (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references public.companies (id),    -- null = group catalogue
  code        text not null,
  name        text not null,
  description text,
  is_archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index uq_rating_scales_scope_code
  on public.rating_scales
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_rating_scales_updated
  before update on public.rating_scales
  for each row execute function app.set_updated_at();

create table public.rating_scale_points (
  id          uuid primary key default gen_random_uuid(),
  scale_id    uuid not null references public.rating_scales (id) on delete cascade,
  value       numeric(6,2) not null,
  label       text not null,
  description text,
  -- What a rater must be able to show before choosing this point.
  evidence_expectation text,
  sort_order  integer not null default 100,
  unique (scale_id, value)
);

create index idx_rating_scale_points_scale on public.rating_scale_points (scale_id, sort_order);

-- ---------------------------------------------------------------------------
-- Competency frameworks
-- ---------------------------------------------------------------------------
create table public.competency_frameworks (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references public.companies (id),
  code        text not null,
  name        text not null,
  description text,
  is_archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index uq_competency_frameworks_scope_code
  on public.competency_frameworks
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_competency_frameworks_updated
  before update on public.competency_frameworks
  for each row execute function app.set_updated_at();

create table public.competencies (
  id           uuid primary key default gen_random_uuid(),
  framework_id uuid not null references public.competency_frameworks (id) on delete cascade,
  code         text not null,
  name         text not null,
  description  text,
  category     text,
  weight       numeric(6,2) not null default 1 check (weight >= 0),
  sort_order   integer not null default 100,
  is_archived  boolean not null default false,
  unique (framework_id, code)
);

create index idx_competencies_framework on public.competencies (framework_id, sort_order);

-- Which framework applies to whom, so people are compared on the same basis.
create table public.competency_assignments (
  id           uuid primary key default gen_random_uuid(),
  framework_id uuid not null references public.competency_frameworks (id) on delete cascade,
  company_id   uuid references public.companies (id),
  grade_id     uuid references public.job_grades (id),
  position_id  uuid references public.positions (id),
  department_id uuid references public.departments (id),
  priority     integer not null default 100,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Cycles
-- ---------------------------------------------------------------------------
create table public.performance_cycles (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id),
  code           text not null,
  name           text not null,
  cycle_type     text not null default 'annual'
                 check (cycle_type in ('annual','mid_year','quarterly','probation','project')),
  period_start   date not null,
  period_end     date not null,
  rating_scale_id uuid references public.rating_scales (id),
  -- How the final score is composed. Both are configuration, not code.
  goal_weight_percent       numeric(6,2) not null default 70
                            check (goal_weight_percent between 0 and 100),
  competency_weight_percent numeric(6,2) not null default 30
                            check (competency_weight_percent between 0 and 100),
  -- Fairness controls (R-011)
  require_evidence_for_top_ratings boolean not null default true,
  min_evidence_items      integer not null default 1,
  require_calibration     boolean not null default true,
  allow_self_assessment   boolean not null default true,
  self_assessment_due     date,
  manager_review_due      date,
  calibration_due         date,
  status         text not null default 'draft'
                 check (status in
                   ('draft','goal_setting','self_assessment','manager_review',
                    'calibration','finalised','closed','cancelled')),
  opened_at      timestamptz,
  finalised_at   timestamptz,
  finalised_by   uuid references auth.users (id),
  created_by     uuid references auth.users (id),
  updated_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (company_id, code),
  check (period_end >= period_start),
  check (goal_weight_percent + competency_weight_percent = 100)
);

create index idx_performance_cycles_company on public.performance_cycles (company_id, status);

create trigger trg_performance_cycles_updated
  before update on public.performance_cycles
  for each row execute function app.set_updated_at();

create table public.performance_cycle_participants (
  id          uuid primary key default gen_random_uuid(),
  cycle_id    uuid not null references public.performance_cycles (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  reviewer_employee_id uuid references public.employees (id),
  is_eligible boolean not null default true,
  exclusion_reason text,
  added_at    timestamptz not null default now(),
  unique (cycle_id, employee_id)
);

create index idx_cycle_participants_employee
  on public.performance_cycle_participants (employee_id);

-- ---------------------------------------------------------------------------
-- Goals / KRAs / KPIs
-- ---------------------------------------------------------------------------
create table public.employee_goals (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  cycle_id      uuid not null references public.performance_cycles (id) on delete cascade,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  parent_goal_id uuid references public.employee_goals (id),
  title         text not null,
  description   text,
  goal_type     text not null default 'objective'
                check (goal_type in ('objective','kra','kpi','development','project')),
  category      text,
  measure       text,
  target_value  numeric(16,2),
  actual_value  numeric(16,2),
  unit          text,
  weight        numeric(6,2) not null default 1 check (weight >= 0),
  start_date    date,
  due_date      date,
  status        text not null default 'draft'
                check (status in
                  ('draft','agreed','in_progress','achieved','partially_achieved',
                   'not_achieved','withdrawn','carried_forward')),
  progress_percent numeric(5,2) check (progress_percent between 0 and 100),
  agreed_at     timestamptz,
  agreed_by     uuid references auth.users (id),
  sort_order    integer not null default 100,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_employee_goals_cycle on public.employee_goals (cycle_id, employee_id);
create index idx_employee_goals_employee on public.employee_goals (employee_id);

create trigger trg_employee_goals_updated
  before update on public.employee_goals
  for each row execute function app.set_updated_at();

-- Progress updates are append-only: a goal's history is evidence in itself.
create table public.goal_progress_updates (
  id          uuid primary key default gen_random_uuid(),
  goal_id     uuid not null references public.employee_goals (id) on delete cascade,
  update_date date not null default current_date,
  progress_percent numeric(5,2) check (progress_percent between 0 and 100),
  actual_value numeric(16,2),
  note        text,
  updated_by  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

create index idx_goal_progress_goal on public.goal_progress_updates (goal_id, update_date);

create trigger trg_goal_progress_immutable
  before update or delete on public.goal_progress_updates
  for each row execute function app.forbid_change();

create table public.performance_evidence (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  cycle_id      uuid references public.performance_cycles (id) on delete cascade,
  goal_id       uuid references public.employee_goals (id) on delete cascade,
  competency_id uuid references public.competencies (id),
  evidence_type text not null default 'note'
                check (evidence_type in
                  ('note','document','metric','feedback','achievement','incident')),
  title         text not null,
  detail        text,
  evidence_date date not null default current_date,
  document_id   uuid references public.documents (id),
  source        text,
  submitted_by  uuid references auth.users (id),
  created_at    timestamptz not null default now()
);

create index idx_performance_evidence_employee
  on public.performance_evidence (employee_id, cycle_id);
create index idx_performance_evidence_goal on public.performance_evidence (goal_id);

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
create table public.performance_reviews (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  cycle_id      uuid not null references public.performance_cycles (id) on delete cascade,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  reviewer_employee_id uuid references public.employees (id),
  status        text not null default 'not_started'
                check (status in
                  ('not_started','self_assessment','manager_review','awaiting_calibration',
                   'calibrated','shared','acknowledged','finalised','cancelled')),
  -- Scores are computed from the rating lines, never typed in directly.
  goal_score        numeric(8,4),
  competency_score  numeric(8,4),
  calculated_score  numeric(8,4),
  calibrated_score  numeric(8,4),
  final_score       numeric(8,4),
  final_rating_label text,
  rating_scale_id   uuid references public.rating_scales (id),
  self_comment      text,
  manager_comment   text,
  employee_acknowledgement text,
  acknowledged_at   timestamptz,
  self_submitted_at timestamptz,
  manager_submitted_at timestamptz,
  shared_at         timestamptz,
  finalised_at      timestamptz,
  finalised_by      uuid references auth.users (id),
  -- The decomposition that produced calculated_score, stored for the record.
  score_breakdown   jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (cycle_id, employee_id)
);

create index idx_performance_reviews_cycle
  on public.performance_reviews (cycle_id, status);
create index idx_performance_reviews_employee
  on public.performance_reviews (employee_id);
create index idx_performance_reviews_reviewer
  on public.performance_reviews (reviewer_employee_id, status);

create trigger trg_performance_reviews_updated
  before update on public.performance_reviews
  for each row execute function app.set_updated_at();

create table public.review_goal_ratings (
  id          uuid primary key default gen_random_uuid(),
  review_id   uuid not null references public.performance_reviews (id) on delete cascade,
  goal_id     uuid not null references public.employee_goals (id) on delete cascade,
  self_score  numeric(6,2),
  manager_score numeric(6,2),
  self_comment text,
  manager_comment text,
  evidence_count integer not null default 0,
  unique (review_id, goal_id)
);

create table public.review_competency_ratings (
  id            uuid primary key default gen_random_uuid(),
  review_id     uuid not null references public.performance_reviews (id) on delete cascade,
  competency_id uuid not null references public.competencies (id),
  self_score    numeric(6,2),
  manager_score numeric(6,2),
  self_comment  text,
  manager_comment text,
  evidence_count integer not null default 0,
  unique (review_id, competency_id)
);

-- A score must exist on the cycle's scale. Anything else is meaningless.
create or replace function app.guard_review_rating()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_scale uuid;
  v_min numeric;
  v_max numeric;
begin
  select c.rating_scale_id into v_scale
  from public.performance_reviews r
  join public.performance_cycles c on c.id = r.cycle_id
  where r.id = new.review_id;

  if v_scale is null then return new; end if;

  select min(value), max(value) into v_min, v_max
  from public.rating_scale_points where scale_id = v_scale;

  if new.self_score is not null and (new.self_score < v_min or new.self_score > v_max) then
    raise exception 'Self score % is outside the cycle rating scale (%..%).',
      new.self_score, v_min, v_max using errcode = '22000';
  end if;
  if new.manager_score is not null
     and (new.manager_score < v_min or new.manager_score > v_max) then
    raise exception 'Manager score % is outside the cycle rating scale (%..%).',
      new.manager_score, v_min, v_max using errcode = '22000';
  end if;

  return new;
end;
$$;

create trigger trg_review_goal_ratings_scale
  before insert or update on public.review_goal_ratings
  for each row execute function app.guard_review_rating();

create trigger trg_review_competency_ratings_scale
  before insert or update on public.review_competency_ratings
  for each row execute function app.guard_review_rating();

-- ---------------------------------------------------------------------------
-- PRF-002: explain the score
--
-- Returns one row per contributing component, showing the weight it carried,
-- the rating given, how that rating normalises against the scale, the evidence
-- behind it, and the resulting contribution to the final figure. Summing the
-- contribution column reproduces calculated_score exactly.
-- ---------------------------------------------------------------------------
create or replace function public.explain_performance_review(p_review uuid)
returns table (
  component_type   text,
  component_name   text,
  weight           numeric,
  weight_share     numeric,
  raw_score        numeric,
  scale_max        numeric,
  normalised_percent numeric,
  evidence_count   integer,
  contribution     numeric,
  note             text
)
language plpgsql
stable
security invoker
as $$
declare
  v_review public.performance_reviews;
  v_cycle  public.performance_cycles;
  v_max    numeric;
  v_goal_weight_total numeric;
  v_comp_weight_total numeric;
begin
  select * into v_review from public.performance_reviews where id = p_review;
  if not found then
    return;   -- RLS may legitimately hide the review; say nothing rather than leak
  end if;

  select * into v_cycle from public.performance_cycles where id = v_review.cycle_id;

  select max(value) into v_max
  from public.rating_scale_points where scale_id = v_cycle.rating_scale_id;
  v_max := coalesce(v_max, 100);

  select coalesce(sum(g.weight), 0) into v_goal_weight_total
  from public.review_goal_ratings r
  join public.employee_goals g on g.id = r.goal_id
  where r.review_id = p_review and r.manager_score is not null;

  select coalesce(sum(c.weight), 0) into v_comp_weight_total
  from public.review_competency_ratings r
  join public.competencies c on c.id = r.competency_id
  where r.review_id = p_review and r.manager_score is not null;

  return query
  select
    'goal'::text,
    g.title,
    g.weight,
    case when v_goal_weight_total > 0
         then round(g.weight / v_goal_weight_total * v_cycle.goal_weight_percent, 4)
         else 0 end,
    r.manager_score,
    v_max,
    round(r.manager_score / v_max * 100, 4),
    r.evidence_count,
    case when v_goal_weight_total > 0
         then round(g.weight / v_goal_weight_total
                    * v_cycle.goal_weight_percent
                    * (r.manager_score / v_max), 4)
         else 0 end,
    case when r.evidence_count = 0 then 'No evidence recorded'
         else null end
  from public.review_goal_ratings r
  join public.employee_goals g on g.id = r.goal_id
  where r.review_id = p_review and r.manager_score is not null

  union all

  select
    'competency'::text,
    c.name,
    c.weight,
    case when v_comp_weight_total > 0
         then round(c.weight / v_comp_weight_total * v_cycle.competency_weight_percent, 4)
         else 0 end,
    r.manager_score,
    v_max,
    round(r.manager_score / v_max * 100, 4),
    r.evidence_count,
    case when v_comp_weight_total > 0
         then round(c.weight / v_comp_weight_total
                    * v_cycle.competency_weight_percent
                    * (r.manager_score / v_max), 4)
         else 0 end,
    case when r.evidence_count = 0 then 'No evidence recorded'
         else null end
  from public.review_competency_ratings r
  join public.competencies c on c.id = r.competency_id
  where r.review_id = p_review and r.manager_score is not null

  order by 1, 2;
end;
$$;

comment on function public.explain_performance_review(uuid) is
  'PRF-002: decomposes a review score into per-component weight, rating, evidence and contribution. Summing contribution reproduces the calculated score.';

-- ---------------------------------------------------------------------------
-- Compute the score from the lines, and store the same decomposition
-- ---------------------------------------------------------------------------
create or replace function public.calculate_review_score(p_review uuid)
returns numeric
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_review public.performance_reviews;
  v_cycle  public.performance_cycles;
  v_goal   numeric := 0;
  v_comp   numeric := 0;
  v_total  numeric;
  v_breakdown jsonb;
begin
  select * into v_review from public.performance_reviews where id = p_review;
  if not found then
    raise exception 'Review not found' using errcode = '22000';
  end if;

  if not (app.has_permission_in_company('performance.manage', v_review.company_id)
          or app.is_manager_of(v_review.employee_id)) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  select * into v_cycle from public.performance_cycles where id = v_review.cycle_id;

  select coalesce(sum(contribution), 0) into v_goal
  from public.explain_performance_review(p_review) where component_type = 'goal';

  select coalesce(sum(contribution), 0) into v_comp
  from public.explain_performance_review(p_review) where component_type = 'competency';

  v_total := round(v_goal + v_comp, 4);

  select jsonb_agg(to_jsonb(e)) into v_breakdown
  from public.explain_performance_review(p_review) e;

  update public.performance_reviews
     set goal_score = round(v_goal, 4),
         competency_score = round(v_comp, 4),
         calculated_score = v_total,
         rating_scale_id = v_cycle.rating_scale_id,
         score_breakdown = jsonb_build_object(
           'calculated_at', now(),
           'goal_weight_percent', v_cycle.goal_weight_percent,
           'competency_weight_percent', v_cycle.competency_weight_percent,
           'goal_score', round(v_goal, 4),
           'competency_score', round(v_comp, 4),
           'total', v_total,
           'components', coalesce(v_breakdown, '[]'::jsonb))
   where id = p_review;

  return v_total;
end;
$$;

comment on function public.calculate_review_score(uuid) is
  'Computes a review score from its rating lines and stores the decomposition that produced it.';
