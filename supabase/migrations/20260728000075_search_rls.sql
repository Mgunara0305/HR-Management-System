-- =============================================================================
-- Phase 8 / Migration 75: permission-filtered global search (SRCH-001), plus
-- row level security for the metric, report and AI tables
-- =============================================================================
--
-- Search is the easiest place in a system like this to leak. A result list
-- that says "3 results in Disciplinary" without showing them has already told
-- the searcher that a disciplinary case mentioning that name exists.
--
-- So search is `security invoker` and queries the same tables through the same
-- policies as every other read. A record the searcher cannot open does not
-- appear, is not counted, and does not contribute to a total. There is no
-- separate search index to fall out of step with the policies.

create or replace function public.global_search(
  p_query text,
  p_limit integer default 20
)
returns table (
  entity_type text,
  entity_id   uuid,
  title       text,
  subtitle    text,
  context     text,
  href        text,
  relevance   integer
)
language sql
stable
security invoker
as $$
  with q as (select nullif(trim(p_query), '') as term)
  -- Employees
  select 'employee'::text, e.id,
         trim(e.first_name || ' ' || e.surname),
         coalesce(e.employee_number, 'No employee number'),
         coalesce((select c.name from public.companies c where c.id = e.company_id), ''),
         '/employees/' || e.id,
         case when e.employee_number ilike (select term from q) then 100 else 60 end
  from public.employees e, q
  where q.term is not null
    and e.record_status <> 'archived'
    and (e.first_name || ' ' || e.surname || ' ' || coalesce(e.employee_number, ''))
        ilike '%' || q.term || '%'

  union all
  -- Policies
  select 'policy', p.id, p.title, p.code,
         'Policy', '/policies', 50
  from public.policies p, q
  where q.term is not null and not p.is_archived
    and (p.title ilike '%' || q.term || '%' or p.code ilike '%' || q.term || '%')

  union all
  -- Vacancies
  select 'vacancy', v.id, v.title, coalesce(v.reference, ''),
         'Recruitment — ' || v.status, '/recruitment/vacancies/' || v.id, 50
  from public.vacancies v, q
  where q.term is not null
    and (v.title ilike '%' || q.term || '%' or v.reference ilike '%' || q.term || '%')

  union all
  -- Assets
  select 'asset', a.id, a.name, a.asset_tag,
         'Asset — ' || a.status, '/assets/' || a.id, 50
  from public.assets a, q
  where q.term is not null
    and (a.name ilike '%' || q.term || '%'
         or a.asset_tag ilike '%' || q.term || '%'
         or a.serial_number ilike '%' || q.term || '%')

  union all
  -- Helpdesk tickets
  select 'ticket', t.id, t.subject, coalesce(t.reference, ''),
         'Helpdesk — ' || t.status, '/helpdesk/' || t.id, 40
  from public.helpdesk_tickets t, q
  where q.term is not null
    and (t.subject ilike '%' || q.term || '%' or t.reference ilike '%' || q.term || '%')

  union all
  -- Training courses
  select 'course', tc.id, tc.title, tc.code,
         'Training', '/training', 40
  from public.training_courses tc, q
  where q.term is not null and not tc.is_archived
    and (tc.title ilike '%' || q.term || '%' or tc.code ilike '%' || q.term || '%')

  union all
  -- Reports the caller may run
  select 'report', r.id, r.name, r.code,
         'Report', '/reports/' || r.code, 30
  from public.report_definitions r, q
  where q.term is not null and not r.is_archived
    and app.has_permission(r.required_permission)
    and (r.name ilike '%' || q.term || '%' or r.description ilike '%' || q.term || '%')

  order by 7 desc, 3
  limit greatest(p_limit, 1);
$$;

comment on function public.global_search(text, integer) is
  'SRCH-001: searches through the same row level security policies as every other read, so a record the searcher cannot open never appears and is never counted. Disciplinary cases, grievances and whistleblowing reports are deliberately absent from the search surface entirely — a result count alone would disclose that a case exists.';

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
insert into public.permissions (key, domain, description, is_sensitive) values
  ('reports.schedule',  'reports', 'Schedule reports for recurring delivery', true),
  ('reports.configure', 'reports', 'Manage the report and metric catalogue', true),
  ('ai.feedback_review','ai',      'Review assistant answers flagged as unsafe or wrong', true)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'super_admin' and p.domain in ('reports','ai')
on conflict do nothing;

-- Everyone may ask the assistant about what they are already allowed to see.
do $$
declare v_role text;
begin
  foreach v_role in array array[
    'employee','viewer','line_manager','department_manager','supervisor',
    'executive','hr_officer','recruitment_officer','training_officer',
    'safety_officer','payroll_officer','payroll_manager','finance_officer',
    'finance_manager','it_admin','company_hr_manager','group_hr_admin',
    'group_hr_director','auditor'
  ] loop
    perform app.grant_role_permissions(v_role, array['ai.query']);
  end loop;
end $$;

select app.grant_role_permissions('group_hr_director',
  array['reports.schedule','reports.configure','ai.feedback_review']);
select app.grant_role_permissions('group_hr_admin',
  array['reports.schedule','reports.configure','ai.feedback_review']);
select app.grant_role_permissions('company_hr_manager', array['reports.schedule']);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'data_categories','metric_definitions','report_definitions',
    'saved_report_views','report_schedules','report_schedule_recipients',
    'report_exports','ai_tools','ai_conversations','ai_messages',
    'ai_tool_calls','ai_feedback','ai_refusal_patterns'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Catalogues are readable by any active user: knowing what a metric means is
-- not sensitive, and hiding definitions would defeat the point of having them.
do $$
declare t text;
begin
  foreach t in array array[
    'data_categories','metric_definitions','report_definitions','ai_tools',
    'ai_refusal_patterns'
  ] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user()))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using ((select app.has_permission('reports.configure')))
      with check ((select app.has_permission('reports.configure')))
    $p$, t, t);
  end loop;
end $$;

-- A saved view belongs to whoever made it, unless they shared it.
create policy saved_report_views_select on public.saved_report_views
  for select to authenticated
  using (owner_user_id = (select auth.uid())
         or (is_shared and company_id is not null
             and (select app.in_company_scope(company_id))));
create policy saved_report_views_write on public.saved_report_views
  for all to authenticated
  using (owner_user_id = (select auth.uid()))
  with check (owner_user_id = (select auth.uid()));

create policy report_schedules_select on public.report_schedules
  for select to authenticated
  using ((select app.has_permission_in_company('reports.schedule', company_id)));
create policy report_schedules_write on public.report_schedules
  for all to authenticated
  using ((select app.has_permission_in_company('reports.schedule', company_id)))
  with check ((select app.has_permission_in_company('reports.schedule', company_id)));

create policy report_schedule_recipients_all on public.report_schedule_recipients
  for all to authenticated
  using (exists (select 1 from public.report_schedules s where s.id = schedule_id
                 and (select app.has_permission_in_company('reports.schedule', s.company_id))))
  with check (exists (select 1 from public.report_schedules s where s.id = schedule_id
                 and (select app.has_permission_in_company('reports.schedule', s.company_id))));

-- An export record is visible to the person who made it and to auditors.
create policy report_exports_select on public.report_exports
  for select to authenticated
  using (exported_by = (select auth.uid())
         or (select app.has_permission('audit.read'))
         or (company_id is not null
             and (select app.has_permission_in_company('reports.configure', company_id))));
create policy report_exports_insert on public.report_exports
  for insert to authenticated
  with check (exported_by = (select auth.uid()));

-- A conversation is the asker's own. Nobody browses somebody else's
-- questions: what a person asks HR is itself revealing.
create policy ai_conversations_select on public.ai_conversations
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy ai_conversations_write on public.ai_conversations
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy ai_messages_select on public.ai_messages
  for select to authenticated
  using (exists (select 1 from public.ai_conversations c
                 where c.id = conversation_id and c.user_id = (select auth.uid())));
create policy ai_messages_insert on public.ai_messages
  for insert to authenticated
  with check (exists (select 1 from public.ai_conversations c
                      where c.id = conversation_id and c.user_id = (select auth.uid())));

create policy ai_tool_calls_select on public.ai_tool_calls
  for select to authenticated
  using (exists (select 1 from public.ai_messages m
                 join public.ai_conversations c on c.id = m.conversation_id
                 where m.id = message_id and c.user_id = (select auth.uid())));
create policy ai_tool_calls_insert on public.ai_tool_calls
  for insert to authenticated
  with check (exists (select 1 from public.ai_messages m
                      join public.ai_conversations c on c.id = m.conversation_id
                      where m.id = message_id and c.user_id = (select auth.uid())));

-- Feedback is the asker's own, but an unsafe rating must reach the people who
-- can act on it.
create policy ai_feedback_select on public.ai_feedback
  for select to authenticated
  using (user_id = (select auth.uid())
         or (select app.has_permission('ai.feedback_review')));
create policy ai_feedback_insert on public.ai_feedback
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'data_categories','metric_definitions','report_definitions',
    'saved_report_views','report_schedules','report_schedule_recipients',
    'report_exports','ai_tools','ai_conversations','ai_messages',
    'ai_tool_calls','ai_feedback','ai_refusal_patterns'
  ] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.describe_metric(text)',
    'public.record_report_export(text, uuid, text, integer, jsonb, text)',
    'public.global_search(text, integer)',
    'public.ai_available_tools()',
    'public.ai_check_request(text)',
    'public.ai_headcount(uuid, date)',
    'public.ai_leave_summary(uuid, date, date)',
    'public.ai_safety_summary(uuid, date, date)',
    'public.ai_training_summary(uuid)',
    'public.ai_my_summary()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
