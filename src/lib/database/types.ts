/**
 * Application-facing database types.
 *
 * `database.types.ts` is GENERATED from the live schema — do not edit it by
 * hand. Regenerate after every migration with:
 *   npm run db:types
 *
 * This module re-exports the generated types plus the per-table row aliases
 * the application uses (ADR-006).
 */

export type { Database, Json } from "@/lib/database/database.types";
import type { Tables } from "@/lib/database/database.types";

// Identity and access
export type ProfileRow = Tables<"profiles">;
export type RoleRow = Tables<"roles">;
export type PermissionRow = Tables<"permissions">;
export type RolePermissionRow = Tables<"role_permissions">;
export type UserRoleRow = Tables<"user_roles">;
export type UserCompanyScopeRow = Tables<"user_company_scopes">;
export type UserBranchScopeRow = Tables<"user_branch_scopes">;
export type UserDepartmentScopeRow = Tables<"user_department_scopes">;
export type DelegatedApprovalRow = Tables<"delegated_approvals">;
export type LoginHistoryRow = Tables<"login_history">;
export type SecurityEventRow = Tables<"security_events">;

// Organisation
export type OrganisationRow = Tables<"organisations">;
export type CompanyRow = Tables<"companies">;
export type LocationRow = Tables<"locations">;
export type BranchRow = Tables<"branches">;
export type DivisionRow = Tables<"divisions">;
export type DepartmentRow = Tables<"departments">;
export type TeamRow = Tables<"teams">;
export type CostCentreRow = Tables<"cost_centres">;
export type JobFamilyRow = Tables<"job_families">;
export type JobGradeRow = Tables<"job_grades">;
export type PositionRow = Tables<"positions">;
export type PositionHeadcountRow = Tables<"position_headcount">;
export type ReportingLineRow = Tables<"reporting_lines">;
export type WorkingCalendarRow = Tables<"working_calendars">;
export type CalendarWorkingDayRow = Tables<"calendar_working_days">;
export type PublicHolidayRow = Tables<"public_holidays">;

// Audit, workflow, notifications, jobs, settings
export type AuditLogRow = Tables<"audit_logs">;
export type WorkflowDefinitionRow = Tables<"workflow_definitions">;
export type WorkflowStepRow = Tables<"workflow_steps">;
export type WorkflowInstanceRow = Tables<"workflow_instances">;
export type WorkflowActionRow = Tables<"workflow_actions">;
export type NotificationRow = Tables<"notifications">;
export type NotificationPreferenceRow = Tables<"notification_preferences">;
export type SystemSettingRow = Tables<"system_settings">;
export type NumberingSequenceRow = Tables<"numbering_sequences">;
export type ScheduledJobRow = Tables<"scheduled_jobs">;
export type JobRunRow = Tables<"job_runs">;

// Employees (Phase 2)
export type EmployeeRow = Tables<"employees">;
export type EmployeeIdentityRow = Tables<"employee_identity_details">;
export type EmployeeAddressRow = Tables<"employee_addresses">;
export type EmergencyContactRow = Tables<"emergency_contacts">;
export type DependantRow = Tables<"dependants">;
export type BeneficiaryRow = Tables<"beneficiaries">;
export type EmployeeContractRow = Tables<"employee_contracts">;
export type EmployeeAssignmentRow = Tables<"employee_assignments">;
export type EmployeeHistoryRow = Tables<"employee_history">;
export type EmployeeQualificationRow = Tables<"employee_qualifications">;
export type SkillRow = Tables<"skills">;
export type EmployeeSkillRow = Tables<"employee_skills">;
export type EmployeeLanguageRow = Tables<"employee_languages">;
export type ProfessionalMembershipRow = Tables<"professional_memberships">;
export type WorkExperienceRow = Tables<"work_experience">;
export type EmployeeNoteRow = Tables<"employee_notes">;

// Documents (Phase 2)
export type DocumentCategoryRow = Tables<"document_categories">;
export type DocumentRow = Tables<"documents">;
export type DocumentVersionRow = Tables<"document_versions">;
export type DocumentAccessLogRow = Tables<"document_access_logs">;
export type RequiredDocumentRuleRow = Tables<"required_document_rules">;

// Change requests and imports (Phase 2)
export type EmployeeChangeRequestRow = Tables<"employee_change_requests">;
export type EmployeeImportJobRow = Tables<"employee_import_jobs">;
export type EmployeeImportRowRow = Tables<"employee_import_rows">;

// Leave (Phase 3)
export type LeaveTypeRow = Tables<"leave_types">;
export type LeavePolicyRow = Tables<"leave_policies">;
export type LeavePolicyRuleRow = Tables<"leave_policy_rules">;
export type LeavePolicyAssignmentRow = Tables<"leave_policy_assignments">;
export type LeaveYearRow = Tables<"leave_years">;
export type LeaveLedgerRow = Tables<"leave_ledger">;
export type LeaveBalanceProjectionRow = Tables<"leave_balance_projections">;
export type LeaveRequestRow = Tables<"leave_requests">;
export type LeaveRequestDayRow = Tables<"leave_request_days">;
export type LeaveCancellationRow = Tables<"leave_cancellations">;
export type LeaveAdjustmentRow = Tables<"leave_adjustments">;
export type LeaveCarryForwardRow = Tables<"leave_carry_forwards">;
export type LeaveEncashmentRow = Tables<"leave_encashments">;
export type ShutdownPeriodRow = Tables<"shutdown_periods">;
export type CalendarSpecialDayRow = Tables<"calendar_special_days">;
export type EmployeeCalendarAssignmentRow = Tables<"employee_calendar_assignments">;

// Time and attendance (Phase 3)
export type ShiftTemplateRow = Tables<"shift_templates">;
export type ShiftPatternRow = Tables<"shift_patterns">;
export type ShiftPatternDayRow = Tables<"shift_pattern_days">;
export type RosterRow = Tables<"rosters">;
export type RosterAssignmentRow = Tables<"roster_assignments">;
export type ShiftSwapRequestRow = Tables<"shift_swap_requests">;
export type RawClockEventRow = Tables<"raw_clock_events">;
export type AttendanceRecordRow = Tables<"attendance_records">;
export type AttendanceBreakRow = Tables<"attendance_breaks">;
export type AttendanceCorrectionRow = Tables<"attendance_corrections">;
export type AbsenceRecordRow = Tables<"absence_records">;
export type AbsenceExplanationRow = Tables<"absence_explanations">;
export type ReturnToWorkInterviewRow = Tables<"return_to_work_interviews">;
export type OvertimeTypeRow = Tables<"overtime_types">;
export type OvertimeRequestRow = Tables<"overtime_requests">;
export type OvertimeRecordRow = Tables<"overtime_records">;
export type ToilLedgerRow = Tables<"time_off_in_lieu_ledger">;
export type AttendanceImportJobRow = Tables<"attendance_import_jobs">;
export type AttendanceImportRowRow = Tables<"attendance_import_rows">;

// Payroll master (Phase 4)
export type EmployeeCompensationRow = Tables<"employee_compensation">;
export type EmployeeBankAccountRow = Tables<"employee_bank_accounts">;
export type EmployeeStatutoryDetailRow = Tables<"employee_statutory_details">;

// Payroll configuration (Phase 4)
export type PayrollGroupRow = Tables<"payroll_groups">;
export type EmployeePayrollAssignmentRow = Tables<"employee_payroll_assignments">;
export type PayrollPeriodRow = Tables<"payroll_periods">;
export type EarningTypeRow = Tables<"earning_types">;
export type DeductionTypeRow = Tables<"deduction_types">;
export type StatutoryRuleSetRow = Tables<"statutory_rule_sets">;
export type TaxBandRow = Tables<"tax_bands">;
export type StatutoryRuleAssignmentRow = Tables<"statutory_rule_assignments">;
export type ExchangeRateRow = Tables<"exchange_rates">;
export type RecurringEarningRow = Tables<"employee_recurring_earnings">;
export type RecurringDeductionRow = Tables<"employee_recurring_deductions">;

// Benefits and loans (Phase 4)
export type BenefitTypeRow = Tables<"benefit_types">;
export type BenefitPlanRow = Tables<"benefit_plans">;
export type EmployeeBenefitRow = Tables<"employee_benefits">;
export type LoanTypeRow = Tables<"loan_types">;
export type EmployeeLoanRow = Tables<"employee_loans">;
export type LoanScheduleRow = Tables<"loan_repayment_schedules">;
export type LoanRepaymentRow = Tables<"loan_repayments">;
export type SalaryAdvanceRow = Tables<"salary_advance_requests">;

// Payroll runs and outputs (Phase 4)
export type PayrollRunRow = Tables<"payroll_runs">;
export type PayrollRunVersionRow = Tables<"payroll_run_versions">;
export type PayrollSnapshotRow = Tables<"payroll_employee_snapshots">;
export type PayrollEarningRow = Tables<"payroll_earnings">;
export type PayrollDeductionRow = Tables<"payroll_deductions">;
export type PayrollEmployerContributionRow = Tables<"payroll_employer_contributions">;
export type PayrollSourceLinkRow = Tables<"payroll_source_links">;
export type PayrollExceptionRow = Tables<"payroll_exceptions">;
export type PayrollApprovalRow = Tables<"payroll_approvals">;
export type PayslipRow = Tables<"payslips">;
export type BankPaymentBatchRow = Tables<"bank_payment_batches">;
export type BankPaymentItemRow = Tables<"bank_payment_items">;
export type AccountingJournalRow = Tables<"accounting_journals">;
export type AccountingJournalLineRow = Tables<"accounting_journal_lines">;
