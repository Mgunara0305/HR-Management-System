-- =============================================================================
-- Phase 6 / Migration 61: an employee can acknowledge the PPE issued to them
-- =============================================================================
--
-- `ppe_issues_write` admits only `safety.manage` and `safety.investigate`, so
-- an employee confirming receipt of their own gloves updated zero rows. The
-- application layer had to detect the empty result and explain that the action
-- had not worked — a control surface that exists and does nothing.
--
-- Acknowledgement is the employee's own act and the record of it matters: it
-- is the evidence that the equipment was actually handed over. This function
-- lets them record it, and only that: they cannot change what was issued, when,
-- or its condition.

create or replace function public.acknowledge_ppe_issue(p_issue uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_issue public.ppe_issues;
  v_at    timestamptz := now();
begin
  select * into v_issue from public.ppe_issues where id = p_issue;
  if not found then
    raise exception 'PPE issue not found' using errcode = '22000';
  end if;

  if not app.is_own_employee(v_issue.employee_id) then
    raise exception 'You can only acknowledge equipment issued to you'
      using errcode = '42501';
  end if;

  if v_issue.status <> 'issued' then
    raise exception 'This equipment is recorded as % and cannot be acknowledged.',
      v_issue.status using errcode = '22000';
  end if;

  if v_issue.employee_acknowledged_at is not null then
    return v_issue.employee_acknowledged_at;   -- already done; not an error
  end if;

  update public.ppe_issues
     set employee_acknowledged_at = v_at
   where id = p_issue;

  perform app.write_audit(
    'acknowledge', 'ppe_issue', p_issue, v_issue.company_id, null,
    jsonb_build_object('acknowledged_at', v_at),
    'Employee confirmed receipt of issued equipment');

  return v_at;
end;
$$;

comment on function public.acknowledge_ppe_issue(uuid) is
  'Lets an employee confirm receipt of equipment issued to them, and nothing else about the issue.';

revoke all on function public.acknowledge_ppe_issue(uuid) from public, anon;
grant execute on function public.acknowledge_ppe_issue(uuid) to authenticated;
