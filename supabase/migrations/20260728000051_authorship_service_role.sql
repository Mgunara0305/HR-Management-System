-- =============================================================================
-- Phase 5 / Migration 51: the authorship guards apply to application users
-- =============================================================================
--
-- Migration 47 stopped an employee writing the manager score on their own
-- review. It compared the caller against the reviewer and the employee, both
-- of which resolve through `auth.uid()`.
--
-- With no authenticated user in context — a migration, a seed, a scheduled job
-- running under the service role — `auth.uid()` is null, every comparison is
-- false, and the guard refused the write. Seeding a review's ratings became
-- impossible, and any future data-fix script would have hit the same wall.
--
-- The service role already bypasses row level security by design; these guards
-- exist to constrain application users, so they now stand aside when there is
-- no application user to constrain.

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
  -- No authenticated user: a migration, seed or scheduled job. Nothing to
  -- constrain, and refusing would break legitimate maintenance.
  if auth.uid() is null then
    return new;
  end if;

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

  if v_self_changed and not (v_is_self or v_is_hr) then
    raise exception 'Only the employee may record their own self-assessment.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function app.guard_review_authorship()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_is_manager boolean;
  v_is_hr      boolean;
  v_is_self    boolean;
begin
  if auth.uid() is null then
    return new;
  end if;

  v_is_manager := app.is_manager_of(new.employee_id);
  v_is_hr      := app.has_permission_in_company('performance.manage', new.company_id);
  v_is_self    := app.is_own_employee(new.employee_id);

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
