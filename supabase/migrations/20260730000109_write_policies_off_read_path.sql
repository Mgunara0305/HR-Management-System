-- =============================================================================
-- Release candidate / Migration 109: write policies off the read path
-- =============================================================================
--
-- A permissive `for all` policy is evaluated on SELECT as well, OR'd with the
-- table's `for select` policies. In this schema the write predicate is almost
-- always a per-row SECURITY DEFINER call, so that cost landed on every read of
-- 179 tables — and because permissive policies short-circuit, a fast
-- select policy sitting behind one could never run at all. Migration 108 found
-- exactly that on `employee_assignments`, where the hashed policy showed
-- `never executed` in the query plan.
--
-- Narrowing a write policy to insert/update/delete is only safe where the write
-- predicate is a **subset** of the read predicate. Where it is not, somebody can
-- write a row they cannot otherwise read, and taking the write policy off the
-- read path removes their access.
--
-- That was measured, not assumed. `scripts/analyse-write-policies.mjs` counts,
-- for every table and every seeded user, the rows the write predicate admits
-- that the union of the read policies does not. **175** tables returned zero
-- everywhere.
--
-- The union matters. An earlier version compared against each SELECT policy
-- separately, which put `applications` in the safe list and the unsafe list at
-- the same time and wrongly condemned `user_roles` and `user_company_scopes`.
-- Permissive policies are OR'd; the read predicate is all of them together.
--
-- 4 tables genuinely widen access and are deliberately untouched:
--
--   expense_claims               admits 1 row(s) the read policy does not
--   review_competency_ratings    admits 4 row(s) the read policy does not
--   review_goal_ratings          admits 3 row(s) the read policy does not
--   travel_requests              admits 1 row(s) the read policy does not
--
-- Those keep their `for all` policy and their per-row cost. Each needs its read
-- policy widened to match first, which is a decision about who should see what
-- rather than a performance change, and belongs with whoever owns the module.
--
-- The list below is generated from the analysis by
-- `scripts/gen-migration-109.mjs`, not transcribed. The first attempt was
-- hand-written and 64 of its entries named policies that do not exist. The
-- predicate is read from the catalogue rather than restated, so the rewrite
-- cannot drift from what is deployed.

do $$
declare
  t record;
  v_qual  text;
  v_check text;
  v_done  integer := 0;
  v_skip  integer := 0;
begin
  for t in
    select * from (values
      ('accounting_journal_lines','journal_lines_write'),
      ('accounting_journals','journals_write'),
      ('ai_conversations','ai_conversations_write'),
      ('ai_refusal_patterns','ai_refusal_patterns_write'),
      ('ai_tools','ai_tools_write'),
      ('application_screenings','application_screenings_write'),
      ('application_stage_history','application_stage_history_write'),
      ('applications','applications_write'),
      ('asset_assignments','asset_assignments_write'),
      ('asset_categories','asset_categories_write'),
      ('asset_incidents','asset_incidents_write'),
      ('assets','assets_write'),
      ('attendance_breaks','attendance_breaks_write'),
      ('attendance_records','attendance_write'),
      ('background_checks','background_checks_write'),
      ('bank_payment_batches','bank_batches_write'),
      ('bank_payment_items','bank_items_write'),
      ('beneficiaries','beneficiaries_write'),
      ('benefit_plans','benefit_plans_write'),
      ('benefit_types','benefit_types_write'),
      ('calendar_special_days','calendar_special_days_write'),
      ('calendar_working_days','calendar_working_days_write'),
      ('calibration_sessions','calibration_sessions_write'),
      ('candidates','candidates_write'),
      ('career_paths','career_paths_write'),
      ('clearance_items','clearance_items_write'),
      ('commissioning_documents','commissioning_documents_write'),
      ('commissioning_overrides','commissioning_overrides_write'),
      ('competencies','competencies_write'),
      ('competency_assignments','competency_assignments_write'),
      ('competency_frameworks','competency_frameworks_write'),
      ('critical_roles','critical_roles_write'),
      ('data_categories','data_categories_write'),
      ('deduction_types','deduction_types_write'),
      ('dependants','dependants_write'),
      ('disciplinary_allegations','disciplinary_allegations_write'),
      ('disciplinary_appeals','disciplinary_appeals_write'),
      ('disciplinary_cases','disciplinary_cases_write'),
      ('disciplinary_hearings','disciplinary_hearings_write'),
      ('disciplinary_investigations','disciplinary_investigations_write'),
      ('disciplinary_sanctions','disciplinary_sanctions_write'),
      ('document_categories','document_categories_write'),
      ('earning_types','earning_types_write'),
      ('emergency_contacts','emergency_contacts_self'),
      ('emergency_contacts','emergency_contacts_write'),
      ('employee_addresses','employee_addresses_write'),
      ('employee_bank_accounts','bank_write'),
      ('employee_benefits','employee_benefits_write'),
      ('employee_calendar_assignments','emp_calendar_write'),
      ('employee_career_interests','employee_career_interests_write'),
      ('employee_contracts','contracts_write'),
      ('employee_goals','employee_goals_write'),
      ('employee_identity_details','identity_write'),
      ('employee_languages','employee_languages_write'),
      ('employee_payroll_assignments','emp_payroll_assign_write'),
      ('employee_qualifications','employee_qualifications_write'),
      ('employee_recurring_deductions','employee_recurring_deductions_write'),
      ('employee_recurring_earnings','employee_recurring_earnings_write'),
      ('employee_skills','employee_skills_write'),
      ('employee_statutory_credits','employee_statutory_credits_write'),
      ('employee_statutory_details','statutory_write'),
      ('exchange_rates','exchange_rates_write'),
      ('exit_interviews','exit_interviews_write'),
      ('expense_categories','expense_categories_write'),
      ('final_settlements','final_settlements_write'),
      ('generated_letters','generated_letters_write'),
      ('grievance_actions','grievance_actions_write'),
      ('grievance_meetings','grievance_meetings_write'),
      ('helpdesk_categories','helpdesk_categories_write'),
      ('helpdesk_sla_targets','helpdesk_sla_targets_write'),
      ('hse_actions','hse_actions_write'),
      ('hse_injuries','hse_injuries_write'),
      ('hse_inspections','hse_inspections_write'),
      ('hse_investigations','hse_investigations_write'),
      ('improvement_plan_checkins','improvement_plan_checkins_write'),
      ('improvement_plan_objectives','improvement_plan_objectives_write'),
      ('improvement_plans','improvement_plans_write'),
      ('interview_criteria','interview_criteria_write'),
      ('interviews','interviews_write'),
      ('job_offers','job_offers_write'),
      ('leave_policies','leave_policies_write'),
      ('leave_policy_assignments','leave_policy_assignments_write'),
      ('leave_policy_rules','leave_policy_rules_write'),
      ('leave_types','leave_types_write'),
      ('letter_template_versions','letter_template_versions_write'),
      ('letter_templates','letter_templates_write'),
      ('loan_repayment_schedules','loan_schedule_write'),
      ('loan_types','loan_types_write'),
      ('metric_definitions','metric_definitions_write'),
      ('mileage_rates','mileage_rates_write'),
      ('numbering_sequences','numbering_sequences_write'),
      ('offboarding_cases','offboarding_cases_write'),
      ('onboarding_plans','onboarding_plans_write'),
      ('onboarding_templates','onboarding_templates_write'),
      ('overtime_types','overtime_types_write'),
      ('parallel_payroll_comparisons','parallel_payroll_comparisons_write'),
      ('parallel_payroll_lines','parallel_payroll_lines_write'),
      ('payroll_deductions','payroll_deductions_write'),
      ('payroll_earnings','payroll_earnings_write'),
      ('payroll_employee_snapshots','payroll_snapshots_write'),
      ('payroll_employer_contributions','payroll_employer_contributions_write'),
      ('payroll_exceptions','payroll_exceptions_write'),
      ('payroll_groups','payroll_groups_write'),
      ('payroll_periods','payroll_periods_write'),
      ('payroll_tax_credits','payroll_tax_credits_write'),
      ('payslips','payslips_write'),
      ('per_diem_rates','per_diem_rates_write'),
      ('performance_cycle_participants','performance_cycle_participants_write'),
      ('performance_cycles','performance_cycles_write'),
      ('performance_evidence','performance_evidence_write'),
      ('performance_reviews','performance_reviews_write'),
      ('policies','policies_write'),
      ('policy_versions','policy_versions_write'),
      ('ppe_issues','ppe_issues_write'),
      ('ppe_types','ppe_types_write'),
      ('probation_checkins','probation_checkins_write'),
      ('probation_objectives','probation_objectives_write'),
      ('probation_periods','probation_periods_write'),
      ('professional_memberships','professional_memberships_write'),
      ('public_holidays','public_holidays_write'),
      ('rating_scale_points','rating_scale_points_write'),
      ('rating_scales','rating_scales_write'),
      ('recognition_types','recognition_types_write'),
      ('recognitions','recognitions_write'),
      ('recruitment_stages','recruitment_stages_write'),
      ('report_definitions','report_definitions_write'),
      ('report_schedules','report_schedules_write'),
      ('required_document_rules','required_rules_write'),
      ('retention_assessments','retention_assessments_write'),
      ('return_to_work','return_to_work_write'),
      ('role_permissions','role_permissions_write'),
      ('role_skill_requirements','role_skill_requirements_write'),
      ('roles','roles_write'),
      ('roster_assignments','roster_assignments_write'),
      ('rosters','rosters_write'),
      ('sanction_types','sanction_types_write'),
      ('saved_report_views','saved_report_views_write'),
      ('scheduled_jobs','scheduled_jobs_write'),
      ('shift_pattern_days','shift_pattern_days_write'),
      ('shift_patterns','shift_patterns_write'),
      ('shift_templates','shift_templates_write'),
      ('shutdown_periods','shutdown_periods_write'),
      ('skills','skills_write'),
      ('statutory_calculation_bases','statutory_calculation_bases_write'),
      ('statutory_credit_types','statutory_credit_types_write'),
      ('statutory_returns','statutory_returns_write'),
      ('statutory_rule_assignments','statutory_rule_assignments_write'),
      ('statutory_rule_credits','statutory_rule_credits_write'),
      ('statutory_rule_sets','statutory_rule_sets_write'),
      ('statutory_rule_types','statutory_rule_types_write'),
      ('succession_candidates','succession_candidates_write'),
      ('survey_participation','survey_participation_write'),
      ('survey_questions','survey_questions_write'),
      ('surveys','surveys_write'),
      ('system_settings','system_settings_write'),
      ('talent_pools','talent_pools_write'),
      ('tax_bands','tax_bands_write'),
      ('training_budgets','training_budgets_write'),
      ('training_courses','training_courses_write'),
      ('training_enrolments','training_enrolments_write'),
      ('training_plans','training_plans_write'),
      ('training_providers','training_providers_write'),
      ('training_sessions','training_sessions_write'),
      ('travel_advances','travel_advances_write'),
      ('user_branch_scopes','user_branch_scopes_write'),
      ('user_company_scopes','user_company_scopes_write'),
      ('user_department_scopes','user_department_scopes_write'),
      ('user_roles','user_roles_write'),
      ('vacancies','vacancies_write'),
      ('variance_thresholds','variance_thresholds_write'),
      ('whistleblowing_reports','whistleblowing_reports_write'),
      ('work_experience','work_experience_write'),
      ('workflow_definitions','workflow_definitions_write'),
      ('workflow_steps','workflow_steps_write'),
      ('workforce_requests','workforce_requests_write')
    ) as v(tablename, policyname)
  loop
    select pg_get_expr(p.polqual, p.polrelid),
           pg_get_expr(p.polwithcheck, p.polrelid)
      into v_qual, v_check
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = t.tablename
      and p.polname = t.policyname and p.polcmd = '*';

    -- Already narrowed by an earlier run. Skipped so re-applying is a no-op.
    if v_qual is null and v_check is null then
      v_skip := v_skip + 1;
      continue;
    end if;

    -- A `for all` policy with no separate check uses its USING expression as
    -- the check for inserts and updates. Reproduced explicitly rather than
    -- quietly dropped.
    v_check := coalesce(v_check, v_qual);

    execute format('drop policy %I on public.%I', t.policyname, t.tablename);

    execute format(
      'create policy %I on public.%I for insert to authenticated with check (%s)',
      t.policyname, t.tablename, v_check);
    execute format(
      'create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
      t.policyname || '_upd', t.tablename, v_qual, v_check);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (%s)',
      t.policyname || '_del', t.tablename, v_qual);

    v_done := v_done + 1;
  end loop;

  raise notice 'Narrowed % write policies, skipped % already done', v_done, v_skip;

  if v_done + v_skip <> 175 then
    raise exception
      'Expected 175 tables, handled % — the list does not match the database',
      v_done + v_skip;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Self-check: nobody lost a row
-- ---------------------------------------------------------------------------
--
-- Every narrowed table is re-tested the way the analysis tested it: for each
-- seeded user, the rows the write predicate admits that the union of the read
-- policies does not. Zero before, and it must be zero after.
do $$
declare
  t record;
  u record;
  n integer;
  v_bad text := '';
begin
  for t in
    select c.relname as tablename,
           pg_get_expr(w.polqual, w.polrelid) as write_qual,
           (select string_agg('(' || pg_get_expr(s.polqual, s.polrelid) || ')', ' or ')
              from pg_policy s
             where s.polrelid = w.polrelid and s.polcmd = 'r'
               and s.polqual is not null) as read_qual
    from pg_policy w
    join pg_class c on c.oid = w.polrelid
    join pg_namespace ns on ns.oid = c.relnamespace
    where ns.nspname = 'public'
      and w.polcmd = 'w'
      and w.polname like '%\_upd'
      and w.polqual is not null
  loop
    continue when t.read_qual is null;
    for u in select id from auth.users loop
      perform set_config('request.jwt.claims',
        json_build_object('sub', u.id::text, 'role', 'authenticated')::text, true);
      execute format(
        'select count(*) from public.%I where coalesce(%s, false) and not coalesce(%s, false)',
        t.tablename, t.write_qual, t.read_qual) into n;
      if n > 0 then
        v_bad := v_bad || t.tablename || ' (' || n || '); ';
        exit;
      end if;
    end loop;
  end loop;

  perform set_config('request.jwt.claims', '', true);

  if v_bad <> '' then
    raise exception 'Narrowing removed read access on: %', rtrim(v_bad, '; ');
  end if;

  raise notice 'No table lost a readable row';
end $$;

-- ---------------------------------------------------------------------------
-- What is left, and a guard against it growing
-- ---------------------------------------------------------------------------
do $$
declare v_remaining integer;
begin
  select count(*) into v_remaining
  from pg_policies p
  where p.schemaname = 'public' and p.cmd = 'ALL' and p.permissive = 'PERMISSIVE'
    and exists (select 1 from pg_policies s
                 where s.schemaname = 'public' and s.tablename = p.tablename
                   and s.cmd = 'SELECT');

  raise notice 'for-all policies still on the read path: %', v_remaining;

  if v_remaining > 4 then
    raise exception
      'More for-all policies on the read path than the 4 known to widen access: %. Run scripts/analyse-write-policies.mjs before adding another.',
      v_remaining;
  end if;
end $$;
