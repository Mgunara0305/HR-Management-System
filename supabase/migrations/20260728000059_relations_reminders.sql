-- =============================================================================
-- Phase 6 / Migration 59: retaliation checks, policy reviews and outstanding
-- acknowledgements are chased
-- =============================================================================
--
-- Three dates were being recorded and never acted on:
--
--   * `whistleblowing_reports.retaliation_check_due` — the single most
--     important follow-up a speak-up scheme has. A scheme that takes the
--     report and never checks what happened to the reporter afterwards offers
--     protection on paper only.
--   * `policies.review_cycle_months` — a policy nobody revisits drifts out of
--     date and is then cited in disciplinary cases.
--   * `policy_versions.acknowledgement_due_days` — an acknowledgement that is
--     never chased is not evidence of anything.

create or replace function public.run_relations_reminders()
returns jsonb
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_retaliation int := 0;
  v_policy_review int := 0;
  v_ack int := 0;
  r record;
begin
  -- ---------------------------------------------------------------------
  -- Retaliation checks falling due, to whoever handles whistleblowing.
  -- The notification deliberately carries no detail about the report beyond
  -- its reference: it goes to several people, and the concern itself is not
  -- what they need in order to be reminded.
  -- ---------------------------------------------------------------------
  for r in
    select w.id, w.reference, w.company_id, w.retaliation_check_due
    from public.whistleblowing_reports w
    where w.retaliation_check_due is not null
      and w.retaliation_check_due <= current_date
      and w.status not in ('closed')
  loop
    insert into public.notifications
      (user_id, company_id, type, title, body, priority, entity_type, entity_id,
       action_path, logical_key)
    select ur.user_id, r.company_id, 'whistleblowing.retaliation_check',
           'Retaliation check due: ' || r.reference,
           'Confirm that nobody involved in this report has been treated badly for raising it.',
           'high', 'whistleblowing_report', r.id,
           '/relations/whistleblowing/' || r.id,
           'wb.retaliation:' || r.id::text || ':' || r.retaliation_check_due::text
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions pm on pm.id = rp.permission_id
    where pm.key = 'whistleblowing.handle'
      and (ur.company_id = r.company_id or ur.company_id is null)
    on conflict do nothing;

    v_retaliation := v_retaliation + 1;
  end loop;

  -- ---------------------------------------------------------------------
  -- Policies due for review
  -- ---------------------------------------------------------------------
  for r in
    select p.id, p.title, p.company_id, e.profile_id,
           v.effective_from + (p.review_cycle_months || ' months')::interval as due
    from public.policies p
    join public.policy_versions v
      on v.policy_id = p.id and v.status = 'published'
    left join public.employees e on e.id = p.owner_employee_id
    where p.review_cycle_months is not null
      and not p.is_archived
      and v.effective_from + (p.review_cycle_months || ' months')::interval
          <= current_date + 30
      and e.profile_id is not null
  loop
    perform app.notify_user(
      r.profile_id, 'policy.review_due',
      'Policy due for review: ' || r.title,
      'This policy reaches its review date on '
        || to_char(r.due, 'DD Mon YYYY') || '.',
      r.company_id, 'policy', r.id, '/policies', 'normal',
      'policy.review:' || r.id::text || ':' || to_char(r.due, 'YYYY-MM-DD'));
    v_policy_review := v_policy_review + 1;
  end loop;

  -- ---------------------------------------------------------------------
  -- Acknowledgements now overdue
  -- ---------------------------------------------------------------------
  for r in
    select e.id as employee_id, e.profile_id, e.company_id,
           o.version_id, o.policy_title, o.due_on
    from public.employees e
    cross join lateral public.outstanding_policy_acknowledgements(e.id) o
    where e.record_status = 'active'
      and e.employment_status not in ('terminated','retired','deceased')
      and e.profile_id is not null
      and o.is_overdue
  loop
    perform app.notify_user(
      r.profile_id, 'policy.acknowledgement.overdue',
      'Still to acknowledge: ' || r.policy_title,
      'This was due on ' || to_char(r.due_on, 'DD Mon YYYY') || '.',
      r.company_id, 'policy_version', r.version_id,
      '/my/policies', 'high',
      'policy.ack.overdue:' || r.version_id::text || ':' || r.employee_id::text
        || ':' || to_char(date_trunc('month', current_date), 'YYYY-MM'));
    v_ack := v_ack + 1;
  end loop;

  return jsonb_build_object(
    'retaliation_checks', v_retaliation,
    'policy_reviews', v_policy_review,
    'acknowledgements_chased', v_ack);
end;
$$;

comment on function public.run_relations_reminders() is
  'Chases whistleblowing retaliation checks, policies due for review, and overdue policy acknowledgements. The acknowledgement reminder repeats monthly rather than daily.';

revoke all on function public.run_relations_reminders() from public, anon, authenticated;

-- Give the seeded reports a retaliation check date so the scheme has one by
-- default rather than only when someone remembers to set it.
create or replace function app.default_retaliation_check()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.retaliation_check_due is null then
    -- Far enough out that any consequence would have shown, close enough that
    -- it is still worth asking.
    new.retaliation_check_due := new.received_on + 90;
  end if;
  return new;
end;
$$;

create trigger trg_whistleblowing_retaliation_default
  before insert on public.whistleblowing_reports
  for each row execute function app.default_retaliation_check();
