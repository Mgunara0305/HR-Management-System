-- =============================================================================
-- Phase 1 / Migration 10: protect privileged profile columns
-- =============================================================================
-- RLS is row-level: the self-update policy would otherwise let a user change
-- their own is_active, email, or deactivation fields. This trigger restricts
-- those columns to user administrators and server-side (service role / SQL)
-- paths. must_reset_password is intentionally NOT protected: users clear
-- their own flag after completing a reset.

create or replace function app.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  privileged boolean;
begin
  if new.is_active        is distinct from old.is_active
     or new.email          is distinct from old.email
     or new.deactivated_at is distinct from old.deactivated_at
     or new.deactivated_by is distinct from old.deactivated_by
  then
    privileged :=
      auth.uid() is null                      -- direct SQL / service role (no JWT)
      or auth.role() = 'service_role'
      or app.has_permission('users.manage');

    if not privileged then
      raise exception 'Not allowed to change protected profile fields'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_columns on public.profiles;
create trigger trg_profiles_protect_columns
  before update on public.profiles
  for each row execute function app.protect_profile_columns();
