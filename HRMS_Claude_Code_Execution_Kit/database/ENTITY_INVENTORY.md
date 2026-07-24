# Database Entity Inventory

Claude may refine physical names, but every concept must be represented.

## Organisation

`organisations`, `companies`, `branches`, `locations`, `divisions`, `departments`, `teams`, `cost_centres`, `job_families`, `job_grades`, `positions`, `position_headcount`, `reporting_lines`, `working_calendars`, `calendar_working_days`, `public_holidays`

## Identity and security

`profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_company_scopes`, `user_branch_scopes`, `user_department_scopes`, `user_payroll_scopes`, `delegated_approvals`, `login_history`, `security_events`, `audit_logs`

## Employees

`employees`, `employee_contacts`, `employee_addresses`, `emergency_contacts`, `dependants`, `beneficiaries`, `employee_bank_accounts`, `employee_statutory_details`, `employee_contracts`, `employee_assignments`, `employee_compensation`, `employee_salary_history`, `employee_status_history`, `employee_position_history`, `employee_transfer_history`, `qualifications`, `employee_qualifications`, `skills`, `employee_skills`, `professional_memberships`, `employee_work_experience`, `employee_notes`

## Documents and policies

`document_categories`, `documents`, `document_versions`, `document_access_logs`, `document_templates`, `generated_documents`, `policies`, `policy_versions`, `policy_assignments`, `employee_acknowledgements`

## Recruitment

`workforce_requests`, `vacancies`, `job_postings`, `candidates`, `candidate_documents`, `applications`, `screening_questions`, `screening_answers`, `interviews`, `interview_panels`, `interview_scores`, `reference_checks`, `background_checks`, `offers`, `candidate_status_history`

## Onboarding and probation

`onboarding_templates`, `onboarding_template_tasks`, `onboarding_cases`, `onboarding_tasks`, `probation_reviews`, `probation_objectives`, `probation_checkins`, `probation_outcomes`

## Leave

`leave_types`, `leave_policies`, `leave_policy_versions`, `leave_policy_assignments`, `leave_balances_cache`, `leave_ledger`, `leave_requests`, `leave_request_days`, `leave_approvals`, `leave_adjustments`, `leave_carry_forwards`, `leave_encashments`

## Attendance and scheduling

`shifts`, `shift_patterns`, `shift_pattern_days`, `rosters`, `roster_assignments`, `raw_attendance_events`, `attendance_records`, `attendance_breaks`, `attendance_corrections`, `absence_records`, `absence_explanations`, `overtime_requests`, `overtime_records`, `shift_swap_requests`

## Workflow, notifications, and jobs

`workflow_definitions`, `workflow_steps`, `workflow_instances`, `workflow_actions`, `approval_delegations`, `notifications`, `notification_preferences`, `notification_deliveries`, `scheduled_jobs`, `job_runs`, `scheduled_reports`

## Payroll

`payroll_groups`, `payroll_periods`, `payroll_runs`, `payroll_run_versions`, `payroll_employee_snapshots`, `payroll_earnings`, `payroll_deductions`, `payroll_employer_contributions`, `earning_types`, `deduction_types`, `statutory_rule_sets`, `tax_tables`, `employee_recurring_earnings`, `employee_recurring_deductions`, `payroll_approvals`, `payroll_exceptions`, `payslips`, `bank_payment_batches`, `accounting_journals`, `payroll_source_links`

## Benefits and loans

`benefit_types`, `benefit_plans`, `employee_benefits`, `loan_types`, `employee_loans`, `loan_repayment_schedules`, `loan_repayments`, `salary_advance_requests`

## Performance and succession

`performance_cycles`, `performance_templates`, `performance_template_sections`, `performance_goals`, `key_performance_indicators`, `performance_reviews`, `performance_review_scores`, `competency_frameworks`, `competencies`, `employee_competencies`, `performance_evidence`, `performance_improvement_plans`, `performance_improvement_actions`, `critical_positions`, `succession_plans`, `succession_candidates`, `career_paths`, `promotion_recommendations`, `retention_risks`

## Training

`training_courses`, `training_providers`, `training_sessions`, `training_requests`, `training_nominations`, `training_attendance`, `training_results`, `training_certificates`, `development_plans`, `skills_gap_assessments`

## Employee relations and safety

`disciplinary_cases`, `disciplinary_incidents`, `disciplinary_investigations`, `disciplinary_hearings`, `disciplinary_actions`, `disciplinary_appeals`, `grievance_cases`, `grievance_investigations`, `grievance_resolutions`, `safety_incidents`, `safety_investigations`, `safety_actions`, `safety_inspections`, `protective_equipment_issues`, `return_to_work_cases`

## Assets, travel, and expenses

`asset_categories`, `assets`, `asset_assignments`, `asset_returns`, `asset_damage_reports`, `travel_requests`, `travel_advances`, `expense_claims`, `expense_items`, `expense_approvals`

## Engagement, helpdesk, and offboarding

`surveys`, `survey_questions`, `survey_responses`, `recognitions`, `suggestions`, `hr_tickets`, `hr_ticket_messages`, `announcements`, `announcement_reads`, `offboarding_templates`, `offboarding_template_tasks`, `offboarding_cases`, `offboarding_tasks`, `exit_interviews`, `exit_clearances`, `exit_settlements`

## AI

`ai_conversations`, `ai_messages`, `ai_query_logs`, `ai_tool_calls`, `ai_data_access_logs`, `ai_feedback`, `ai_evaluation_cases`, `ai_evaluation_results`
