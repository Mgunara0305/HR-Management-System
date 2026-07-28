-- =============================================================================
-- Phase 5 / Migration 46: the self-decision guard applies to approval only
-- =============================================================================
--
-- `decide_workforce_request` refused any decision by the person who raised the
-- request. The control that matters is that nobody grants themselves headcount;
-- withdrawing your own request by rejecting it is harmless, and refusing it
-- forced a second person into a decision with no consequence for anyone.

create or replace function public.decide_workforce_request(
  p_request uuid,
  p_action  text,           -- 'approve' | 'reject'
  p_note    text default null
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_req public.workforce_requests;
  v_new text;
begin
  select * into v_req from public.workforce_requests where id = p_request;
  if not found then
    raise exception 'Workforce request not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('recruitment.approve', v_req.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_req.status <> 'submitted' then
    raise exception 'Only a submitted request can be decided (this one is %).',
      v_req.status using errcode = '22000';
  end if;

  if p_action = 'approve' then
    -- The person who asked for the headcount cannot grant it.
    if v_req.requested_by is not null and v_req.requested_by = auth.uid() then
      raise exception 'The person who raised a workforce request cannot approve it'
        using errcode = '42501';
    end if;
    v_new := 'approved';

  elsif p_action = 'reject' then
    if coalesce(length(trim(p_note)), 0) < 5 then
      raise exception 'A rejection must record a reason' using errcode = '22000';
    end if;
    v_new := 'rejected';

  else
    raise exception 'Unknown action %', p_action using errcode = '22000';
  end if;

  update public.workforce_requests
     set status = v_new,
         decided_by = auth.uid(),
         decided_at = now(),
         decision_note = p_note
   where id = p_request;

  perform app.write_audit(
    p_action, 'workforce_request', p_request, v_req.company_id,
    jsonb_build_object('status', v_req.status),
    jsonb_build_object('status', v_new, 'headcount', v_req.headcount,
                       'job_title', v_req.job_title),
    p_note);

  return v_new;
end;
$$;

comment on function public.decide_workforce_request(uuid, text, text) is
  'Approves or rejects a workforce request. Nobody may approve headcount they requested themselves; rejecting your own request is allowed.';

revoke all on function public.decide_workforce_request(uuid, text, text) from public, anon;
grant execute on function public.decide_workforce_request(uuid, text, text) to authenticated;
