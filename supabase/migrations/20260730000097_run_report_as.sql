-- =============================================================================
-- Release candidate / Migration 97: running a report as its recipient
-- =============================================================================
--
-- A background worker has no user. It connects as the service role, which
-- bypasses row level security entirely — and that is exactly the wrong identity
-- to render somebody's report under. A payroll register rendered by the
-- scheduler contains every employee in the group; delivered to a branch
-- manager, it is a company-wide leak that looks like a feature working.
--
-- So the worker does not read the rows itself. It asks the database to run the
-- catalogue's report function *as the recipient*, inside one transaction, with
-- the role dropped to `authenticated` and the JWT claims set to that person.
-- Every policy that would have applied to them applies here.
--
-- This is a privileged function and is treated as one:
--
--   * it is executable by the service role only, never by `authenticated`;
--   * the function it runs comes from the report catalogue, never from an
--     argument, so no caller can name an arbitrary routine;
--   * it re-checks that the target user actually holds the report's permission
--     in the company, so a schedule created for somebody who has since changed
--     role renders nothing rather than something;
--   * the role and claims are set with `set_config(..., true)`, which is
--     transaction-local and reverts on commit or rollback.
--
-- The thing it must never become is a general "run this as that user" hook. It
-- takes a report code, not SQL, and that is the whole of its surface.
--
-- Note it is SECURITY **INVOKER**, which reads like the weaker choice and is
-- the only correct one. Postgres refuses `set_config('role', ...)` inside a
-- security-definer function outright — "cannot set parameter role within
-- security-definer function" — so a definer version cannot do the one thing
-- this function exists to do. Running as the invoker is also the more honest
-- arrangement: the privilege comes from the caller already being the service
-- role, rather than from the function quietly carrying its owner's rights.

-- Returns `json`, not `jsonb`, and that is not a detail.
--
-- `jsonb` normalises object keys — it sorts them by length and then bytewise —
-- so a report whose columns are company, department, employment_type,
-- headcount, men, women comes back as men, women, company, headcount,
-- department, employment_type. The same export downloaded from the screen
-- keeps its declared order, because PostgREST serialises the row type
-- directly. Two files, same report, different column order, depending only on
-- whether it was small enough to render inline. `json` preserves the order it
-- was given.
drop function if exists public.run_report_as(uuid, text, uuid, jsonb);

create or replace function public.run_report_as(
  p_user        uuid,
  p_report_code text,
  p_company     uuid,
  p_parameters  jsonb default '{}'::jsonb
) returns json
language plpgsql
security invoker
set search_path = public, app, pg_temp
as $$
declare
  v_report public.report_definitions;
  v_args   text := '';
  v_key    text;
  v_sql    text;
  v_rows   json;
begin
  if p_user is null then
    raise exception 'run_report_as requires a user' using errcode = '22023';
  end if;

  select * into v_report from public.report_definitions
   where code = p_report_code and not is_archived;
  if v_report.id is null then
    raise exception 'No such report' using errcode = 'P0002';
  end if;

  -- Checked now, against this user, in this company. A schedule set up in
  -- March must not still be delivering in September to somebody who moved on.
  if not app.user_has_permission_in_company(
           p_user, v_report.required_permission, p_company) then
    raise exception 'User % does not hold %', p_user, v_report.required_permission
      using errcode = '42501';
  end if;

  -- Named arguments, built only from the declared allow-list. The values are
  -- passed as parameters to `execute`, never concatenated.
  for v_key in
    select k from jsonb_object_keys(coalesce(p_parameters, '{}'::jsonb)) k
    where k in ('p_company','p_as_of','p_from','p_to','p_within_days')
    order by k
  loop
    v_args := v_args || case when v_args = '' then '' else ', ' end
              || quote_ident(v_key) || ' => ($1->>' || quote_literal(v_key) || ')'
              || case when v_key = 'p_within_days' then '::integer'
                      when v_key = 'p_company'     then '::uuid'
                      else '::date' end;
  end loop;

  v_sql := 'select coalesce(json_agg(to_json(r)), ''[]''::json) from '
           || quote_ident(v_report.source_function) || '(' || v_args || ') r';

  -- Become the recipient. Transaction-local, so it reverts on commit or
  -- rollback even if the reset below is never reached.
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  begin
    execute v_sql into v_rows using coalesce(p_parameters, '{}'::jsonb);
  exception when others then
    -- Drop the borrowed identity before the error leaves this function, so a
    -- caller that traps it is not still wearing somebody else's permissions.
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    raise;
  end;

  -- `reset role` returns to the session user, which is the only restore that
  -- works here: once the role is `authenticated`, setting it back to
  -- `service_role` by name is itself refused.
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);

  return coalesce(v_rows, '[]'::json);
end;
$$;

comment on function public.run_report_as(uuid, text, uuid, jsonb) is
  'Runs a catalogue report under a named user''s row level security, for background rendering. Service role only. The routine executed comes from the catalogue, never from an argument, and the user''s permission is re-checked at run time.';

revoke all on function public.run_report_as(uuid, text, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.run_report_as(uuid, text, uuid, jsonb) to service_role;

-- Called from inside an invoker-rights function, so it runs with the worker's
-- privileges rather than the function owner's and needs its own grant.
grant execute on function app.user_has_permission_in_company(uuid, text, uuid)
  to service_role;

-- ---------------------------------------------------------------------------
-- Self-check: the function must not be reachable by a signed-in user
-- ---------------------------------------------------------------------------
do $$
begin
  if has_function_privilege('authenticated',
       'public.run_report_as(uuid, text, uuid, jsonb)', 'execute') then
    raise exception 'run_report_as is executable by authenticated; it would let any user read as any other';
  end if;
  if has_function_privilege('anon',
       'public.run_report_as(uuid, text, uuid, jsonb)', 'execute') then
    raise exception 'run_report_as is executable by anon';
  end if;
end $$;
