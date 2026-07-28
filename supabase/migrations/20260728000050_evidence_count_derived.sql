-- =============================================================================
-- Phase 5 / Migration 50: evidence counts are derived, not typed
-- =============================================================================
--
-- `finalise_performance_review` refuses a top rating carrying fewer than the
-- cycle's `min_evidence_items` — one of the fairness controls behind R-011.
-- It tests `review_goal_ratings.evidence_count` and
-- `review_competency_ratings.evidence_count`, but nothing maintained those
-- columns: whoever wrote the rating could put any number there, and the
-- control would wave the rating through on the strength of it.
--
-- A gate is only worth having if the thing it measures cannot be set by the
-- person it constrains. These counts are now computed from the stored
-- `performance_evidence` rows on every write, and a value supplied by a caller
-- is ignored.

create or replace function app.count_rating_evidence(
  p_review uuid,
  p_goal uuid default null,
  p_competency uuid default null
) returns integer
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select count(*)::int
  from public.performance_evidence ev
  join public.performance_reviews r on r.id = p_review
  where ev.employee_id = r.employee_id
    and ev.cycle_id = r.cycle_id
    and (
      (p_goal is not null and ev.goal_id = p_goal)
      or (p_competency is not null and ev.competency_id = p_competency)
    );
$$;

comment on function app.count_rating_evidence(uuid, uuid, uuid) is
  'Counts the evidence recorded against a goal or competency for a review.';

-- Whatever a caller supplies, the stored count is the real one.
create or replace function app.derive_rating_evidence_count()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if tg_table_name = 'review_goal_ratings' then
    new.evidence_count := app.count_rating_evidence(new.review_id, new.goal_id, null);
  else
    new.evidence_count := app.count_rating_evidence(new.review_id, null, new.competency_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_review_goal_ratings_evidence on public.review_goal_ratings;
create trigger trg_review_goal_ratings_evidence
  before insert or update on public.review_goal_ratings
  for each row execute function app.derive_rating_evidence_count();

drop trigger if exists trg_review_competency_ratings_evidence
  on public.review_competency_ratings;
create trigger trg_review_competency_ratings_evidence
  before insert or update on public.review_competency_ratings
  for each row execute function app.derive_rating_evidence_count();

-- Recording or removing evidence updates the ratings it supports, so the count
-- is right whichever happens first.
create or replace function app.resync_evidence_counts()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_employee uuid := coalesce(new.employee_id, old.employee_id);
  v_cycle    uuid := coalesce(new.cycle_id, old.cycle_id);
begin
  if v_cycle is null then
    return coalesce(new, old);
  end if;

  update public.review_goal_ratings rg
     set evidence_count = app.count_rating_evidence(rg.review_id, rg.goal_id, null)
    from public.performance_reviews r
   where r.id = rg.review_id
     and r.employee_id = v_employee
     and r.cycle_id = v_cycle
     and r.status <> 'finalised';

  update public.review_competency_ratings rc
     set evidence_count = app.count_rating_evidence(rc.review_id, null, rc.competency_id)
    from public.performance_reviews r
   where r.id = rc.review_id
     and r.employee_id = v_employee
     and r.cycle_id = v_cycle
     and r.status <> 'finalised';

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_performance_evidence_resync on public.performance_evidence;
create trigger trg_performance_evidence_resync
  after insert or update or delete on public.performance_evidence
  for each row execute function app.resync_evidence_counts();

comment on column public.review_goal_ratings.evidence_count is
  'Derived from performance_evidence by trigger. A value supplied by a caller is ignored (migration 50).';
comment on column public.review_competency_ratings.evidence_count is
  'Derived from performance_evidence by trigger. A value supplied by a caller is ignored (migration 50).';
