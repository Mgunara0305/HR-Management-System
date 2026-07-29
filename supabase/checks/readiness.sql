-- Go-live gate. Run against whichever database you are about to deploy to:
--   node scripts/run-sql.mjs supabase/checks/readiness.sql
--
-- Prints every blocker and warning, then fails if any blocker remains, so the
-- command's exit status is the answer rather than something to be read off a
-- screen and interpreted.
do $$
declare
  r record;
  v_blockers integer := 0;
  v_warnings integer := 0;
begin
  for r in select * from app.production_readiness() loop
    if r.severity = 'blocker' then
      v_blockers := v_blockers + 1;
      raise notice 'BLOCKER  [%] %', r.area, r.finding;
      raise notice '         %', r.detail;
    else
      v_warnings := v_warnings + 1;
      raise notice 'warning  [%] %', r.area, r.finding;
    end if;
  end loop;

  raise notice '';
  raise notice '%  blocker(s), %  warning(s)', v_blockers, v_warnings;

  if v_blockers > 0 then
    raise exception
      'NOT CLEARED FOR PRODUCTION: % blocker(s) outstanding. See docs/67_GO_LIVE_RUNBOOK.md',
      v_blockers;
  end if;

  raise notice 'Cleared: no blockers outstanding.';
end $$;
