-- =============================================================================
-- Phase 6 / Migration 57: permissions and row level security for policies,
-- discipline, grievances, whistleblowing and health and safety
-- =============================================================================
--
-- This is the most restrictive phase in the system. The rules that shape it:
--
--   * A disciplinary case is visible to the employee it concerns, the people
--     running it, and HR. **Not to their line manager by default** — a manager
--     is often a party to the case, and inheriting sight of it through the
--     hierarchy is how a process stops being fair.
--   * A grievance is visible to whoever raised it and to HR. The person it is
--     *about* has no access at all, even if they are senior: knowing who
--     complained about you is precisely what deters people from complaining.
--   * Whistleblowing reports are visible only to the small group holding
--     `whistleblowing.handle`. Anonymous ones carry nothing to identify a
--     reporter in any case.
--   * Injury records are medical data and sit behind `employees.read_medical`,
--     separately from the incident everyone in safety can read.
--   * Policies are readable by everyone — a rule nobody can read cannot fairly
--     be enforced.

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
insert into public.permissions (key, domain, description, is_sensitive) values
  ('policies.read',          'policies',      'View published policies', false),
  ('policies.manage',        'policies',      'Create, approve and publish policy versions', true),
  ('policies.report',        'policies',      'Report on acknowledgement across the workforce', true),
  ('discipline.investigate', 'discipline',    'Conduct disciplinary investigations', true),
  ('discipline.decide',      'discipline',    'Chair hearings and impose sanctions', true),
  ('discipline.appeal',      'discipline',    'Hear disciplinary appeals', true),
  ('grievances.handle',      'grievances',    'Handle and investigate grievances', true),
  ('whistleblowing.handle',  'grievances',    'Receive and investigate whistleblowing reports', true),
  ('safety.report',          'safety',        'Report incidents and near misses', false),
  ('safety.investigate',     'safety',        'Investigate incidents and close corrective actions', true),
  ('safety.inspect',         'safety',        'Carry out and record safety inspections', false)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'super_admin'
  and p.domain in ('policies','discipline','grievances','safety')
on conflict do nothing;

-- Everyone can read policies and report a safety concern.
select app.grant_role_permissions('employee', array['policies.read','safety.report']);
select app.grant_role_permissions('viewer', array['policies.read']);
select app.grant_role_permissions('line_manager',
  array['policies.read','safety.report','safety.inspect']);
select app.grant_role_permissions('department_manager',
  array['policies.read','safety.report','safety.inspect']);
select app.grant_role_permissions('supervisor',
  array['policies.read','safety.report','safety.inspect']);
select app.grant_role_permissions('executive', array['policies.read','safety.report']);
select app.grant_role_permissions('recruitment_officer', array['policies.read','safety.report']);
select app.grant_role_permissions('training_officer', array['policies.read','safety.report']);
select app.grant_role_permissions('payroll_manager', array['policies.read','safety.report']);
select app.grant_role_permissions('payroll_officer', array['policies.read','safety.report']);
select app.grant_role_permissions('finance_manager', array['policies.read','safety.report']);
select app.grant_role_permissions('finance_officer', array['policies.read','safety.report']);
select app.grant_role_permissions('it_admin', array['policies.read','safety.report']);

-- HR runs discipline and grievances.
select app.grant_role_permissions('company_hr_manager', array[
  'policies.read','policies.manage','policies.report',
  'discipline.investigate','discipline.decide',
  'grievances.handle','safety.report','safety.investigate']);

select app.grant_role_permissions('hr_officer', array[
  'policies.read','safety.report','discipline.investigate','grievances.handle']);

-- Group HR additionally hears appeals and receives whistleblowing reports —
-- kept above company level so a concern about a company's own management does
-- not land on the desk of the people it concerns.
select app.grant_role_permissions('group_hr_director', array[
  'policies.read','policies.manage','policies.report',
  'discipline.read','discipline.manage','discipline.investigate',
  'discipline.decide','discipline.appeal',
  'grievances.read','grievances.manage','grievances.handle',
  'whistleblowing.handle',
  'safety.read','safety.manage','safety.report','safety.investigate','safety.inspect']);

select app.grant_role_permissions('group_hr_admin', array[
  'policies.read','policies.manage','policies.report',
  'discipline.read','discipline.investigate','discipline.decide',
  'grievances.read','grievances.handle','whistleblowing.handle',
  'safety.read','safety.report','safety.investigate']);

-- The safety officer runs HSE and nothing else.
select app.grant_role_permissions('safety_officer', array[
  'policies.read','safety.report','safety.investigate','safety.inspect']);

select app.grant_role_permissions('auditor', array[
  'policies.read','discipline.read','grievances.read','safety.read']);

-- ---------------------------------------------------------------------------
-- Helper: is the caller a party to this disciplinary case?
-- ---------------------------------------------------------------------------
create or replace function app.is_case_party(p_case uuid)
returns boolean
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select exists (
    select 1 from public.disciplinary_cases c
    where c.id = p_case
      and (
        app.is_own_employee(c.employee_id)
        or (c.investigator_employee_id is not null
            and app.is_own_employee(c.investigator_employee_id))
        or (c.chair_employee_id is not null
            and app.is_own_employee(c.chair_employee_id))
        or (c.hr_adviser_employee_id is not null
            and app.is_own_employee(c.hr_adviser_employee_id))
        or app.has_permission_in_company('discipline.read', c.company_id)
        or app.has_permission_in_company('discipline.manage', c.company_id)
      )
  );
$$;

comment on function app.is_case_party(uuid) is
  'True for the employee concerned, the people running the case, and discipline permission holders. Deliberately excludes the line manager, who may be a party to it.';

-- ---------------------------------------------------------------------------
-- Enable RLS
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'policies','policy_versions','policy_audiences','policy_acknowledgements',
    'disciplinary_cases','disciplinary_allegations','disciplinary_investigations',
    'investigation_evidence','disciplinary_hearings','sanction_types',
    'disciplinary_sanctions','disciplinary_appeals',
    'grievances','grievance_meetings','grievance_actions',
    'whistleblowing_reports','whistleblowing_messages','whistleblowing_investigations',
    'hse_incidents','hse_incident_people','hse_injuries','hse_investigations',
    'hse_actions','ppe_types','ppe_issues','hse_inspections',
    'hse_inspection_findings','return_to_work'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Policies: readable by everyone in scope, managed by policy holders
-- ---------------------------------------------------------------------------
create policy policies_select on public.policies
  for select to authenticated
  using ((select app.is_active_user())
         and (company_id is null or (select app.in_company_scope(company_id))));
create policy policies_write on public.policies
  for all to authenticated
  using (case when company_id is null
           then (select app.has_permission('policies.manage'))
           else (select app.has_permission_in_company('policies.manage', company_id)) end)
  with check (case when company_id is null
           then (select app.has_permission('policies.manage'))
           else (select app.has_permission_in_company('policies.manage', company_id)) end);

-- A draft is not yet a rule; only published versions are generally readable.
create policy policy_versions_select on public.policy_versions
  for select to authenticated
  using (exists (select 1 from public.policies p where p.id = policy_id
                 and (p.company_id is null or (select app.in_company_scope(p.company_id)))
                 and (status in ('published','superseded')
                      or case when p.company_id is null
                           then (select app.has_permission('policies.manage'))
                           else (select app.has_permission_in_company('policies.manage', p.company_id)) end)));
create policy policy_versions_write on public.policy_versions
  for all to authenticated
  using (exists (select 1 from public.policies p where p.id = policy_id
                 and case when p.company_id is null
                       then (select app.has_permission('policies.manage'))
                       else (select app.has_permission_in_company('policies.manage', p.company_id)) end))
  with check (exists (select 1 from public.policies p where p.id = policy_id
                 and case when p.company_id is null
                       then (select app.has_permission('policies.manage'))
                       else (select app.has_permission_in_company('policies.manage', p.company_id)) end));

create policy policy_audiences_all on public.policy_audiences
  for all to authenticated
  using (exists (select 1 from public.policy_versions v
                 join public.policies p on p.id = v.policy_id
                 where v.id = version_id
                   and (p.company_id is null or (select app.in_company_scope(p.company_id)))))
  with check (exists (select 1 from public.policy_versions v
                 join public.policies p on p.id = v.policy_id
                 where v.id = version_id
                   and case when p.company_id is null
                         then (select app.has_permission('policies.manage'))
                         else (select app.has_permission_in_company('policies.manage', p.company_id)) end));

-- An employee sees and records their own acknowledgements; policy reporters
-- see them across the workforce.
create policy policy_acknowledgements_select on public.policy_acknowledgements
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('policies.report', company_id))
         or (select app.has_permission_in_company('policies.manage', company_id)));
create policy policy_acknowledgements_insert on public.policy_acknowledgements
  for insert to authenticated
  with check ((select app.is_own_employee(employee_id))
              or (select app.has_permission_in_company('policies.manage', company_id)));

-- ---------------------------------------------------------------------------
-- Discipline
-- ---------------------------------------------------------------------------
create policy disciplinary_cases_select on public.disciplinary_cases
  for select to authenticated
  using ((select app.is_case_party(id)));
create policy disciplinary_cases_write on public.disciplinary_cases
  for all to authenticated
  using ((select app.has_permission_in_company('discipline.manage', company_id))
         or (select app.has_permission_in_company('discipline.investigate', company_id)))
  with check ((select app.has_permission_in_company('discipline.manage', company_id))
         or (select app.has_permission_in_company('discipline.investigate', company_id)));

do $$
declare t text;
begin
  foreach t in array array[
    'disciplinary_allegations','disciplinary_investigations',
    'disciplinary_hearings','disciplinary_appeals'
  ] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using ((select app.is_case_party(case_id)))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (exists (select 1 from public.disciplinary_cases c where c.id = case_id
                     and ((select app.has_permission_in_company('discipline.manage', c.company_id))
                          or (select app.has_permission_in_company('discipline.investigate', c.company_id))
                          or (select app.has_permission_in_company('discipline.decide', c.company_id)))))
      with check (exists (select 1 from public.disciplinary_cases c where c.id = case_id
                     and ((select app.has_permission_in_company('discipline.manage', c.company_id))
                          or (select app.has_permission_in_company('discipline.investigate', c.company_id))
                          or (select app.has_permission_in_company('discipline.decide', c.company_id)))))
    $p$, t, t);
  end loop;
end $$;

-- Investigation evidence follows its investigation, and confidential witness
-- statements are withheld from the employee themselves.
create policy investigation_evidence_select on public.investigation_evidence
  for select to authenticated
  using (exists (
    select 1 from public.disciplinary_investigations i
    join public.disciplinary_cases c on c.id = i.case_id
    where i.id = investigation_id
      and (
        (select app.has_permission_in_company('discipline.manage', c.company_id))
        or (select app.has_permission_in_company('discipline.investigate', c.company_id))
        or (select app.has_permission_in_company('discipline.decide', c.company_id))
        or ((select app.is_own_employee(c.employee_id)) and not investigation_evidence.is_confidential)
      )));
create policy investigation_evidence_insert on public.investigation_evidence
  for insert to authenticated
  with check (exists (
    select 1 from public.disciplinary_investigations i
    join public.disciplinary_cases c on c.id = i.case_id
    where i.id = investigation_id
      and ((select app.has_permission_in_company('discipline.investigate', c.company_id))
           or (select app.has_permission_in_company('discipline.manage', c.company_id)))));

create policy sanction_types_select on public.sanction_types
  for select to authenticated
  using ((select app.is_active_user())
         and (company_id is null or (select app.in_company_scope(company_id))));
create policy sanction_types_write on public.sanction_types
  for all to authenticated
  using (case when company_id is null
           then (select app.has_permission('discipline.manage'))
           else (select app.has_permission_in_company('discipline.manage', company_id)) end)
  with check (case when company_id is null
           then (select app.has_permission('discipline.manage'))
           else (select app.has_permission_in_company('discipline.manage', company_id)) end);

create policy disciplinary_sanctions_select on public.disciplinary_sanctions
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.has_permission_in_company('discipline.read', company_id))
         or (select app.has_permission_in_company('discipline.manage', company_id))
         or (select app.has_permission_in_company('discipline.decide', company_id)));
create policy disciplinary_sanctions_write on public.disciplinary_sanctions
  for all to authenticated
  using ((select app.has_permission_in_company('discipline.decide', company_id))
         or (select app.has_permission_in_company('discipline.manage', company_id)))
  with check ((select app.has_permission_in_company('discipline.decide', company_id))
         or (select app.has_permission_in_company('discipline.manage', company_id)));

-- ---------------------------------------------------------------------------
-- Grievances — the person a grievance is about has no access to it
-- ---------------------------------------------------------------------------
create policy grievances_select on public.grievances
  for select to authenticated
  using ((select app.is_own_employee(raised_by_employee_id))
         or (handler_employee_id is not null
             and (select app.is_own_employee(handler_employee_id)))
         or (select app.has_permission_in_company('grievances.handle', company_id))
         or (select app.has_permission_in_company('grievances.manage', company_id))
         or (select app.has_permission_in_company('grievances.read', company_id)));
create policy grievances_insert on public.grievances
  for insert to authenticated
  with check ((select app.is_own_employee(raised_by_employee_id))
              or (select app.has_permission_in_company('grievances.handle', company_id)));
create policy grievances_update on public.grievances
  for update to authenticated
  using ((select app.has_permission_in_company('grievances.handle', company_id))
         or (select app.has_permission_in_company('grievances.manage', company_id)))
  with check ((select app.has_permission_in_company('grievances.handle', company_id))
         or (select app.has_permission_in_company('grievances.manage', company_id)));

do $$
declare t text;
begin
  foreach t in array array['grievance_meetings','grievance_actions'] loop
    execute format($p$
      create policy %I_select on public.%I for select to authenticated
      using (exists (select 1 from public.grievances g where g.id = grievance_id
                     and ((select app.is_own_employee(g.raised_by_employee_id))
                          or (select app.has_permission_in_company('grievances.handle', g.company_id))
                          or (select app.has_permission_in_company('grievances.manage', g.company_id)))))
    $p$, t, t);
    execute format($p$
      create policy %I_write on public.%I for all to authenticated
      using (exists (select 1 from public.grievances g where g.id = grievance_id
                     and ((select app.has_permission_in_company('grievances.handle', g.company_id))
                          or (select app.has_permission_in_company('grievances.manage', g.company_id)))))
      with check (exists (select 1 from public.grievances g where g.id = grievance_id
                     and ((select app.has_permission_in_company('grievances.handle', g.company_id))
                          or (select app.has_permission_in_company('grievances.manage', g.company_id)))))
    $p$, t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Whistleblowing — the smallest audience in the system
-- ---------------------------------------------------------------------------
create policy whistleblowing_reports_select on public.whistleblowing_reports
  for select to authenticated
  using (company_id is null
           and (select app.has_permission('whistleblowing.handle'))
         or (company_id is not null
             and (select app.has_permission_in_company('whistleblowing.handle', company_id))));
create policy whistleblowing_reports_write on public.whistleblowing_reports
  for all to authenticated
  using (company_id is null
           and (select app.has_permission('whistleblowing.handle'))
         or (company_id is not null
             and (select app.has_permission_in_company('whistleblowing.handle', company_id))))
  with check (company_id is null
           and (select app.has_permission('whistleblowing.handle'))
         or (company_id is not null
             and (select app.has_permission_in_company('whistleblowing.handle', company_id))));

do $$
declare t text;
begin
  foreach t in array array['whistleblowing_messages','whistleblowing_investigations'] loop
    execute format($p$
      create policy %I_all on public.%I for all to authenticated
      using (exists (select 1 from public.whistleblowing_reports r where r.id = report_id
                     and (r.company_id is null
                            and (select app.has_permission('whistleblowing.handle'))
                          or (r.company_id is not null
                              and (select app.has_permission_in_company('whistleblowing.handle', r.company_id))))))
      with check (exists (select 1 from public.whistleblowing_reports r where r.id = report_id
                     and (r.company_id is null
                            and (select app.has_permission('whistleblowing.handle'))
                          or (r.company_id is not null
                              and (select app.has_permission_in_company('whistleblowing.handle', r.company_id))))))
    $p$, t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Health and safety — widely readable, because hiding hazards helps nobody
-- ---------------------------------------------------------------------------
create policy hse_incidents_select on public.hse_incidents
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));
create policy hse_incidents_insert on public.hse_incidents
  for insert to authenticated
  with check ((select app.has_permission_in_company('safety.report', company_id))
              or (select app.has_permission_in_company('safety.investigate', company_id)));
create policy hse_incidents_update on public.hse_incidents
  for update to authenticated
  using ((select app.has_permission_in_company('safety.investigate', company_id))
         or (select app.has_permission_in_company('safety.manage', company_id)))
  with check ((select app.has_permission_in_company('safety.investigate', company_id))
         or (select app.has_permission_in_company('safety.manage', company_id)));

create policy hse_incident_people_all on public.hse_incident_people
  for all to authenticated
  using (exists (select 1 from public.hse_incidents i where i.id = incident_id
                 and (select app.in_company_scope(i.company_id))))
  with check (exists (select 1 from public.hse_incidents i where i.id = incident_id
                 and ((select app.has_permission_in_company('safety.report', i.company_id))
                      or (select app.has_permission_in_company('safety.investigate', i.company_id)))));

-- Injuries are medical data: the person concerned, and medical-permission
-- holders. A safety officer sees the incident, not the diagnosis.
create policy hse_injuries_select on public.hse_injuries
  for select to authenticated
  using ((employee_id is not null and (select app.is_own_employee(employee_id)))
         or (select app.has_permission_in_company('employees.read_medical', company_id)));
create policy hse_injuries_write on public.hse_injuries
  for all to authenticated
  using ((select app.has_permission_in_company('employees.read_medical', company_id)))
  with check ((select app.has_permission_in_company('employees.read_medical', company_id)));

create policy hse_investigations_select on public.hse_investigations
  for select to authenticated
  using (exists (select 1 from public.hse_incidents i where i.id = incident_id
                 and (select app.in_company_scope(i.company_id))));
create policy hse_investigations_write on public.hse_investigations
  for all to authenticated
  using (exists (select 1 from public.hse_incidents i where i.id = incident_id
                 and (select app.has_permission_in_company('safety.investigate', i.company_id))))
  with check (exists (select 1 from public.hse_incidents i where i.id = incident_id
                 and (select app.has_permission_in_company('safety.investigate', i.company_id))));

create policy hse_actions_select on public.hse_actions
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));
create policy hse_actions_write on public.hse_actions
  for all to authenticated
  using ((select app.has_permission_in_company('safety.investigate', company_id))
         or (owner_employee_id is not null and (select app.is_own_employee(owner_employee_id))))
  with check ((select app.has_permission_in_company('safety.investigate', company_id))
         or (owner_employee_id is not null and (select app.is_own_employee(owner_employee_id))));

create policy ppe_types_select on public.ppe_types
  for select to authenticated
  using ((select app.is_active_user())
         and (company_id is null or (select app.in_company_scope(company_id))));
create policy ppe_types_write on public.ppe_types
  for all to authenticated
  using (case when company_id is null
           then (select app.has_permission('safety.manage'))
           else (select app.has_permission_in_company('safety.manage', company_id)) end)
  with check (case when company_id is null
           then (select app.has_permission('safety.manage'))
           else (select app.has_permission_in_company('safety.manage', company_id)) end);

create policy ppe_issues_select on public.ppe_issues
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('safety.read', company_id))
         or (select app.has_permission_in_company('safety.investigate', company_id)));
create policy ppe_issues_write on public.ppe_issues
  for all to authenticated
  using ((select app.has_permission_in_company('safety.manage', company_id))
         or (select app.has_permission_in_company('safety.investigate', company_id)))
  with check ((select app.has_permission_in_company('safety.manage', company_id))
         or (select app.has_permission_in_company('safety.investigate', company_id)));

create policy hse_inspections_select on public.hse_inspections
  for select to authenticated
  using ((select app.is_active_user()) and (select app.in_company_scope(company_id)));
create policy hse_inspections_write on public.hse_inspections
  for all to authenticated
  using ((select app.has_permission_in_company('safety.inspect', company_id))
         or (select app.has_permission_in_company('safety.investigate', company_id)))
  with check ((select app.has_permission_in_company('safety.inspect', company_id))
         or (select app.has_permission_in_company('safety.investigate', company_id)));

create policy hse_inspection_findings_all on public.hse_inspection_findings
  for all to authenticated
  using (exists (select 1 from public.hse_inspections i where i.id = inspection_id
                 and (select app.in_company_scope(i.company_id))))
  with check (exists (select 1 from public.hse_inspections i where i.id = inspection_id
                 and ((select app.has_permission_in_company('safety.inspect', i.company_id))
                      or (select app.has_permission_in_company('safety.investigate', i.company_id)))));

-- Return to work touches health information: the employee, their manager for
-- the adjustments they must make, and medical-permission holders.
create policy return_to_work_select on public.return_to_work
  for select to authenticated
  using ((select app.is_own_employee(employee_id))
         or (select app.is_manager_of(employee_id))
         or (select app.has_permission_in_company('employees.read_medical', company_id)));
create policy return_to_work_write on public.return_to_work
  for all to authenticated
  using ((select app.has_permission_in_company('employees.read_medical', company_id))
         or (select app.has_permission_in_company('safety.investigate', company_id)))
  with check ((select app.has_permission_in_company('employees.read_medical', company_id))
         or (select app.has_permission_in_company('safety.investigate', company_id)));

-- ---------------------------------------------------------------------------
-- Table privileges — deny by default (ADR-009)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'policies','policy_versions','policy_audiences','policy_acknowledgements',
    'disciplinary_cases','disciplinary_allegations','disciplinary_investigations',
    'investigation_evidence','disciplinary_hearings','sanction_types',
    'disciplinary_sanctions','disciplinary_appeals',
    'grievances','grievance_meetings','grievance_actions',
    'whistleblowing_reports','whistleblowing_messages','whistleblowing_investigations',
    'hse_incidents','hse_incident_people','hse_injuries','hse_investigations',
    'hse_actions','ppe_types','ppe_issues','hse_inspections',
    'hse_inspection_findings','return_to_work'
  ] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.publish_policy_version(uuid)',
    'public.outstanding_policy_acknowledgements(uuid)',
    'public.live_sanctions(uuid)',
    'public.decide_disciplinary_appeal(uuid, text, text)',
    'public.expire_disciplinary_sanctions()',
    'public.hse_statistics(uuid, date, date)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke all on function public.expire_disciplinary_sanctions() from authenticated;
