-- =============================================================================
-- Phase 5 / Migration 39: calibration, review finalisation, and performance
-- improvement plans (PRF-001 calibration, PRF-002 ranking, PRF-003)
-- =============================================================================
--
-- Calibration is where an unfair ranking would be created if anywhere, so every
-- adjustment records who made it, by how much, and why — and an adjustment
-- without a reason is refused by the database. R-011.

create table public.calibration_sessions (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  cycle_id     uuid not null references public.performance_cycles (id) on delete cascade,
  name         text not null,
  department_id uuid references public.departments (id),
  grade_id     uuid references public.job_grades (id),
  -- Comparing people in materially different roles is the classic unfairness;
  -- the scope columns above record the basis on which this group was compared.
  comparison_basis text not null default 'department'
                 check (comparison_basis in
                   ('department','grade','position','function','company','other')),
  scheduled_for timestamptz,
  facilitator_employee_id uuid references public.employees (id),
  status       text not null default 'draft'
               check (status in ('draft','in_progress','completed','cancelled')),
  notes        text,
  completed_at timestamptz,
  completed_by uuid references auth.users (id),
  created_by   uuid references auth.users (id),
  updated_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index idx_calibration_sessions_cycle
  on public.calibration_sessions (cycle_id, status);

create trigger trg_calibration_sessions_updated
  before update on public.calibration_sessions
  for each row execute function app.set_updated_at();

create table public.calibration_participants (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.calibration_sessions (id) on delete cascade,
  employee_id uuid not null references public.employees (id),
  role        text not null default 'panellist'
              check (role in ('facilitator','panellist','hr','observer')),
  unique (session_id, employee_id)
);

-- Every adjustment is an append-only record. The original calculated score is
-- never overwritten — calibrated_score sits beside it — so the difference
-- between what the ratings produced and what the panel decided stays visible.
create table public.calibration_adjustments (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references public.calibration_sessions (id) on delete cascade,
  review_id     uuid not null references public.performance_reviews (id) on delete cascade,
  previous_score numeric(8,4),
  adjusted_score numeric(8,4) not null,
  delta         numeric(8,4),
  reason        text not null,
  adjusted_by   uuid references auth.users (id),
  adjusted_at   timestamptz not null default now(),
  check (length(trim(reason)) >= 10)
);

create index idx_calibration_adjustments_review
  on public.calibration_adjustments (review_id, adjusted_at);

create trigger trg_calibration_adjustments_immutable
  before update or delete on public.calibration_adjustments
  for each row execute function app.forbid_change();

-- ---------------------------------------------------------------------------
-- Apply a calibration adjustment
-- ---------------------------------------------------------------------------
create or replace function public.apply_calibration(
  p_session uuid,
  p_review  uuid,
  p_score   numeric,
  p_reason  text
) returns numeric
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_session public.calibration_sessions;
  v_review  public.performance_reviews;
  v_prev    numeric;
begin
  select * into v_session from public.calibration_sessions where id = p_session;
  if not found then
    raise exception 'Calibration session not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('performance.calibrate', v_session.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_session.status not in ('draft','in_progress') then
    raise exception 'This calibration session is % .', v_session.status
      using errcode = '22000';
  end if;

  select * into v_review from public.performance_reviews where id = p_review;
  if not found then
    raise exception 'Review not found' using errcode = '22000';
  end if;

  if v_review.status = 'finalised' then
    raise exception 'A finalised review cannot be calibrated. Reopen it first.'
      using errcode = '42501';
  end if;

  if coalesce(length(trim(p_reason)), 0) < 10 then
    raise exception 'A calibration adjustment must record why it was made (at least 10 characters)'
      using errcode = '22000';
  end if;

  v_prev := coalesce(v_review.calibrated_score, v_review.calculated_score);

  insert into public.calibration_adjustments
    (session_id, review_id, previous_score, adjusted_score, delta, reason, adjusted_by)
  values
    (p_session, p_review, v_prev, p_score, p_score - coalesce(v_prev, 0),
     p_reason, auth.uid());

  update public.performance_reviews
     set calibrated_score = p_score,
         status = case when status = 'awaiting_calibration' then 'calibrated' else status end
   where id = p_review;

  perform app.write_audit(
    'calibrate', 'performance_review', p_review, v_review.company_id,
    jsonb_build_object('score', v_prev),
    jsonb_build_object('score', p_score, 'session_id', p_session), p_reason);

  return p_score;
end;
$$;

comment on function public.apply_calibration(uuid, uuid, numeric, text) is
  'Records a calibration adjustment with a mandatory reason, preserving the originally calculated score.';

-- ---------------------------------------------------------------------------
-- Finalise a review
-- ---------------------------------------------------------------------------
create or replace function public.finalise_performance_review(
  p_review uuid,
  p_note   text default null
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_review public.performance_reviews;
  v_cycle  public.performance_cycles;
  v_unrated int;
  v_unevidenced int;
  v_top numeric;
  v_final numeric;
  v_label text;
begin
  select * into v_review from public.performance_reviews where id = p_review;
  if not found then
    raise exception 'Review not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('performance.manage', v_review.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  select * into v_cycle from public.performance_cycles where id = v_review.cycle_id;

  if v_review.status = 'finalised' then
    raise exception 'This review is already finalised' using errcode = '22000';
  end if;

  -- Every agreed goal must be rated: a score computed from a partial set is
  -- not a fair reflection of the year.
  select count(*) into v_unrated
  from public.employee_goals g
  where g.cycle_id = v_review.cycle_id
    and g.employee_id = v_review.employee_id
    and g.status not in ('withdrawn','draft')
    and not exists (select 1 from public.review_goal_ratings r
                    where r.review_id = p_review and r.goal_id = g.id
                      and r.manager_score is not null);
  if v_unrated > 0 then
    raise exception '% goal(s) have not been rated by the reviewer.', v_unrated
      using errcode = '22000';
  end if;

  -- Evidence threshold for top ratings (R-011).
  if v_cycle.require_evidence_for_top_ratings then
    select max(value) into v_top
    from public.rating_scale_points where scale_id = v_cycle.rating_scale_id;

    select count(*) into v_unevidenced
    from (
      select manager_score, evidence_count from public.review_goal_ratings
       where review_id = p_review
      union all
      select manager_score, evidence_count from public.review_competency_ratings
       where review_id = p_review
    ) x
    where v_top is not null
      and x.manager_score >= v_top
      and x.evidence_count < v_cycle.min_evidence_items;

    if v_unevidenced > 0 then
      raise exception
        '% top rating(s) have less than the required % evidence item(s). Record the evidence or adjust the rating.',
        v_unevidenced, v_cycle.min_evidence_items using errcode = '22000';
    end if;
  end if;

  -- Calibration, when the cycle requires it, must actually have happened.
  if v_cycle.require_calibration and v_review.calibrated_score is null then
    raise exception 'This cycle requires calibration before a review can be finalised.'
      using errcode = '22000';
  end if;

  v_final := coalesce(v_review.calibrated_score, v_review.calculated_score);
  if v_final is null then
    raise exception 'The review has no score yet — calculate it first.'
      using errcode = '22000';
  end if;

  -- Translate the number into the cycle's own vocabulary: the nearest defined
  -- point at or below the score, expressed as a percentage of the scale.
  select label into v_label
  from public.rating_scale_points p
  where p.scale_id = v_cycle.rating_scale_id
    and p.value <= (v_final / 100.0)
        * (select max(value) from public.rating_scale_points
            where scale_id = v_cycle.rating_scale_id)
  order by p.value desc
  limit 1;

  update public.performance_reviews
     set status = 'finalised',
         final_score = v_final,
         final_rating_label = v_label,
         finalised_at = now(),
         finalised_by = auth.uid()
   where id = p_review;

  perform app.write_audit(
    'finalise', 'performance_review', p_review, v_review.company_id,
    jsonb_build_object('status', v_review.status),
    jsonb_build_object('status', 'finalised', 'final_score', v_final,
                       'rating', v_label,
                       'calculated_score', v_review.calculated_score,
                       'calibrated_score', v_review.calibrated_score),
    p_note);

  return 'finalised';
end;
$$;

comment on function public.finalise_performance_review(uuid, text) is
  'Finalises a review only when every goal is rated, top ratings carry the required evidence, and calibration has happened where the cycle requires it.';

-- A finalised review is the record of a decision about a person; its scores
-- and ratings cannot be quietly edited afterwards.
create or replace function app.guard_finalised_review()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if tg_table_name = 'performance_reviews' then
    if old.status = 'finalised'
       and (new.final_score is distinct from old.final_score
            or new.calculated_score is distinct from old.calculated_score
            or new.calibrated_score is distinct from old.calibrated_score
            or new.final_rating_label is distinct from old.final_rating_label) then
      raise exception 'This review is finalised — its scores cannot be changed.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if exists (select 1 from public.performance_reviews
             where id = coalesce(new.review_id, old.review_id)
               and status = 'finalised') then
    raise exception 'This review is finalised — its ratings cannot be changed.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger trg_performance_reviews_finalised
  before update on public.performance_reviews
  for each row execute function app.guard_finalised_review();

create trigger trg_review_goal_ratings_finalised
  before insert or update or delete on public.review_goal_ratings
  for each row execute function app.guard_finalised_review();

create trigger trg_review_competency_ratings_finalised
  before insert or update or delete on public.review_competency_ratings
  for each row execute function app.guard_finalised_review();

-- ---------------------------------------------------------------------------
-- PRF-003: performance improvement plans
-- ---------------------------------------------------------------------------
create table public.improvement_plans (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  employee_id   uuid not null references public.employees (id) on delete cascade,
  review_id     uuid references public.performance_reviews (id),
  reference     text,
  reason        text not null,
  concerns      text not null,
  support_offered text,
  start_date    date not null,
  end_date      date not null,
  review_frequency_days integer not null default 14,
  manager_employee_id uuid references public.employees (id),
  hr_employee_id uuid references public.employees (id),
  status        text not null default 'draft'
                check (status in
                  ('draft','active','extended','completed_successful',
                   'completed_unsuccessful','cancelled')),
  outcome_note  text,
  decided_by    uuid references auth.users (id),
  decided_at    timestamptz,
  employee_acknowledged_at timestamptz,
  employee_comment text,
  document_id   uuid references public.documents (id),
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, reference),
  check (end_date >= start_date)
);

create index idx_improvement_plans_employee on public.improvement_plans (employee_id, status);

create trigger trg_improvement_plans_updated
  before update on public.improvement_plans
  for each row execute function app.set_updated_at();

create table public.improvement_plan_objectives (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.improvement_plans (id) on delete cascade,
  title       text not null,
  description text,
  measure     text not null,
  target_date date,
  status      text not null default 'open'
              check (status in ('open','met','partially_met','not_met','withdrawn')),
  assessment_note text,
  sort_order  integer not null default 100,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index idx_improvement_plan_objectives_plan
  on public.improvement_plan_objectives (plan_id, sort_order);

create trigger trg_improvement_plan_objectives_updated
  before update on public.improvement_plan_objectives
  for each row execute function app.set_updated_at();

create table public.improvement_plan_checkins (
  id           uuid primary key default gen_random_uuid(),
  plan_id      uuid not null references public.improvement_plans (id) on delete cascade,
  checkin_date date not null,
  conducted_by uuid references public.employees (id),
  progress_summary text not null,
  employee_comment text,
  support_provided text,
  is_on_track  boolean,
  document_id  uuid references public.documents (id),
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now()
);

create index idx_improvement_plan_checkins_plan
  on public.improvement_plan_checkins (plan_id, checkin_date);

-- Closing an improvement plan is a decision with consequences for a person:
-- it requires assessed objectives, at least one recorded check-in, and a
-- written outcome. None of that is optional.
create or replace function public.close_improvement_plan(
  p_plan   uuid,
  p_action text,           -- 'successful' | 'unsuccessful' | 'extend' | 'cancel'
  p_note   text,
  p_new_end date default null
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_plan public.improvement_plans;
  v_new  text;
  v_open int;
  v_checkins int;
begin
  select * into v_plan from public.improvement_plans where id = p_plan;
  if not found then
    raise exception 'Improvement plan not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('performance.manage', v_plan.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_plan.status not in ('active','extended') then
    raise exception 'Only an active plan can be closed (this one is %).', v_plan.status
      using errcode = '22000';
  end if;

  if coalesce(length(trim(p_note)), 0) < 10 then
    raise exception 'Closing an improvement plan requires a written outcome (at least 10 characters)'
      using errcode = '22000';
  end if;

  if p_action in ('successful','unsuccessful') then
    select count(*) into v_open
    from public.improvement_plan_objectives where plan_id = p_plan and status = 'open';
    if v_open > 0 then
      raise exception '% objective(s) have not been assessed.', v_open using errcode = '22000';
    end if;

    select count(*) into v_checkins
    from public.improvement_plan_checkins where plan_id = p_plan;
    if v_checkins = 0 then
      raise exception 'No check-in has been recorded — a plan cannot be closed without evidence of support.'
        using errcode = '22000';
    end if;
  end if;

  if p_action = 'successful' then
    v_new := 'completed_successful';
  elsif p_action = 'unsuccessful' then
    v_new := 'completed_unsuccessful';
  elsif p_action = 'extend' then
    if p_new_end is null or p_new_end <= v_plan.end_date then
      raise exception 'An extension needs a later end date' using errcode = '22000';
    end if;
    v_new := 'extended';
  elsif p_action = 'cancel' then
    v_new := 'cancelled';
  else
    raise exception 'Unknown action %', p_action using errcode = '22000';
  end if;

  update public.improvement_plans
     set status = v_new,
         end_date = case when p_action = 'extend' then p_new_end else end_date end,
         outcome_note = p_note,
         decided_by = auth.uid(),
         decided_at = now()
   where id = p_plan;

  perform app.write_audit(
    'pip_' || p_action, 'improvement_plan', p_plan, v_plan.company_id,
    jsonb_build_object('status', v_plan.status),
    jsonb_build_object('status', v_new, 'employee_id', v_plan.employee_id), p_note);

  return v_new;
end;
$$;

comment on function public.close_improvement_plan(uuid, text, text, date) is
  'Closes, extends or cancels an improvement plan. Closure requires assessed objectives, at least one check-in, and a written outcome.';
