/**
 * Hand-maintained database types for Phase 1 tables.
 *
 * Once a live Supabase project is linked, regenerate with:
 *   npx supabase gen types typescript --linked > src/lib/database/types.ts
 * and keep the generated output. Until then, Insert/Update are Partial<Row>;
 * required-field enforcement happens in the zod schemas at every boundary.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type TableDef<R> = {
  Row: R;
  Insert: Partial<R>;
  Update: Partial<R>;
  Relationships: [];
};

export type ProfileRow = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_path: string | null;
  timezone: string;
  locale: string;
  theme: "system" | "light" | "dark";
  is_active: boolean;
  deactivated_at: string | null;
  deactivated_by: string | null;
  must_reset_password: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export type RoleRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export type PermissionRow = {
  id: string;
  key: string;
  domain: string;
  description: string;
  is_sensitive: boolean;
  created_at: string;
}

export type RolePermissionRow = {
  role_id: string;
  permission_id: string;
  granted_by: string | null;
  granted_at: string;
}

export type UserRoleRow = {
  id: string;
  user_id: string;
  role_id: string;
  company_id: string | null;
  valid_from: string;
  valid_to: string | null;
  assigned_by: string | null;
  created_at: string;
}

export type UserCompanyScopeRow = {
  id: string;
  user_id: string;
  company_id: string;
  granted_by: string | null;
  created_at: string;
}

export type UserBranchScopeRow = {
  id: string;
  user_id: string;
  branch_id: string;
  granted_by: string | null;
  created_at: string;
}

export type UserDepartmentScopeRow = {
  id: string;
  user_id: string;
  department_id: string;
  granted_by: string | null;
  created_at: string;
}

export type DelegatedApprovalRow = {
  id: string;
  delegator_user_id: string;
  delegate_user_id: string;
  domain: string;
  starts_at: string;
  ends_at: string;
  reason: string | null;
  is_revoked: boolean;
  revoked_at: string | null;
  created_at: string;
}

export type LoginHistoryRow = {
  id: string;
  user_id: string | null;
  email: string | null;
  event: string;
  ip_address: string | null;
  user_agent: string | null;
  occurred_at: string;
}

export type SecurityEventRow = {
  id: string;
  event_type: string;
  user_id: string | null;
  severity: "info" | "warning" | "critical";
  details: Json;
  occurred_at: string;
}

export type OrganisationRow = {
  id: string;
  name: string;
  legal_name: string | null;
  registration_number: string | null;
  tax_number: string | null;
  country_code: string;
  timezone: string;
  base_currency_code: string;
  logo_path: string | null;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type CompanyRow = {
  id: string;
  organisation_id: string;
  code: string;
  name: string;
  legal_name: string | null;
  registration_number: string | null;
  tax_number: string | null;
  nssa_number: string | null;
  default_currency_code: string;
  timezone: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  logo_path: string | null;
  payslip_footer: string | null;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type LocationRow = {
  id: string;
  company_id: string;
  code: string;
  name: string;
  kind: "office" | "worksite" | "warehouse" | "retail" | "remote" | "other";
  address: string | null;
  city: string | null;
  country_code: string;
  gps_latitude: number | null;
  gps_longitude: number | null;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type BranchRow = {
  id: string;
  company_id: string;
  location_id: string | null;
  code: string;
  name: string;
  phone: string | null;
  email: string | null;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type DivisionRow = {
  id: string;
  company_id: string;
  code: string;
  name: string;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type DepartmentRow = {
  id: string;
  company_id: string;
  branch_id: string | null;
  division_id: string | null;
  parent_department_id: string | null;
  code: string;
  name: string;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type TeamRow = {
  id: string;
  company_id: string;
  department_id: string;
  code: string;
  name: string;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type CostCentreRow = {
  id: string;
  company_id: string;
  code: string;
  name: string;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type JobFamilyRow = {
  id: string;
  company_id: string;
  code: string;
  name: string;
  description: string | null;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type JobGradeRow = {
  id: string;
  company_id: string;
  code: string;
  name: string;
  level_rank: number;
  min_salary: number | null;
  max_salary: number | null;
  currency_code: string;
  notice_period_days: number | null;
  annual_leave_days_override: number | null;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type PositionRow = {
  id: string;
  company_id: string;
  department_id: string | null;
  job_family_id: string | null;
  job_grade_id: string | null;
  reports_to_position_id: string | null;
  code: string;
  title: string;
  description: string | null;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type PositionHeadcountRow = {
  id: string;
  position_id: string;
  effective_from: string;
  effective_to: string | null;
  approved_count: number;
  planned_count: number;
  approved_by: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export type ReportingLineRow = {
  id: string;
  company_id: string;
  position_id: string;
  reports_to_position_id: string;
  line_type: "solid" | "dotted";
  effective_from: string;
  effective_to: string | null;
  created_by: string | null;
  created_at: string;
}

export type WorkingCalendarRow = {
  id: string;
  company_id: string;
  code: string;
  name: string;
  is_default: boolean;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type CalendarWorkingDayRow = {
  id: string;
  calendar_id: string;
  weekday: number;
  is_working: boolean;
  day_fraction: number;
}

export type PublicHolidayRow = {
  id: string;
  company_id: string | null;
  organisation_id: string | null;
  branch_id: string | null;
  holiday_date: string;
  name: string;
  is_paid: boolean;
  is_recurring_annual: boolean;
  source: string;
  created_by: string | null;
  created_at: string;
}

export type AuditLogRow = {
  id: string;
  occurred_at: string;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  company_id: string | null;
  previous_values: Json | null;
  new_values: Json | null;
  reason: string | null;
  approval_reference: string | null;
  ip_address: string | null;
  session_context: string | null;
  correlation_id: string | null;
}

export type NotificationRow = {
  id: string;
  user_id: string;
  company_id: string | null;
  type: string;
  title: string;
  body: string;
  priority: "low" | "normal" | "high" | "urgent";
  entity_type: string | null;
  entity_id: string | null;
  action_path: string | null;
  is_read: boolean;
  read_at: string | null;
  logical_key: string | null;
  created_at: string;
}

export type NotificationPreferenceRow = {
  id: string;
  user_id: string;
  category: string;
  in_app: boolean;
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
  updated_at: string;
}

export type WorkflowDefinitionRow = {
  id: string;
  company_id: string | null;
  domain: string;
  key: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type WorkflowStepRow = {
  id: string;
  definition_id: string;
  step_no: number;
  name: string;
  approver_type:
    | "line_manager"
    | "department_head"
    | "role"
    | "named_user"
    | "hr"
    | "finance"
    | "executive";
  approver_role_id: string | null;
  approver_user_id: string | null;
  mode: "single" | "parallel_all" | "parallel_any";
  threshold_amount: number | null;
  is_optional: boolean;
}

export type WorkflowInstanceRow = {
  id: string;
  definition_id: string;
  company_id: string;
  entity_type: string;
  entity_id: string;
  status:
    | "pending"
    | "in_progress"
    | "approved"
    | "rejected"
    | "returned"
    | "cancelled";
  current_step: number;
  requested_by: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type WorkflowActionRow = {
  id: string;
  instance_id: string;
  step_no: number;
  actor_id: string;
  delegated_from: string | null;
  action:
    | "approved"
    | "rejected"
    | "returned"
    | "cancelled"
    | "commented"
    | "escalated";
  comment: string | null;
  attachment_path: string | null;
  acted_at: string;
}

export type SystemSettingRow = {
  id: string;
  company_id: string | null;
  category: string;
  key: string;
  value: Json;
  effective_from: string;
  effective_to: string | null;
  note: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type NumberingSequenceRow = {
  id: string;
  company_id: string;
  entity: string;
  prefix: string;
  padding: number;
  next_value: number;
  updated_at: string;
}

export type ScheduledJobRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  schedule: string;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export type JobRunRow = {
  id: string;
  job_key: string;
  logical_key: string;
  status: "running" | "succeeded" | "failed" | "skipped";
  started_at: string;
  finished_at: string | null;
  detail: Json;
  error: string | null;
}

export type Database = {
  public: {
    Tables: {
      profiles: TableDef<ProfileRow>;
      roles: TableDef<RoleRow>;
      permissions: TableDef<PermissionRow>;
      role_permissions: TableDef<RolePermissionRow>;
      user_roles: TableDef<UserRoleRow>;
      user_company_scopes: TableDef<UserCompanyScopeRow>;
      user_branch_scopes: TableDef<UserBranchScopeRow>;
      user_department_scopes: TableDef<UserDepartmentScopeRow>;
      delegated_approvals: TableDef<DelegatedApprovalRow>;
      login_history: TableDef<LoginHistoryRow>;
      security_events: TableDef<SecurityEventRow>;
      organisations: TableDef<OrganisationRow>;
      companies: TableDef<CompanyRow>;
      locations: TableDef<LocationRow>;
      branches: TableDef<BranchRow>;
      divisions: TableDef<DivisionRow>;
      departments: TableDef<DepartmentRow>;
      teams: TableDef<TeamRow>;
      cost_centres: TableDef<CostCentreRow>;
      job_families: TableDef<JobFamilyRow>;
      job_grades: TableDef<JobGradeRow>;
      positions: TableDef<PositionRow>;
      position_headcount: TableDef<PositionHeadcountRow>;
      reporting_lines: TableDef<ReportingLineRow>;
      working_calendars: TableDef<WorkingCalendarRow>;
      calendar_working_days: TableDef<CalendarWorkingDayRow>;
      public_holidays: TableDef<PublicHolidayRow>;
      audit_logs: TableDef<AuditLogRow>;
      notifications: TableDef<NotificationRow>;
      notification_preferences: TableDef<NotificationPreferenceRow>;
      workflow_definitions: TableDef<WorkflowDefinitionRow>;
      workflow_steps: TableDef<WorkflowStepRow>;
      workflow_instances: TableDef<WorkflowInstanceRow>;
      workflow_actions: TableDef<WorkflowActionRow>;
      system_settings: TableDef<SystemSettingRow>;
      numbering_sequences: TableDef<NumberingSequenceRow>;
      scheduled_jobs: TableDef<ScheduledJobRow>;
      job_runs: TableDef<JobRunRow>;
    };
    Views: Record<string, never>;
    Functions: {
      current_user_permissions: {
        Args: Record<string, never>;
        Returns: { permission_key: string }[];
      };
      user_has_permission: {
        Args: { perm: string };
        Returns: boolean;
      };
      user_has_permission_in_company: {
        Args: { perm: string; target_company: string };
        Returns: boolean;
      };
      write_audit_entry: {
        Args: {
          p_action: string;
          p_entity_type: string;
          p_entity_id?: string | null;
          p_company_id?: string | null;
          p_previous_values?: Json | null;
          p_new_values?: Json | null;
          p_reason?: string | null;
          p_approval_reference?: string | null;
          p_ip_address?: string | null;
          p_session_context?: string | null;
          p_correlation_id?: string | null;
        };
        Returns: string;
      };
      get_effective_setting: {
        Args: {
          p_category: string;
          p_key: string;
          p_company_id?: string | null;
          p_on_date?: string;
        };
        Returns: Json;
      };
      allocate_number: {
        Args: { p_company_id: string; p_entity: string };
        Returns: string;
      };
      record_login_event: {
        Args: {
          p_event: string;
          p_ip_address?: string | null;
          p_user_agent?: string | null;
        };
        Returns: undefined;
      };
      unread_notification_count: {
        Args: Record<string, never>;
        Returns: number;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
