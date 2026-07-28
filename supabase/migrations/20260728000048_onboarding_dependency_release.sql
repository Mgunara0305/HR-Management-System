-- =============================================================================
-- Phase 5 / Migration 48: settling a task releases the tasks waiting on it
-- =============================================================================
--
-- `create_onboarding_plan` marks a task `blocked` when it has a predecessor,
-- and `guard_onboarding_task` refuses completion while that predecessor is
-- outstanding. Nothing moved the dependent task back to `pending` once the
-- predecessor was completed or waived, so it stayed `blocked` forever and the
-- owner had no signal that their task was ready.
--
-- The application layer had begun compensating for this. That works for the
-- one path that remembers to call it; a trigger works for every path.

create or replace function app.release_dependent_onboarding_tasks()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.status not in ('completed', 'waived')
     or old.status in ('completed', 'waived') then
    return new;
  end if;

  update public.onboarding_tasks
     set status = 'pending'
   where depends_on_task_id = new.id
     and status = 'blocked';

  return new;
end;
$$;

comment on function app.release_dependent_onboarding_tasks() is
  'Moves tasks waiting on a predecessor from blocked to pending once that predecessor is completed or waived.';

create trigger trg_onboarding_tasks_release_dependents
  after update on public.onboarding_tasks
  for each row execute function app.release_dependent_onboarding_tasks();

-- Reopening a task blocks its dependents again, so the plan cannot claim a
-- later task is ready on the strength of work that was undone.
create or replace function app.reblock_dependent_onboarding_tasks()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if old.status in ('completed', 'waived')
     and new.status not in ('completed', 'waived') then
    update public.onboarding_tasks
       set status = 'blocked'
     where depends_on_task_id = new.id
       and status = 'pending';
  end if;
  return new;
end;
$$;

create trigger trg_onboarding_tasks_reblock_dependents
  after update on public.onboarding_tasks
  for each row execute function app.reblock_dependent_onboarding_tasks();
