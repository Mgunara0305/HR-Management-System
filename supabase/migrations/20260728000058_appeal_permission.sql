-- =============================================================================
-- Phase 6 / Migration 58: deciding an appeal uses the appeal permission
-- =============================================================================
--
-- Migration 57 introduced `discipline.appeal` precisely so that hearing an
-- appeal could be held at a level above the original decision — group HR
-- rather than the company HR manager who imposed the sanction.
--
-- `decide_disciplinary_appeal` was still checking `discipline.manage`, so the
-- new permission granted nothing and the separation it existed to create did
-- not hold. A permission that is defined, granted and never checked is worse
-- than no permission at all: it reads like a control while enforcing nothing.

create or replace function public.decide_disciplinary_appeal(
  p_appeal  uuid,
  p_outcome text,          -- 'upheld' | 'partially_upheld' | 'dismissed'
  p_reason  text
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_appeal public.disciplinary_appeals;
  v_case   public.disciplinary_cases;
begin
  select * into v_appeal from public.disciplinary_appeals where id = p_appeal;
  if not found then
    raise exception 'Appeal not found' using errcode = '22000';
  end if;

  select * into v_case from public.disciplinary_cases where id = v_appeal.case_id;

  if not app.has_permission_in_company('discipline.appeal', v_case.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  -- Whoever decided the sanction cannot decide the appeal against it, whatever
  -- permissions they hold. The chair check on insert covers the nominated
  -- chair; this covers the person actually pressing the button.
  if v_appeal.sanction_id is not null then
    if exists (
      select 1
      from public.disciplinary_sanctions s
      join public.employees e on e.id = s.decided_by_employee_id
      where s.id = v_appeal.sanction_id
        and (s.decided_by = auth.uid() or e.profile_id = auth.uid())
    ) then
      raise exception 'You decided this sanction and cannot decide the appeal against it'
        using errcode = '42501';
    end if;
  end if;

  if coalesce(length(trim(p_reason)), 0) < 10 then
    raise exception 'An appeal decision must record its reasoning' using errcode = '22000';
  end if;

  if p_outcome not in ('upheld','partially_upheld','dismissed') then
    raise exception 'Unknown outcome %', p_outcome using errcode = '22000';
  end if;

  update public.disciplinary_appeals
     set status = p_outcome, outcome = p_outcome, outcome_reason = p_reason,
         decided_at = now(), decided_by = auth.uid()
   where id = p_appeal;

  if p_outcome = 'upheld' and v_appeal.sanction_id is not null then
    update public.disciplinary_sanctions
       set status = 'superseded_on_appeal',
           revoked_reason = 'Appeal upheld: ' || p_reason,
           revoked_at = now()
     where id = v_appeal.sanction_id;
  end if;

  perform app.write_audit(
    'appeal_' || p_outcome, 'disciplinary_appeal', p_appeal, v_case.company_id,
    jsonb_build_object('status', v_appeal.status),
    jsonb_build_object('status', p_outcome, 'case_id', v_appeal.case_id),
    p_reason);

  return p_outcome;
end;
$$;

comment on function public.decide_disciplinary_appeal(uuid, text, text) is
  'Decides an appeal. Requires discipline.appeal, refuses the person who made the decision under appeal, and requires written reasoning. Upholding supersedes the sanction rather than deleting the record.';

revoke all on function public.decide_disciplinary_appeal(uuid, text, text) from public, anon;
grant execute on function public.decide_disciplinary_appeal(uuid, text, text) to authenticated;

-- Group HR administrators hear appeals alongside the director; company HR
-- deliberately does not, so an appeal is never decided by the office that
-- imposed the sanction.
select app.grant_role_permissions('group_hr_admin', array['discipline.appeal']);
