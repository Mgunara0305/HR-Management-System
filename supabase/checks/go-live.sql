-- Prints the go-live register and the single verdict.
--
-- `run-sql.mjs` prints notices rather than result sets, so this reports through
-- `raise notice`. Nothing here discloses a figure: it reports gate names,
-- owners and statuses only.
do $$
declare
  r record;
  v record;
begin
  raise notice '';
  raise notice 'STATUS          OWNER           AREA           GATE';
  raise notice '--------------------------------------------------------------------';
  for r in select * from public.go_live_register() loop
    raise notice '%  %  %  %',
      rpad(r.status, 14), rpad(r.owner, 14), rpad(r.area, 13), r.code;
  end loop;

  raise notice '';
  raise notice 'Outstanding, with what is needed:';
  raise notice '--------------------------------------------------------------------';
  for r in select * from public.go_live_register()
           where status not in ('pass', 'not_applicable') loop
    raise notice '  [%] %', r.code, r.title;
    raise notice '        %', r.detail;
  end loop;

  raise notice '';
  for v in select * from public.go_live_verdict() loop
    raise notice '====================================================================';
    raise notice 'VERDICT: %', v.verdict;
    raise notice '  blocking gates: %   passed: %   failed: %   no evidence: %',
      v.blocking_total, v.blocking_passed, v.blocking_failed, v.blocking_unevidenced;
    raise notice '  outstanding — engineering: %   everybody else: %',
      v.engineering_outstanding, v.external_outstanding;
    raise notice '%', v.summary;
    raise notice '====================================================================';
  end loop;
end $$;
