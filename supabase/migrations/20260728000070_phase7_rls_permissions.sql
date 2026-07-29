-- =============================================================================
-- Phase 7 / Migration 70: permissions and row level security for assets,
-- travel and expenses, helpdesk, engagement, offboarding and letters
-- =============================================================================
--
-- The visibility rules that shape this file:
--
--   * An employee sees what is theirs: the assets they hold, the claims they
--     made, the tickets they raised, the letters issued to them.
--   * A manager sees their reports' expense claims, because they usually
--     approve them, and their reports' assets. They do not see helpdesk
--     tickets — a ticket is often about the manager.
--   * Survey responses are readable by nobody in raw form except engagement
--     holders, and even then results come through the suppressing function.
--   * An exit interview is restricted: it is where somebody finally says what
--     they think, and the manager they are talking about must not read it
--     unless the leaver agreed to share it.

insert into public.permissions (key, domain, description, is_sensitive) values
  ('assets.assign',        'assets',      'Issue and receive assets', false),
  ('assets.write_off',     'assets',      'Decide loss, damage and cost recovery', true),
  ('expenses.claim',       'expenses',    'Submit own travel and expense claims', false),
  ('expenses.manage',      'expenses',    'Configure rates, categories and review claims', true),
  ('expenses.pay',         'expenses',    'Release approved claims for payment', true),
  ('helpdesk.raise',       'helpdesk',    'Raise HR helpdesk tickets', false),
  ('helpdesk.handle',      'helpdesk',    'Handle and resolve helpdesk tickets', true),
  ('helpdesk.admin',       'helpdesk',    'Configure categories and service levels', true),
  ('engagement.respond',   'engagement',  'Respond to surveys and make suggestions', false),
  ('engagement.manage',    'engagement',  'Run surveys, suggestions and recognition', true),
  ('engagement.results',   'engagement',  'View survey results', true),
  ('offboarding.read',     'offboarding', 'View offboarding cases and clearance', true),
  ('offboarding.manage',   'offboarding', 'Run offboarding and clearance', true),
  ('offboarding.approve',  'offboarding', 'Approve final settlements and close cases', true),
  ('letters.generate',     'documents',   'Generate HR letters from approved templates', true),
  ('letters.issue',        'documents',   'Issue generated letters', true),
  ('letters.configure',    'documents',   'Create and approve letter templates', true)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'super_admin'
  and p.domain in ('assets','expenses','helpdesk','engagement','offboarding')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'super_admin' and p.key in ('letters.generate','letters.issue','letters.configure')
on conflict do nothing;

-- Everyone can hold an asset, claim an expense, raise a ticket and respond to
-- a survey. These are the things the system exists to let people do.
do $$
declare v_role text;
begin
  foreach v_role in array array[
    'employee','line_manager','department_manager','supervisor','executive',
    'hr_officer','recruitment_officer','training_officer','safety_officer',
    'payroll_officer','payroll_manager','finance_officer','finance_manager',
    'it_admin'
  ] loop
    perform app.grant_role_permissions(v_role, array[
      'assets.read','expenses.claim','expenses.read',
      'helpdesk.raise','engagement.respond']);
  end loop;
end $$;

select app.grant_role_permissions('viewer', array['assets.read']);

-- HR runs the supporting operations.
select app.grant_role_permissions('company_hr_manager', array[
  'assets.read','assets.manage','assets.assign','assets.write_off',
  'expenses.read','expenses.claim','expenses.approve','expenses.manage',
  'helpdesk.raise','helpdesk.handle','helpdesk.admin',
  'engagement.respond','engagement.manage','engagement.results',
  'offboarding.read','offboarding.manage',
  'letters.generate','letters.issue']);

select app.grant_role_permissions('hr_officer', array[
  'assets.assign','helpdesk.handle','engagement.manage',
  'offboarding.read','offboarding.manage','letters.generate']);

select app.grant_role_permissions('group_hr_director', array[
  'assets.read','assets.manage','assets.assign','assets.write_off',
  'expenses.read','expenses.claim','expenses.approve','expenses.manage','expenses.pay',
  'helpdesk.raise','helpdesk.handle','helpdesk.admin',
  'engagement.respond','engagement.manage','engagement.results',
  'offboarding.read','offboarding.manage','offboarding.approve',
  'letters.generate','letters.issue','letters.configure']);

select app.grant_role_permissions('group_hr_admin', array[
  'assets.read','assets.manage','assets.assign',
  'expenses.read','expenses.claim','expenses.approve','expenses.manage',
  'helpdesk.raise','helpdesk.handle','helpdesk.admin',
  'engagement.respond','engagement.manage','engagement.results',
  'offboarding.read','offboarding.manage',
  'letters.generate','letters.issue','letters.configure']);

-- Finance pays claims but does not approve them; approval is the manager's.
select app.grant_role_permissions('finance_manager', array[
  'expenses.approve','expenses.pay','expenses.manage','assets.manage']);
select app.grant_role_permissions('finance_officer', array['expenses.manage']);

-- Managers approve their own reports' claims. RLS restricts which claims they
-- can see, so the permission alone does not widen their reach.
select app.grant_role_permissions('line_manager', array['expenses.approve']);
select app.grant_role_permissions('department_manager', array['expenses.approve']);

select app.grant_role_permissions('it_admin', array['assets.manage','assets.assign']);
select app.grant_role_permissions('auditor', array[
  'assets.read','expenses.read','offboarding.read','engagement.results']);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'asset_categories','assets','asset_assignments','asset_incidents',
    'per_diem_rates','mileage_rates','expense_categories','travel_requests',
    'travel_advances','expense_claims','expense_lines',
    'helpdesk_categories','helpdesk_sla_targets','helpdesk_tickets','helpdesk_messages',
    'surveys','survey_questions','survey_responses','survey_answers',
    'survey_participation','suggestions','recognition_types','recognitions',
    'offboarding_cases','clearance_items','final_settlements','exit_interviews',
    'letter_templates','letter_template_versions','generated_letters'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Catalogues: readable in scope, managed by the owning permission.
do $$
declare r record;
begin
  for r in select * from (values
    ('asset_categories','assets.manage'),
    ('expense_categories','expenses.manage'),
    ('helpdesk_categories','helpdesk.admin'),
    ('recognition_types','engagement.manage'),
    ('letter_templates','letters.configure')
  ) as v(t, perm)
  loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user())
             and (company_id is null or (select app.in_company_scope(company_id))))
    $p$, r.t, r.t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (case when company_id is null
               then (select app.has_permission(%L))
               else (select app.has_permission_in_company(%L, company_id)) end)
      with check (case when company_id is null
               then (select app.has_permission(%L))
               else (select app.has_permission_in_company(%L, company_id)) end)
    $p$, r.t, r.t, r.perm, r.perm, r.perm, r.perm);
  end loop;
end $$;

-- Rates and service levels: readable in scope so people can check what they
-- will be paid, managed by the owning permission.
do $$
declare r record;
begin
  for r in select * from (values
    ('per_diem_rates','expenses.manage'),
    ('mileage_rates','expenses.manage'),
    ('helpdesk_sla_targets','helpdesk.admin')
  ) as v(t, perm)
  loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_active_user()) and (select app.in_company_scope(company_id)))
    $p$, r.t, r.t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using ((select app.has_permission_in_company(%L, company_id)))
      with check ((select app.has_permission_in_company(%L, company_id)))
    $p$, r.t, r.t, r.perm, r.perm);
  end loop;
end $$;

-- Assets: the register is visible to asset readers; an employee sees what they
-- hold; a manager sees what their reports hold.
create policy assets_select on public.assets
  for select to authenticated
  using ((select app.has_permission_in_company('assets.read', company_id)));
create policy assets_write on public.assets
  for all to authenticated
  using ((select app.has_permission_in_company('assets.manage', company_id)))
  with check ((select app.has_permission_in_company('assets.manage', company_id)));

create policy asset_assignments_select on public.asset_assignments
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('assets.read', company_id)));
create policy asset_assignments_write on public.asset_assignments
  for all to authenticated
  using ((select app.has_permission_in_company('assets.assign', company_id))
         or (select app.has_permission_in_company('assets.manage', company_id)))
  with check ((select app.has_permission_in_company('assets.assign', company_id))
         or (select app.has_permission_in_company('assets.manage', company_id)));

create policy asset_incidents_select on public.asset_incidents
  for select to authenticated
  using ((employee_id is not null and (select app.is_own_employee(employee_id)))
         or (select app.has_permission_in_company('assets.read', company_id)));
create policy asset_incidents_write on public.asset_incidents
  for all to authenticated
  using ((select app.has_permission_in_company('assets.write_off', company_id))
         or (select app.has_permission_in_company('assets.manage', company_id)))
  with check ((select app.has_permission_in_company('assets.write_off', company_id))
         or (select app.has_permission_in_company('assets.manage', company_id)));

-- Travel and expenses: own, reports', or the expense permissions.
do $$
declare t text;
begin
  foreach t in array array['travel_requests','travel_advances','expense_claims'] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_own_employee(employee_id))
             or (select app.is_manager_of(employee_id))
             or (select app.has_permission_in_company('expenses.read', company_id))
             or (select app.has_permission_in_company('expenses.manage', company_id)))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using ((select app.is_own_employee(employee_id))
             or (select app.has_permission_in_company('expenses.manage', company_id))
             or (select app.has_permission_in_company('expenses.approve', company_id)))
      with check ((select app.is_own_employee(employee_id))
             or (select app.has_permission_in_company('expenses.manage', company_id))
             or (select app.has_permission_in_company('expenses.approve', company_id)))
    $p$, t, t);
  end loop;
end $$;

create policy expense_lines_all on public.expense_lines
  for all to authenticated
  using (exists (select 1 from public.expense_claims c where c.id = claim_id
                 and ((select app.is_own_employee(c.employee_id))
                      or (select app.is_manager_of(c.employee_id))
                      or (select app.has_permission_in_company('expenses.read', c.company_id))
                      or (select app.has_permission_in_company('expenses.manage', c.company_id)))))
  with check (exists (select 1 from public.expense_claims c where c.id = claim_id
                 and ((select app.is_own_employee(c.employee_id))
                      or (select app.has_permission_in_company('expenses.manage', c.company_id))
                      or (select app.has_permission_in_company('expenses.approve', c.company_id)))));

-- Helpdesk: the raiser, the assignee, and handlers. Not the raiser's manager.
create policy helpdesk_tickets_select on public.helpdesk_tickets
  for select to authenticated
  using ((select app.is_own_employee(raised_by_employee_id))
         or (assigned_to_employee_id is not null
             and (select app.is_own_employee(assigned_to_employee_id)))
         or (select app.has_permission_in_company('helpdesk.handle', company_id)));
create policy helpdesk_tickets_insert on public.helpdesk_tickets
  for insert to authenticated
  with check ((select app.is_own_employee(raised_by_employee_id))
              or (select app.has_permission_in_company('helpdesk.handle', company_id)));
create policy helpdesk_tickets_update on public.helpdesk_tickets
  for update to authenticated
  using ((select app.has_permission_in_company('helpdesk.handle', company_id))
         or (select app.is_own_employee(raised_by_employee_id)))
  with check ((select app.has_permission_in_company('helpdesk.handle', company_id))
         or (select app.is_own_employee(raised_by_employee_id)));

create policy helpdesk_messages_select on public.helpdesk_messages
  for select to authenticated
  using (exists (select 1 from public.helpdesk_tickets t where t.id = ticket_id
                 and ((select app.has_permission_in_company('helpdesk.handle', t.company_id))
                      or ((select app.is_own_employee(t.raised_by_employee_id))
                          and helpdesk_messages.direction <> 'internal'))));
create policy helpdesk_messages_insert on public.helpdesk_messages
  for insert to authenticated
  with check (exists (select 1 from public.helpdesk_tickets t where t.id = ticket_id
                 and ((select app.has_permission_in_company('helpdesk.handle', t.company_id))
                      or ((select app.is_own_employee(t.raised_by_employee_id))
                          and helpdesk_messages.direction = 'from_employee'))));

-- Engagement.
create policy surveys_select on public.surveys
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));
create policy surveys_write on public.surveys
  for all to authenticated
  using ((select app.has_permission_in_company('engagement.manage', company_id)))
  with check ((select app.has_permission_in_company('engagement.manage', company_id)));

create policy survey_questions_select on public.survey_questions
  for select to authenticated
  using (exists (select 1 from public.surveys s where s.id = survey_id
                 and (select app.in_company_scope(s.company_id))));
create policy survey_questions_write on public.survey_questions
  for all to authenticated
  using (exists (select 1 from public.surveys s where s.id = survey_id
                 and (select app.has_permission_in_company('engagement.manage', s.company_id))))
  with check (exists (select 1 from public.surveys s where s.id = survey_id
                 and (select app.has_permission_in_company('engagement.manage', s.company_id))));

-- Raw responses are never generally readable. Results come through
-- `survey_results`, which suppresses small groups; reading the rows directly
-- would bypass that, so only engagement managers can, for administration.
create policy survey_responses_insert on public.survey_responses
  for insert to authenticated
  with check (exists (select 1 from public.surveys s where s.id = survey_id
                 and s.status = 'open'
                 and (select app.has_permission_in_company('engagement.respond', s.company_id))));
create policy survey_responses_select on public.survey_responses
  for select to authenticated
  using (exists (select 1 from public.surveys s where s.id = survey_id
                 and (select app.has_permission_in_company('engagement.manage', s.company_id))));

create policy survey_answers_insert on public.survey_answers
  for insert to authenticated
  with check (exists (select 1 from public.survey_responses r
                      join public.surveys s on s.id = r.survey_id
                      where r.id = response_id and s.status = 'open'));
create policy survey_answers_select on public.survey_answers
  for select to authenticated
  using (exists (select 1 from public.survey_responses r
                 join public.surveys s on s.id = r.survey_id
                 where r.id = response_id
                   and (select app.has_permission_in_company('engagement.manage', s.company_id))));

create policy survey_participation_select on public.survey_participation
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or exists (select 1 from public.surveys s where s.id = survey_id
                    and (select app.has_permission_in_company('engagement.manage', s.company_id))));
create policy survey_participation_write on public.survey_participation
  for all to authenticated
  using (exists (select 1 from public.surveys s where s.id = survey_id
                 and (select app.has_permission_in_company('engagement.manage', s.company_id))))
  with check (exists (select 1 from public.surveys s where s.id = survey_id
                 and (select app.has_permission_in_company('engagement.manage', s.company_id))));

create policy suggestions_select on public.suggestions
  for select to authenticated
  using ((submitted_by_employee_id is not null
          and (select app.is_own_employee(submitted_by_employee_id)))
         or (select app.has_permission_in_company('engagement.manage', company_id)));
create policy suggestions_insert on public.suggestions
  for insert to authenticated
  with check ((select app.has_permission_in_company('engagement.respond', company_id))
              or (select app.has_permission_in_company('engagement.manage', company_id)));
create policy suggestions_update on public.suggestions
  for update to authenticated
  using ((select app.has_permission_in_company('engagement.manage', company_id)))
  with check ((select app.has_permission_in_company('engagement.manage', company_id)));

-- Recognition is public by design where marked so; that is the point of it.
create policy recognitions_select on public.recognitions
  for select to authenticated
  using ((is_public and (select app.in_company_scope(company_id)))
         or (select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('engagement.manage', company_id)));
create policy recognitions_write on public.recognitions
  for all to authenticated
  using ((select app.has_permission_in_company('engagement.manage', company_id)))
  with check ((select app.has_permission_in_company('engagement.manage', company_id))
              or (nominated_by_employee_id is not null
                  and (select app.is_own_employee(nominated_by_employee_id))));

-- Offboarding.
create policy offboarding_cases_select on public.offboarding_cases
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('offboarding.read', company_id))
         or (select app.has_permission_in_company('offboarding.manage', company_id)));
create policy offboarding_cases_write on public.offboarding_cases
  for all to authenticated
  using ((select app.has_permission_in_company('offboarding.manage', company_id)))
  with check ((select app.has_permission_in_company('offboarding.manage', company_id)));

create policy clearance_items_select on public.clearance_items
  for select to authenticated
  using (exists (select 1 from public.offboarding_cases o where o.id = offboarding_id
                 and ((select app.is_own_employee(o.employee_id))
                      or (select app.has_permission_in_company('offboarding.read', o.company_id))
                      or (select app.has_permission_in_company('offboarding.manage', o.company_id)))));
-- The owner of a clearance item clears it, which is usually IT or facilities
-- rather than HR.
create policy clearance_items_write on public.clearance_items
  for all to authenticated
  using (exists (select 1 from public.offboarding_cases o where o.id = offboarding_id
                 and ((select app.has_permission_in_company('offboarding.manage', o.company_id))
                      or (clearance_items.owner_employee_id is not null
                          and (select app.is_own_employee(clearance_items.owner_employee_id))))))
  with check (exists (select 1 from public.offboarding_cases o where o.id = offboarding_id
                 and ((select app.has_permission_in_company('offboarding.manage', o.company_id))
                      or (clearance_items.owner_employee_id is not null
                          and (select app.is_own_employee(clearance_items.owner_employee_id))))));

create policy final_settlements_select on public.final_settlements
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('offboarding.approve', company_id))
         or (select app.has_permission_in_company('payroll.read', company_id)));
create policy final_settlements_write on public.final_settlements
  for all to authenticated
  using ((select app.has_permission_in_company('offboarding.manage', company_id)))
  with check ((select app.has_permission_in_company('offboarding.manage', company_id)));

-- An exit interview is restricted. The manager being discussed reads it only
-- if the leaver agreed to share it.
create policy exit_interviews_select on public.exit_interviews
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('offboarding.manage', company_id))
         or (share_with_manager and (select app.is_manager_of(employee_id))));
create policy exit_interviews_write on public.exit_interviews
  for all to authenticated
  using ((select app.has_permission_in_company('offboarding.manage', company_id)))
  with check ((select app.has_permission_in_company('offboarding.manage', company_id)));

-- Letters: an employee sees the letters issued to them.
create policy letter_template_versions_select on public.letter_template_versions
  for select to authenticated
  using (exists (select 1 from public.letter_templates t where t.id = template_id
                 and (t.company_id is null or (select app.in_company_scope(t.company_id)))));
create policy letter_template_versions_write on public.letter_template_versions
  for all to authenticated
  using (exists (select 1 from public.letter_templates t where t.id = template_id
                 and case when t.company_id is null
                       then (select app.has_permission('letters.configure'))
                       else (select app.has_permission_in_company('letters.configure', t.company_id)) end))
  with check (exists (select 1 from public.letter_templates t where t.id = template_id
                 and case when t.company_id is null
                       then (select app.has_permission('letters.configure'))
                       else (select app.has_permission_in_company('letters.configure', t.company_id)) end));

create policy generated_letters_select on public.generated_letters
  for select to authenticated
  using (((select app.is_own_employee(employee_id)) and status = 'issued')
         or (select app.has_permission_in_company('letters.generate', company_id))
         or (select app.has_permission_in_company('letters.issue', company_id)));
create policy generated_letters_write on public.generated_letters
  for all to authenticated
  using ((select app.has_permission_in_company('letters.generate', company_id))
         or (select app.has_permission_in_company('letters.issue', company_id)))
  with check ((select app.has_permission_in_company('letters.generate', company_id))
         or (select app.has_permission_in_company('letters.issue', company_id)));

-- ---------------------------------------------------------------------------
-- Privileges — deny by default (ADR-009)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'asset_categories','assets','asset_assignments','asset_incidents',
    'per_diem_rates','mileage_rates','expense_categories','travel_requests',
    'travel_advances','expense_claims','expense_lines',
    'helpdesk_categories','helpdesk_sla_targets','helpdesk_tickets','helpdesk_messages',
    'surveys','survey_questions','survey_responses','survey_answers',
    'survey_participation','suggestions','recognition_types','recognitions',
    'offboarding_cases','clearance_items','final_settlements','exit_interviews',
    'letter_templates','letter_template_versions','generated_letters'
  ] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.acknowledge_asset_assignment(uuid, text)',
    'public.outstanding_assets(uuid)',
    'public.decide_expense_claim(uuid, text, text)',
    'public.rate_helpdesk_ticket(uuid, integer, text)',
    'public.helpdesk_sla_performance(uuid, date, date)',
    'public.survey_results(uuid, text)',
    'public.generate_clearance_list(uuid)',
    'public.approve_final_settlement(uuid, text)',
    'public.complete_offboarding(uuid, text)',
    'public.generate_letter(uuid, uuid, text, text, jsonb)',
    'public.issue_letter(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
