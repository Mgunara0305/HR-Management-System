-- =============================================================================
-- Phase 5 / Migration 47: a rating may only be written by whoever it belongs to
-- =============================================================================
--
-- The Phase 5 policies let the employee, their manager, and performance.manage
-- holders write to `review_goal_ratings` and `review_competency_ratings`,
-- because the employee has to be able to record their own self-assessment.
--
-- Row level security is column-blind, so that same policy also let an employee
-- write the *manager* score on their own review — they could mark their own
-- work. Found by pgTAP suite 15.
--
-- Columns need a trigger, not a policy. Self fields belong to the employee;
-- manager fields belong to the reviewer or to HR. Neither can write the
-- other's assessment, whatever the policy permits at row level.

create or replace function app.guard_rating_authorship()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_review public.performance_reviews;
  v_is_manager boolean;
  v_is_hr boolean;
  v_is_self boolean;
  v_manager_changed boolean;
  v_self_changed boolean;
begin
  select * into v_review from public.performance_reviews where id = new.review_id;
  if not found then
    return new;
  end if;

  v_is_manager := app.is_manager_of(v_review.employee_id);
  v_is_hr      := app.has_permission_in_company('performance.manage', v_review.company_id);
  v_is_self    := app.is_own_employee(v_review.employee_id);

  v_manager_changed := tg_op = 'INSERT'
    and (new.manager_score is not null or new.manager_comment is not null);
  v_self_changed := tg_op = 'INSERT'
    and (new.self_score is not null or new.self_comment is not null);

  if tg_op = 'UPDATE' then
    v_manager_changed := new.manager_score is distinct from old.manager_score
                      or new.manager_comment is distinct from old.manager_comment;
    v_self_changed := new.self_score is distinct from old.self_score
                   or new.self_comment is distinct from old.self_comment;
  end if;

  if v_manager_changed and not (v_is_manager or v_is_hr) then
    raise exception 'Only the reviewer or HR may record the manager assessment.'
      using errcode = '42501';
  end if;

  -- A self-assessment is the employee's own account of their year. HR may
  -- correct it if something was captured wrongly; a manager may not rewrite it.
  if v_self_changed and not (v_is_self or v_is_hr) then
    raise exception 'Only the employee may record their own self-assessment.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function app.guard_rating_authorship() is
  'Keeps self and manager assessments in the hands of their authors. Row level security cannot express this because it does not see columns.';

drop trigger if exists trg_review_goal_ratings_authorship on public.review_goal_ratings;
create trigger trg_review_goal_ratings_authorship
  before insert or update on public.review_goal_ratings
  for each row execute function app.guard_rating_authorship();

drop trigger if exists trg_review_competency_ratings_authorship
  on public.review_competency_ratings;
create trigger trg_review_competency_ratings_authorship
  before insert or update on public.review_competency_ratings
  for each row execute function app.guard_rating_authorship();

-- The same reasoning applies to the review row: an employee may write their
-- own acknowledgement and self comment, not the manager comment or any score.
create or replace function app.guard_review_authorship()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_is_manager boolean := app.is_manager_of(new.employee_id);
  v_is_hr      boolean := app.has_permission_in_company('performance.manage', new.company_id);
  v_is_self    boolean := app.is_own_employee(new.employee_id);
begin
  if v_is_manager or v_is_hr then
    return new;
  end if;

  if v_is_self then
    if new.manager_comment is distinct from old.manager_comment
       or new.calculated_score is distinct from old.calculated_score
       or new.calibrated_score is distinct from old.calibrated_score
       or new.final_score is distinct from old.final_score
       or new.final_rating_label is distinct from old.final_rating_label
       or new.goal_score is distinct from old.goal_score
       or new.competency_score is distinct from old.competency_score then
      raise exception 'An employee may record their self-assessment and acknowledgement only.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

comment on function app.guard_review_authorship() is
  'Restricts what an employee may change on their own review to their self-assessment and acknowledgement.';

drop trigger if exists trg_performance_reviews_authorship on public.performance_reviews;
create trigger trg_performance_reviews_authorship
  before update on public.performance_reviews
  for each row execute function app.guard_review_authorship();
