/**
 * Application-facing database types.
 *
 * `database.types.ts` is GENERATED from the live schema — do not edit it by
 * hand. Regenerate after every migration with:
 *   npm run db:types   (supabase gen types typescript --linked)
 *
 * This module re-exports the generated types plus the per-table row aliases
 * the application uses (ADR-006: the hand-written interim types were replaced
 * once the project was linked).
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
