export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      absence_explanations: {
        Row: {
          absence_id: string
          document_id: string | null
          explanation: string
          id: string
          submitted_at: string
          submitted_by: string
        }
        Insert: {
          absence_id: string
          document_id?: string | null
          explanation: string
          id?: string
          submitted_at?: string
          submitted_by: string
        }
        Update: {
          absence_id?: string
          document_id?: string | null
          explanation?: string
          id?: string
          submitted_at?: string
          submitted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "absence_explanations_absence_id_fkey"
            columns: ["absence_id"]
            isOneToOne: false
            referencedRelation: "absence_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "absence_explanations_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "absence_explanations_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      absence_records: {
        Row: {
          absence_date: string
          attendance_record_id: string | null
          category: string
          company_id: string
          created_at: string
          disciplinary_flag: boolean
          duration_days: number
          employee_id: string
          hr_comment: string | null
          id: string
          manager_comment: string | null
          payroll_impact: boolean
          resolution: string | null
          return_to_work_date: string | null
          status: string
          updated_at: string
        }
        Insert: {
          absence_date: string
          attendance_record_id?: string | null
          category?: string
          company_id: string
          created_at?: string
          disciplinary_flag?: boolean
          duration_days?: number
          employee_id: string
          hr_comment?: string | null
          id?: string
          manager_comment?: string | null
          payroll_impact?: boolean
          resolution?: string | null
          return_to_work_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          absence_date?: string
          attendance_record_id?: string | null
          category?: string
          company_id?: string
          created_at?: string
          disciplinary_flag?: boolean
          duration_days?: number
          employee_id?: string
          hr_comment?: string | null
          id?: string
          manager_comment?: string | null
          payroll_impact?: boolean
          resolution?: string | null
          return_to_work_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "absence_records_attendance_record_id_fkey"
            columns: ["attendance_record_id"]
            isOneToOne: false
            referencedRelation: "attendance_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "absence_records_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "absence_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "absence_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_breaks: {
        Row: {
          break_end: string | null
          break_start: string
          created_at: string
          id: string
          record_id: string
        }
        Insert: {
          break_end?: string | null
          break_start: string
          created_at?: string
          id?: string
          record_id: string
        }
        Update: {
          break_end?: string | null
          break_start?: string
          created_at?: string
          id?: string
          record_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_breaks_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "attendance_records"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_corrections: {
        Row: {
          company_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          document_id: string | null
          id: string
          original: Json
          reason: string
          record_id: string
          requested: Json
          requested_by: string
          status: string
        }
        Insert: {
          company_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          document_id?: string | null
          id?: string
          original: Json
          reason: string
          record_id: string
          requested: Json
          requested_by: string
          status?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          document_id?: string | null
          id?: string
          original?: Json
          reason?: string
          record_id?: string
          requested?: Json
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_corrections_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_corrections_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_corrections_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_corrections_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "attendance_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_corrections_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_import_jobs: {
        Row: {
          column_mapping: Json
          company_id: string
          created_at: string
          created_by: string
          file_name: string
          finished_at: string | null
          id: string
          status: string
          totals: Json
          updated_at: string
        }
        Insert: {
          column_mapping?: Json
          company_id: string
          created_at?: string
          created_by: string
          file_name: string
          finished_at?: string | null
          id?: string
          status?: string
          totals?: Json
          updated_at?: string
        }
        Update: {
          column_mapping?: Json
          company_id?: string
          created_at?: string
          created_by?: string
          file_name?: string
          finished_at?: string | null
          id?: string
          status?: string
          totals?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_import_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_import_jobs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_import_rows: {
        Row: {
          errors: Json
          id: string
          job_id: string
          parsed: Json | null
          raw: Json
          row_no: number
          status: string
        }
        Insert: {
          errors?: Json
          id?: string
          job_id: string
          parsed?: Json | null
          raw: Json
          row_no: number
          status?: string
        }
        Update: {
          errors?: Json
          id?: string
          job_id?: string
          parsed?: Json | null
          raw?: Json
          row_no?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_import_rows_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "attendance_import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_records: {
        Row: {
          break_minutes: number
          clock_in: string | null
          clock_out: string | null
          company_id: string
          correction_status: string
          created_at: string
          created_by: string | null
          early_minutes: number
          employee_id: string
          id: string
          is_finalised: boolean
          late_minutes: number
          location_id: string | null
          note: string | null
          overtime_minutes: number
          scheduled_end: string | null
          scheduled_start: string | null
          shift_template_id: string | null
          source: string
          status: string
          updated_at: string
          updated_by: string | null
          work_date: string
          worked_minutes: number
        }
        Insert: {
          break_minutes?: number
          clock_in?: string | null
          clock_out?: string | null
          company_id: string
          correction_status?: string
          created_at?: string
          created_by?: string | null
          early_minutes?: number
          employee_id: string
          id?: string
          is_finalised?: boolean
          late_minutes?: number
          location_id?: string | null
          note?: string | null
          overtime_minutes?: number
          scheduled_end?: string | null
          scheduled_start?: string | null
          shift_template_id?: string | null
          source?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          work_date: string
          worked_minutes?: number
        }
        Update: {
          break_minutes?: number
          clock_in?: string | null
          clock_out?: string | null
          company_id?: string
          correction_status?: string
          created_at?: string
          created_by?: string | null
          early_minutes?: number
          employee_id?: string
          id?: string
          is_finalised?: boolean
          late_minutes?: number
          location_id?: string | null
          note?: string | null
          overtime_minutes?: number
          scheduled_end?: string | null
          scheduled_start?: string | null
          shift_template_id?: string | null
          source?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          work_date?: string
          worked_minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "attendance_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_shift_template_id_fkey"
            columns: ["shift_template_id"]
            isOneToOne: false
            referencedRelation: "shift_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          approval_reference: string | null
          company_id: string | null
          correlation_id: string | null
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: string | null
          new_values: Json | null
          occurred_at: string
          previous_values: Json | null
          reason: string | null
          session_context: string | null
          user_id: string | null
        }
        Insert: {
          action: string
          approval_reference?: string | null
          company_id?: string | null
          correlation_id?: string | null
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: string | null
          new_values?: Json | null
          occurred_at?: string
          previous_values?: Json | null
          reason?: string | null
          session_context?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          approval_reference?: string | null
          company_id?: string | null
          correlation_id?: string | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: string | null
          new_values?: Json | null
          occurred_at?: string
          previous_values?: Json | null
          reason?: string | null
          session_context?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      beneficiaries: {
        Row: {
          benefit_type: string
          created_at: string
          date_of_birth: string | null
          employee_id: string
          full_name: string
          id: string
          percentage: number | null
          phone: string | null
          relationship: string
          updated_at: string
        }
        Insert: {
          benefit_type?: string
          created_at?: string
          date_of_birth?: string | null
          employee_id: string
          full_name: string
          id?: string
          percentage?: number | null
          phone?: string | null
          relationship: string
          updated_at?: string
        }
        Update: {
          benefit_type?: string
          created_at?: string
          date_of_birth?: string | null
          employee_id?: string
          full_name?: string
          id?: string
          percentage?: number | null
          phone?: string | null
          relationship?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "beneficiaries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "beneficiaries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          is_archived: boolean
          location_id: string | null
          name: string
          phone: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          is_archived?: boolean
          location_id?: string | null
          name: string
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          is_archived?: boolean
          location_id?: string | null
          name?: string
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "branches_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branches_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_special_days: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          day: string
          id: string
          kind: string
          name: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          day: string
          id?: string
          kind: string
          name: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          day?: string
          id?: string
          kind?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_special_days_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_working_days: {
        Row: {
          calendar_id: string
          day_fraction: number
          id: string
          is_working: boolean
          weekday: number
        }
        Insert: {
          calendar_id: string
          day_fraction?: number
          id?: string
          is_working?: boolean
          weekday: number
        }
        Update: {
          calendar_id?: string
          day_fraction?: number
          id?: string
          is_working?: boolean
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "calendar_working_days_calendar_id_fkey"
            columns: ["calendar_id"]
            isOneToOne: false
            referencedRelation: "working_calendars"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          address: string | null
          code: string
          created_at: string
          created_by: string | null
          default_currency_code: string
          email: string | null
          id: string
          is_archived: boolean
          legal_name: string | null
          logo_path: string | null
          name: string
          nssa_number: string | null
          organisation_id: string
          payslip_footer: string | null
          phone: string | null
          registration_number: string | null
          tax_number: string | null
          timezone: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          address?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          default_currency_code?: string
          email?: string | null
          id?: string
          is_archived?: boolean
          legal_name?: string | null
          logo_path?: string | null
          name: string
          nssa_number?: string | null
          organisation_id: string
          payslip_footer?: string | null
          phone?: string | null
          registration_number?: string | null
          tax_number?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          default_currency_code?: string
          email?: string | null
          id?: string
          is_archived?: boolean
          legal_name?: string | null
          logo_path?: string | null
          name?: string
          nssa_number?: string | null
          organisation_id?: string
          payslip_footer?: string | null
          phone?: string | null
          registration_number?: string | null
          tax_number?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_centres: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          is_archived: boolean
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cost_centres_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      delegated_approvals: {
        Row: {
          created_at: string
          delegate_user_id: string
          delegator_user_id: string
          domain: string
          ends_at: string
          id: string
          is_revoked: boolean
          reason: string | null
          revoked_at: string | null
          starts_at: string
        }
        Insert: {
          created_at?: string
          delegate_user_id: string
          delegator_user_id: string
          domain?: string
          ends_at: string
          id?: string
          is_revoked?: boolean
          reason?: string | null
          revoked_at?: string | null
          starts_at?: string
        }
        Update: {
          created_at?: string
          delegate_user_id?: string
          delegator_user_id?: string
          domain?: string
          ends_at?: string
          id?: string
          is_revoked?: boolean
          reason?: string | null
          revoked_at?: string | null
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delegated_approvals_delegate_user_id_fkey"
            columns: ["delegate_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delegated_approvals_delegator_user_id_fkey"
            columns: ["delegator_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          branch_id: string | null
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          division_id: string | null
          id: string
          is_archived: boolean
          name: string
          parent_department_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          division_id?: string | null
          id?: string
          is_archived?: boolean
          name: string
          parent_department_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          division_id?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          parent_department_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "departments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_division_id_fkey"
            columns: ["division_id"]
            isOneToOne: false
            referencedRelation: "divisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_parent_department_id_fkey"
            columns: ["parent_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      dependants: {
        Row: {
          created_at: string
          date_of_birth: string | null
          employee_id: string
          full_name: string
          gender: string | null
          id: string
          is_medical_aid_dependant: boolean
          note: string | null
          relationship: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          date_of_birth?: string | null
          employee_id: string
          full_name: string
          gender?: string | null
          id?: string
          is_medical_aid_dependant?: boolean
          note?: string | null
          relationship: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date_of_birth?: string | null
          employee_id?: string
          full_name?: string
          gender?: string | null
          id?: string
          is_medical_aid_dependant?: boolean
          note?: string | null
          relationship?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dependants_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "dependants_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      divisions: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          is_archived: boolean
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "divisions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      document_access_logs: {
        Row: {
          action: string
          document_id: string
          id: string
          ip_address: string | null
          occurred_at: string
          user_id: string | null
          version_id: string | null
        }
        Insert: {
          action: string
          document_id: string
          id?: string
          ip_address?: string | null
          occurred_at?: string
          user_id?: string | null
          version_id?: string | null
        }
        Update: {
          action?: string
          document_id?: string
          id?: string
          ip_address?: string | null
          occurred_at?: string
          user_id?: string | null
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_access_logs_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_access_logs_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "document_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      document_categories: {
        Row: {
          created_at: string
          created_by: string | null
          employee_can_upload: boolean
          employee_can_view: boolean
          id: string
          is_system: boolean
          key: string
          name: string
          requires_expiry: boolean
          sensitivity: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          employee_can_upload?: boolean
          employee_can_view?: boolean
          id?: string
          is_system?: boolean
          key: string
          name: string
          requires_expiry?: boolean
          sensitivity?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          employee_can_upload?: boolean
          employee_can_view?: boolean
          id?: string
          is_system?: boolean
          key?: string
          name?: string
          requires_expiry?: boolean
          sensitivity?: string
        }
        Relationships: []
      }
      document_versions: {
        Row: {
          document_id: string
          file_name: string
          id: string
          mime_type: string
          note: string | null
          size_bytes: number
          storage_path: string
          uploaded_at: string
          uploaded_by: string | null
          version_no: number
        }
        Insert: {
          document_id: string
          file_name: string
          id?: string
          mime_type: string
          note?: string | null
          size_bytes: number
          storage_path: string
          uploaded_at?: string
          uploaded_by?: string | null
          version_no: number
        }
        Update: {
          document_id?: string
          file_name?: string
          id?: string
          mime_type?: string
          note?: string | null
          size_bytes?: number
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string | null
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          category_id: string
          company_id: string
          created_at: string
          created_by: string | null
          current_version: number
          employee_id: string
          expiry_date: string | null
          id: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          category_id: string
          company_id: string
          created_at?: string
          created_by?: string | null
          current_version?: number
          employee_id: string
          expiry_date?: string | null
          id?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          category_id?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          current_version?: number
          employee_id?: string
          expiry_date?: string | null
          id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "document_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      emergency_contacts: {
        Row: {
          alt_phone: string | null
          created_at: string
          email: string | null
          employee_id: string
          full_name: string
          id: string
          is_next_of_kin: boolean
          phone: string
          priority: number
          relationship: string
          updated_at: string
        }
        Insert: {
          alt_phone?: string | null
          created_at?: string
          email?: string | null
          employee_id: string
          full_name: string
          id?: string
          is_next_of_kin?: boolean
          phone: string
          priority?: number
          relationship: string
          updated_at?: string
        }
        Update: {
          alt_phone?: string | null
          created_at?: string
          email?: string | null
          employee_id?: string
          full_name?: string
          id?: string
          is_next_of_kin?: boolean
          phone?: string
          priority?: number
          relationship?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "emergency_contacts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "emergency_contacts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_addresses: {
        Row: {
          city: string | null
          country_code: string
          created_at: string
          created_by: string | null
          employee_id: string
          id: string
          is_current: boolean
          kind: string
          line1: string
          line2: string | null
          province: string | null
          updated_at: string
        }
        Insert: {
          city?: string | null
          country_code?: string
          created_at?: string
          created_by?: string | null
          employee_id: string
          id?: string
          is_current?: boolean
          kind: string
          line1: string
          line2?: string | null
          province?: string | null
          updated_at?: string
        }
        Update: {
          city?: string | null
          country_code?: string
          created_at?: string
          created_by?: string | null
          employee_id?: string
          id?: string
          is_current?: boolean
          kind?: string
          line1?: string
          line2?: string | null
          province?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_addresses_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_addresses_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_assignments: {
        Row: {
          assignment_type: string
          branch_id: string | null
          change_reason: string | null
          company_id: string
          cost_centre_id: string | null
          created_at: string
          created_by: string | null
          department_id: string | null
          division_id: string | null
          dotted_manager_employee_id: string | null
          effective_from: string
          effective_to: string | null
          employee_id: string
          id: string
          job_grade_id: string | null
          job_title: string | null
          location_id: string | null
          manager_employee_id: string | null
          position_id: string | null
          team_id: string | null
        }
        Insert: {
          assignment_type?: string
          branch_id?: string | null
          change_reason?: string | null
          company_id: string
          cost_centre_id?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          division_id?: string | null
          dotted_manager_employee_id?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_id: string
          id?: string
          job_grade_id?: string | null
          job_title?: string | null
          location_id?: string | null
          manager_employee_id?: string | null
          position_id?: string | null
          team_id?: string | null
        }
        Update: {
          assignment_type?: string
          branch_id?: string | null
          change_reason?: string | null
          company_id?: string
          cost_centre_id?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          division_id?: string | null
          dotted_manager_employee_id?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_id?: string
          id?: string
          job_grade_id?: string | null
          job_title?: string | null
          location_id?: string | null
          manager_employee_id?: string | null
          position_id?: string | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_assignments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_division_id_fkey"
            columns: ["division_id"]
            isOneToOne: false
            referencedRelation: "divisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_dotted_manager_employee_id_fkey"
            columns: ["dotted_manager_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_assignments_dotted_manager_employee_id_fkey"
            columns: ["dotted_manager_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_job_grade_id_fkey"
            columns: ["job_grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_manager_employee_id_fkey"
            columns: ["manager_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_assignments_manager_employee_id_fkey"
            columns: ["manager_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_calendar_assignments: {
        Row: {
          calendar_id: string
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          employee_id: string
          id: string
        }
        Insert: {
          calendar_id: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_id: string
          id?: string
        }
        Update: {
          calendar_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_calendar_assignments_calendar_id_fkey"
            columns: ["calendar_id"]
            isOneToOne: false
            referencedRelation: "working_calendars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_calendar_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_calendar_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_change_requests: {
        Row: {
          applied_at: string | null
          company_id: string
          created_at: string
          current_values: Json
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          effective_date: string
          employee_id: string
          history_id: string | null
          id: string
          reason: string | null
          request_type: string
          requested_by: string
          requested_values: Json
          status: string
          updated_at: string
        }
        Insert: {
          applied_at?: string | null
          company_id: string
          created_at?: string
          current_values?: Json
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          effective_date?: string
          employee_id: string
          history_id?: string | null
          id?: string
          reason?: string | null
          request_type: string
          requested_by: string
          requested_values: Json
          status?: string
          updated_at?: string
        }
        Update: {
          applied_at?: string | null
          company_id?: string
          created_at?: string
          current_values?: Json
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          effective_date?: string
          employee_id?: string
          history_id?: string | null
          id?: string
          reason?: string | null
          request_type?: string
          requested_by?: string
          requested_values?: Json
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_change_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_change_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_change_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_change_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_change_requests_history_id_fkey"
            columns: ["history_id"]
            isOneToOne: false
            referencedRelation: "employee_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_change_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_contracts: {
        Row: {
          company_id: string
          confirmation_date: string | null
          contract_type: string
          created_at: string
          created_by: string | null
          document_id: string | null
          employee_id: string
          end_date: string | null
          id: string
          note: string | null
          notice_period_days: number | null
          probation_end: string | null
          probation_start: string | null
          start_date: string
          status: string
          updated_at: string
        }
        Insert: {
          company_id: string
          confirmation_date?: string | null
          contract_type?: string
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_id: string
          end_date?: string | null
          id?: string
          note?: string | null
          notice_period_days?: number | null
          probation_end?: string | null
          probation_start?: string | null
          start_date: string
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          confirmation_date?: string | null
          contract_type?: string
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_id?: string
          end_date?: string | null
          id?: string
          note?: string | null
          notice_period_days?: number | null
          probation_end?: string | null
          probation_start?: string | null
          start_date?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_contracts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_contracts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_contracts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_contracts_document"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_history: {
        Row: {
          approved_by: string | null
          audit_reference: string | null
          change_type: string
          company_id: string
          created_at: string
          document_id: string | null
          effective_date: string
          employee_id: string
          id: string
          new_values: Json | null
          previous_values: Json | null
          reason: string | null
          requested_by: string | null
        }
        Insert: {
          approved_by?: string | null
          audit_reference?: string | null
          change_type: string
          company_id: string
          created_at?: string
          document_id?: string | null
          effective_date?: string
          employee_id: string
          id?: string
          new_values?: Json | null
          previous_values?: Json | null
          reason?: string | null
          requested_by?: string | null
        }
        Update: {
          approved_by?: string | null
          audit_reference?: string | null
          change_type?: string
          company_id?: string
          created_at?: string
          document_id?: string | null
          effective_date?: string
          employee_id?: string
          id?: string
          new_values?: Json | null
          previous_values?: Json | null
          reason?: string | null
          requested_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_history_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_history_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_history_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_history_document"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_identity_details: {
        Row: {
          driving_licence_classes: string | null
          driving_licence_expiry: string | null
          driving_licence_number: string | null
          employee_id: string
          national_id: string | null
          passport_expiry: string | null
          passport_number: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          driving_licence_classes?: string | null
          driving_licence_expiry?: string | null
          driving_licence_number?: string | null
          employee_id: string
          national_id?: string | null
          passport_expiry?: string | null
          passport_number?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          driving_licence_classes?: string | null
          driving_licence_expiry?: string | null
          driving_licence_number?: string | null
          employee_id?: string
          national_id?: string | null
          passport_expiry?: string | null
          passport_number?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_identity_details_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_identity_details_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_import_jobs: {
        Row: {
          column_mapping: Json
          company_id: string
          created_at: string
          created_by: string
          file_name: string
          finished_at: string | null
          id: string
          kind: string
          status: string
          totals: Json
          updated_at: string
        }
        Insert: {
          column_mapping?: Json
          company_id: string
          created_at?: string
          created_by: string
          file_name: string
          finished_at?: string | null
          id?: string
          kind: string
          status?: string
          totals?: Json
          updated_at?: string
        }
        Update: {
          column_mapping?: Json
          company_id?: string
          created_at?: string
          created_by?: string
          file_name?: string
          finished_at?: string | null
          id?: string
          kind?: string
          status?: string
          totals?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_import_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_import_jobs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_import_rows: {
        Row: {
          employee_id: string | null
          errors: Json
          id: string
          job_id: string
          parsed: Json | null
          raw: Json
          row_no: number
          status: string
        }
        Insert: {
          employee_id?: string | null
          errors?: Json
          id?: string
          job_id: string
          parsed?: Json | null
          raw: Json
          row_no: number
          status?: string
        }
        Update: {
          employee_id?: string | null
          errors?: Json
          id?: string
          job_id?: string
          parsed?: Json | null
          raw?: Json
          row_no?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_import_rows_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_import_rows_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_import_rows_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "employee_import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_languages: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          language: string
          spoken_level: string
          written_level: string
        }
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          language: string
          spoken_level?: string
          written_level?: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          language?: string
          spoken_level?: string
          written_level?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_languages_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_languages_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_notes: {
        Row: {
          author_id: string
          company_id: string
          created_at: string
          employee_id: string
          id: string
          is_archived: boolean
          is_confidential: boolean
          note: string
          updated_at: string
        }
        Insert: {
          author_id: string
          company_id: string
          created_at?: string
          employee_id: string
          id?: string
          is_archived?: boolean
          is_confidential?: boolean
          note: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          company_id?: string
          created_at?: string
          employee_id?: string
          id?: string
          is_archived?: boolean
          is_confidential?: boolean
          note?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_notes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_notes_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_notes_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_qualifications: {
        Row: {
          created_at: string
          created_by: string | null
          document_id: string | null
          employee_id: string
          expiry_date: string | null
          grade: string | null
          id: string
          institution: string | null
          name: string
          qualification_type: string
          updated_at: string
          year_obtained: number | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_id: string
          expiry_date?: string | null
          grade?: string | null
          id?: string
          institution?: string | null
          name: string
          qualification_type?: string
          updated_at?: string
          year_obtained?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_id?: string
          expiry_date?: string | null
          grade?: string | null
          id?: string
          institution?: string | null
          name?: string
          qualification_type?: string
          updated_at?: string
          year_obtained?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_qualifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_qualifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_qualifications_document"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_skills: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          proficiency: number
          skill_id: string
          years_experience: number | null
        }
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          proficiency?: number
          skill_id: string
          years_experience?: number | null
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          proficiency?: number
          skill_id?: string
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          alt_phone: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          company_id: string
          created_at: string
          created_by: string | null
          current_start_date: string | null
          date_of_birth: string | null
          employee_category: string | null
          employee_number: string | null
          employment_status: string
          employment_type: string
          expected_retirement_date: string | null
          first_name: string
          gender: string
          id: string
          leave_group_code: string | null
          marital_status: string
          middle_names: string | null
          nationality: string | null
          notice_period_days: number | null
          original_hire_date: string | null
          payroll_group_code: string | null
          personal_email: string | null
          phone: string | null
          photo_path: string | null
          preferred_name: string | null
          previous_surname: string | null
          profile_id: string | null
          record_status: string
          remote_work_eligible: boolean
          shift_group_code: string | null
          standard_weekly_hours: number | null
          surname: string
          title: string | null
          updated_at: string
          updated_by: string | null
          work_email: string | null
          working_calendar_id: string | null
        }
        Insert: {
          alt_phone?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          current_start_date?: string | null
          date_of_birth?: string | null
          employee_category?: string | null
          employee_number?: string | null
          employment_status?: string
          employment_type?: string
          expected_retirement_date?: string | null
          first_name?: string
          gender?: string
          id?: string
          leave_group_code?: string | null
          marital_status?: string
          middle_names?: string | null
          nationality?: string | null
          notice_period_days?: number | null
          original_hire_date?: string | null
          payroll_group_code?: string | null
          personal_email?: string | null
          phone?: string | null
          photo_path?: string | null
          preferred_name?: string | null
          previous_surname?: string | null
          profile_id?: string | null
          record_status?: string
          remote_work_eligible?: boolean
          shift_group_code?: string | null
          standard_weekly_hours?: number | null
          surname?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          work_email?: string | null
          working_calendar_id?: string | null
        }
        Update: {
          alt_phone?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          current_start_date?: string | null
          date_of_birth?: string | null
          employee_category?: string | null
          employee_number?: string | null
          employment_status?: string
          employment_type?: string
          expected_retirement_date?: string | null
          first_name?: string
          gender?: string
          id?: string
          leave_group_code?: string | null
          marital_status?: string
          middle_names?: string | null
          nationality?: string | null
          notice_period_days?: number | null
          original_hire_date?: string | null
          payroll_group_code?: string | null
          personal_email?: string | null
          phone?: string | null
          photo_path?: string | null
          preferred_name?: string | null
          previous_surname?: string | null
          profile_id?: string | null
          record_status?: string
          remote_work_eligible?: boolean
          shift_group_code?: string | null
          standard_weekly_hours?: number | null
          surname?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          work_email?: string | null
          working_calendar_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_working_calendar_id_fkey"
            columns: ["working_calendar_id"]
            isOneToOne: false
            referencedRelation: "working_calendars"
            referencedColumns: ["id"]
          },
        ]
      }
      job_families: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_archived: boolean
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_archived?: boolean
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "job_families_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      job_grades: {
        Row: {
          annual_leave_days_override: number | null
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          id: string
          is_archived: boolean
          level_rank: number
          max_salary: number | null
          min_salary: number | null
          name: string
          notice_period_days: number | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          annual_leave_days_override?: number | null
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          is_archived?: boolean
          level_rank?: number
          max_salary?: number | null
          min_salary?: number | null
          name: string
          notice_period_days?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          annual_leave_days_override?: number | null
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          is_archived?: boolean
          level_rank?: number
          max_salary?: number | null
          min_salary?: number | null
          name?: string
          notice_period_days?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "job_grades_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      job_runs: {
        Row: {
          detail: Json
          error: string | null
          finished_at: string | null
          id: string
          job_key: string
          logical_key: string
          started_at: string
          status: string
        }
        Insert: {
          detail?: Json
          error?: string | null
          finished_at?: string | null
          id?: string
          job_key: string
          logical_key: string
          started_at?: string
          status?: string
        }
        Update: {
          detail?: Json
          error?: string | null
          finished_at?: string | null
          id?: string
          job_key?: string
          logical_key?: string
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      leave_adjustments: {
        Row: {
          amount: number
          company_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          effective_date: string
          employee_id: string
          id: string
          kind: string
          leave_type_id: string
          ledger_id: string | null
          reason: string
          requested_by: string
          status: string
        }
        Insert: {
          amount: number
          company_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          effective_date?: string
          employee_id: string
          id?: string
          kind: string
          leave_type_id: string
          ledger_id?: string | null
          reason: string
          requested_by: string
          status?: string
        }
        Update: {
          amount?: number
          company_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          effective_date?: string
          employee_id?: string
          id?: string
          kind?: string
          leave_type_id?: string
          ledger_id?: string | null
          reason?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_adjustments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_adjustments_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_adjustments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "leave_adjustments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_adjustments_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_adjustments_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "leave_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_adjustments_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_balance_projections: {
        Row: {
          accrued: number
          adjustments: number
          available: number
          carried_forward: number
          company_id: string
          employee_id: string
          encashed: number
          expired: number
          id: string
          last_txn_at: string | null
          leave_type_id: string
          leave_year_id: string
          opening: number
          pending: number
          rebuilt_at: string
          taken: number
        }
        Insert: {
          accrued?: number
          adjustments?: number
          available?: number
          carried_forward?: number
          company_id: string
          employee_id: string
          encashed?: number
          expired?: number
          id?: string
          last_txn_at?: string | null
          leave_type_id: string
          leave_year_id: string
          opening?: number
          pending?: number
          rebuilt_at?: string
          taken?: number
        }
        Update: {
          accrued?: number
          adjustments?: number
          available?: number
          carried_forward?: number
          company_id?: string
          employee_id?: string
          encashed?: number
          expired?: number
          id?: string
          last_txn_at?: string | null
          leave_type_id?: string
          leave_year_id?: string
          opening?: number
          pending?: number
          rebuilt_at?: string
          taken?: number
        }
        Relationships: [
          {
            foreignKeyName: "leave_balance_projections_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balance_projections_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "leave_balance_projections_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balance_projections_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balance_projections_leave_year_id_fkey"
            columns: ["leave_year_id"]
            isOneToOne: false
            referencedRelation: "leave_years"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_cancellations: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          reason: string
          request_id: string
          requested_at: string
          requested_by: string
          status: string
        }
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          reason: string
          request_id: string
          requested_at?: string
          requested_by: string
          status?: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          reason?: string
          request_id?: string
          requested_at?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_cancellations_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_cancellations_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "leave_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_cancellations_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_carry_forwards: {
        Row: {
          amount: number
          company_id: string
          created_at: string
          employee_id: string
          expired_ledger_id: string | null
          expiry_date: string | null
          from_year_id: string
          id: string
          leave_type_id: string
          ledger_id: string | null
          to_year_id: string
        }
        Insert: {
          amount: number
          company_id: string
          created_at?: string
          employee_id: string
          expired_ledger_id?: string | null
          expiry_date?: string | null
          from_year_id: string
          id?: string
          leave_type_id: string
          ledger_id?: string | null
          to_year_id: string
        }
        Update: {
          amount?: number
          company_id?: string
          created_at?: string
          employee_id?: string
          expired_ledger_id?: string | null
          expiry_date?: string | null
          from_year_id?: string
          id?: string
          leave_type_id?: string
          ledger_id?: string | null
          to_year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_carry_forwards_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_carry_forwards_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "leave_carry_forwards_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_carry_forwards_expired_ledger_id_fkey"
            columns: ["expired_ledger_id"]
            isOneToOne: false
            referencedRelation: "leave_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_carry_forwards_from_year_id_fkey"
            columns: ["from_year_id"]
            isOneToOne: false
            referencedRelation: "leave_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_carry_forwards_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_carry_forwards_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "leave_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_carry_forwards_to_year_id_fkey"
            columns: ["to_year_id"]
            isOneToOne: false
            referencedRelation: "leave_years"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_encashments: {
        Row: {
          amount_days: number
          company_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          employee_id: string
          id: string
          leave_type_id: string
          ledger_id: string | null
          reason: string | null
          requested_by: string
          status: string
        }
        Insert: {
          amount_days: number
          company_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          employee_id: string
          id?: string
          leave_type_id: string
          ledger_id?: string | null
          reason?: string | null
          requested_by: string
          status?: string
        }
        Update: {
          amount_days?: number
          company_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          employee_id?: string
          id?: string
          leave_type_id?: string
          ledger_id?: string | null
          reason?: string | null
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_encashments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_encashments_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_encashments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "leave_encashments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_encashments_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_encashments_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "leave_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_encashments_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_ledger: {
        Row: {
          amount: number
          approved_by: string | null
          company_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          employee_id: string
          id: string
          idempotency_key: string
          leave_type_id: string
          leave_year_id: string
          policy_rule_id: string | null
          reason: string | null
          reversal_of: string | null
          source_id: string | null
          source_type: string | null
          txn_type: string
        }
        Insert: {
          amount: number
          approved_by?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          effective_date: string
          employee_id: string
          id?: string
          idempotency_key: string
          leave_type_id: string
          leave_year_id: string
          policy_rule_id?: string | null
          reason?: string | null
          reversal_of?: string | null
          source_id?: string | null
          source_type?: string | null
          txn_type: string
        }
        Update: {
          amount?: number
          approved_by?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          effective_date?: string
          employee_id?: string
          id?: string
          idempotency_key?: string
          leave_type_id?: string
          leave_year_id?: string
          policy_rule_id?: string | null
          reason?: string | null
          reversal_of?: string | null
          source_id?: string | null
          source_type?: string | null
          txn_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_ledger_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_ledger_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "leave_ledger_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_ledger_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_ledger_leave_year_id_fkey"
            columns: ["leave_year_id"]
            isOneToOne: false
            referencedRelation: "leave_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_ledger_policy_rule_id_fkey"
            columns: ["policy_rule_id"]
            isOneToOne: false
            referencedRelation: "leave_policy_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_ledger_reversal_of_fkey"
            columns: ["reversal_of"]
            isOneToOne: false
            referencedRelation: "leave_ledger"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_policies: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string | null
          id: string
          is_archived: boolean
          leave_type_id: string
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          leave_type_id: string
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          leave_type_id?: string
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leave_policies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_policies_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_policy_assignments: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          id: string
          policy_id: string
          scope_ref: string | null
          scope_type: string
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          policy_id: string
          scope_ref?: string | null
          scope_type: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          policy_id?: string
          scope_ref?: string | null
          scope_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_policy_assignments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_policy_assignments_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "leave_policies"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_policy_rules: {
        Row: {
          accrual_amount: number
          accrual_frequency: string
          accrual_posting: string
          accrue_during_maternity: boolean
          accrue_during_probation: boolean
          accrue_during_suspension: boolean
          accrue_during_unpaid_leave: boolean
          allow_backdate_days: number
          allow_encashment: boolean
          allow_half_day: boolean
          allow_hourly: boolean
          allow_negative: boolean
          annual_entitlement_days: number | null
          carry_forward_expiry_months: number | null
          carry_forward_max_days: number
          config: Json
          count_public_holidays: boolean
          count_rest_days: boolean
          count_shutdown_days: boolean
          count_weekends: boolean
          created_at: string
          created_by: string | null
          document_required: boolean
          document_required_over_days: number | null
          effective_from: string
          effective_to: string | null
          hr_verification_required: boolean
          id: string
          max_balance_days: number | null
          max_future_days: number
          max_negative_days: number
          max_request_days: number | null
          min_request_days: number
          min_service_months: number
          notice_days: number
          partial_month_treatment: string
          policy_id: string
          reserve_on_pending: boolean
          unit: string
        }
        Insert: {
          accrual_amount?: number
          accrual_frequency?: string
          accrual_posting?: string
          accrue_during_maternity?: boolean
          accrue_during_probation?: boolean
          accrue_during_suspension?: boolean
          accrue_during_unpaid_leave?: boolean
          allow_backdate_days?: number
          allow_encashment?: boolean
          allow_half_day?: boolean
          allow_hourly?: boolean
          allow_negative?: boolean
          annual_entitlement_days?: number | null
          carry_forward_expiry_months?: number | null
          carry_forward_max_days?: number
          config?: Json
          count_public_holidays?: boolean
          count_rest_days?: boolean
          count_shutdown_days?: boolean
          count_weekends?: boolean
          created_at?: string
          created_by?: string | null
          document_required?: boolean
          document_required_over_days?: number | null
          effective_from: string
          effective_to?: string | null
          hr_verification_required?: boolean
          id?: string
          max_balance_days?: number | null
          max_future_days?: number
          max_negative_days?: number
          max_request_days?: number | null
          min_request_days?: number
          min_service_months?: number
          notice_days?: number
          partial_month_treatment?: string
          policy_id: string
          reserve_on_pending?: boolean
          unit?: string
        }
        Update: {
          accrual_amount?: number
          accrual_frequency?: string
          accrual_posting?: string
          accrue_during_maternity?: boolean
          accrue_during_probation?: boolean
          accrue_during_suspension?: boolean
          accrue_during_unpaid_leave?: boolean
          allow_backdate_days?: number
          allow_encashment?: boolean
          allow_half_day?: boolean
          allow_hourly?: boolean
          allow_negative?: boolean
          annual_entitlement_days?: number | null
          carry_forward_expiry_months?: number | null
          carry_forward_max_days?: number
          config?: Json
          count_public_holidays?: boolean
          count_rest_days?: boolean
          count_shutdown_days?: boolean
          count_weekends?: boolean
          created_at?: string
          created_by?: string | null
          document_required?: boolean
          document_required_over_days?: number | null
          effective_from?: string
          effective_to?: string | null
          hr_verification_required?: boolean
          id?: string
          max_balance_days?: number | null
          max_future_days?: number
          max_negative_days?: number
          max_request_days?: number | null
          min_request_days?: number
          min_service_months?: number
          notice_days?: number
          partial_month_treatment?: string
          policy_id?: string
          reserve_on_pending?: boolean
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_policy_rules_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "leave_policies"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_request_days: {
        Row: {
          chargeable: boolean
          day: string
          exclusion_reason: string | null
          id: string
          leave_year_id: string | null
          portion: number
          request_id: string
        }
        Insert: {
          chargeable: boolean
          day: string
          exclusion_reason?: string | null
          id?: string
          leave_year_id?: string | null
          portion: number
          request_id: string
        }
        Update: {
          chargeable?: boolean
          day?: string
          exclusion_reason?: string | null
          id?: string
          leave_year_id?: string | null
          portion?: number
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_request_days_leave_year_id_fkey"
            columns: ["leave_year_id"]
            isOneToOne: false
            referencedRelation: "leave_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_request_days_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "leave_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          company_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          document_id: string | null
          employee_id: string
          end_date: string
          end_half: string
          hours: number | null
          id: string
          leave_type_id: string
          leave_year_id: string | null
          policy_rule_id: string | null
          reason: string | null
          start_date: string
          start_half: string
          status: string
          submitted_at: string
          submitted_by: string
          total_chargeable: number
          unit: string
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          document_id?: string | null
          employee_id: string
          end_date: string
          end_half?: string
          hours?: number | null
          id?: string
          leave_type_id: string
          leave_year_id?: string | null
          policy_rule_id?: string | null
          reason?: string | null
          start_date: string
          start_half?: string
          status?: string
          submitted_at?: string
          submitted_by: string
          total_chargeable?: number
          unit?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          document_id?: string | null
          employee_id?: string
          end_date?: string
          end_half?: string
          hours?: number | null
          id?: string
          leave_type_id?: string
          leave_year_id?: string | null
          policy_rule_id?: string | null
          reason?: string | null
          start_date?: string
          start_half?: string
          status?: string
          submitted_at?: string
          submitted_by?: string
          total_chargeable?: number
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "leave_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_leave_year_id_fkey"
            columns: ["leave_year_id"]
            isOneToOne: false
            referencedRelation: "leave_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_policy_rule_id_fkey"
            columns: ["policy_rule_id"]
            isOneToOne: false
            referencedRelation: "leave_policy_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_types: {
        Row: {
          balance_source: string
          code: string
          company_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          gender_restriction: string | null
          id: string
          is_archived: boolean
          is_paid: boolean
          name: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          balance_source?: string
          code: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          gender_restriction?: string | null
          id?: string
          is_archived?: boolean
          is_paid?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          balance_source?: string
          code?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          gender_restriction?: string | null
          id?: string
          is_archived?: boolean
          is_paid?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leave_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_years: {
        Row: {
          company_id: string
          created_at: string
          end_date: string
          id: string
          label: string
          start_date: string
          status: string
        }
        Insert: {
          company_id: string
          created_at?: string
          end_date: string
          id?: string
          label: string
          start_date: string
          status?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          end_date?: string
          id?: string
          label?: string
          start_date?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_years_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          address: string | null
          city: string | null
          code: string
          company_id: string
          country_code: string
          created_at: string
          created_by: string | null
          gps_latitude: number | null
          gps_longitude: number | null
          id: string
          is_archived: boolean
          kind: string
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          address?: string | null
          city?: string | null
          code: string
          company_id: string
          country_code?: string
          created_at?: string
          created_by?: string | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string
          is_archived?: boolean
          kind?: string
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          code?: string
          company_id?: string
          country_code?: string
          created_at?: string
          created_by?: string | null
          gps_latitude?: number | null
          gps_longitude?: number | null
          id?: string
          is_archived?: boolean
          kind?: string
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "locations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      login_history: {
        Row: {
          email: string | null
          event: string
          id: string
          ip_address: string | null
          occurred_at: string
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          email?: string | null
          event: string
          id?: string
          ip_address?: string | null
          occurred_at?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          email?: string | null
          event?: string
          id?: string
          ip_address?: string | null
          occurred_at?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "login_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          attempted_at: string | null
          channel: string
          created_at: string
          error: string | null
          id: string
          notification_id: string
          provider_ref: string | null
          status: string
        }
        Insert: {
          attempted_at?: string | null
          channel: string
          created_at?: string
          error?: string | null
          id?: string
          notification_id: string
          provider_ref?: string | null
          status?: string
        }
        Update: {
          attempted_at?: string | null
          channel?: string
          created_at?: string
          error?: string | null
          id?: string
          notification_id?: string
          provider_ref?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          category: string
          email: boolean
          id: string
          in_app: boolean
          sms: boolean
          updated_at: string
          user_id: string
          whatsapp: boolean
        }
        Insert: {
          category: string
          email?: boolean
          id?: string
          in_app?: boolean
          sms?: boolean
          updated_at?: string
          user_id: string
          whatsapp?: boolean
        }
        Update: {
          category?: string
          email?: boolean
          id?: string
          in_app?: boolean
          sms?: boolean
          updated_at?: string
          user_id?: string
          whatsapp?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          action_path: string | null
          body: string
          company_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          is_read: boolean
          logical_key: string | null
          priority: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          action_path?: string | null
          body?: string
          company_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          is_read?: boolean
          logical_key?: string | null
          priority?: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          action_path?: string | null
          body?: string
          company_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          is_read?: boolean
          logical_key?: string | null
          priority?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      numbering_sequences: {
        Row: {
          company_id: string
          entity: string
          id: string
          next_value: number
          padding: number
          prefix: string
          updated_at: string
        }
        Insert: {
          company_id: string
          entity: string
          id?: string
          next_value?: number
          padding?: number
          prefix?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          entity?: string
          id?: string
          next_value?: number
          padding?: number
          prefix?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "numbering_sequences_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      organisations: {
        Row: {
          base_currency_code: string
          country_code: string
          created_at: string
          created_by: string | null
          id: string
          is_archived: boolean
          legal_name: string | null
          logo_path: string | null
          name: string
          registration_number: string | null
          tax_number: string | null
          timezone: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          base_currency_code?: string
          country_code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          legal_name?: string | null
          logo_path?: string | null
          name: string
          registration_number?: string | null
          tax_number?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          base_currency_code?: string
          country_code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          legal_name?: string | null
          logo_path?: string | null
          name?: string
          registration_number?: string | null
          tax_number?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      overtime_records: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          attendance_record_id: string | null
          company_id: string
          created_at: string
          employee_id: string
          id: string
          idempotency_key: string
          locked_by_payroll: boolean
          minutes: number
          overtime_type_id: string
          request_id: string | null
          source: string
          status: string
          work_date: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          attendance_record_id?: string | null
          company_id: string
          created_at?: string
          employee_id: string
          id?: string
          idempotency_key: string
          locked_by_payroll?: boolean
          minutes: number
          overtime_type_id: string
          request_id?: string | null
          source?: string
          status?: string
          work_date: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          attendance_record_id?: string | null
          company_id?: string
          created_at?: string
          employee_id?: string
          id?: string
          idempotency_key?: string
          locked_by_payroll?: boolean
          minutes?: number
          overtime_type_id?: string
          request_id?: string | null
          source?: string
          status?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "overtime_records_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_records_attendance_record_id_fkey"
            columns: ["attendance_record_id"]
            isOneToOne: false
            referencedRelation: "attendance_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_records_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "overtime_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_records_overtime_type_id_fkey"
            columns: ["overtime_type_id"]
            isOneToOne: false
            referencedRelation: "overtime_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_records_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "overtime_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_requests: {
        Row: {
          company_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          employee_id: string
          id: string
          overtime_type_id: string
          planned_minutes: number
          reason: string
          requested_by: string
          status: string
          work_date: string
        }
        Insert: {
          company_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          employee_id: string
          id?: string
          overtime_type_id: string
          planned_minutes: number
          reason: string
          requested_by: string
          status?: string
          work_date: string
        }
        Update: {
          company_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          employee_id?: string
          id?: string
          overtime_type_id?: string
          planned_minutes?: number
          reason?: string
          requested_by?: string
          status?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "overtime_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "overtime_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_overtime_type_id_fkey"
            columns: ["overtime_type_id"]
            isOneToOne: false
            referencedRelation: "overtime_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_types: {
        Row: {
          category: string
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          is_archived: boolean
          max_monthly_hours: number | null
          name: string
          rate_reference: number
          toil_convertible: boolean
          toil_rate: number
        }
        Insert: {
          category?: string
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          max_monthly_hours?: number | null
          name: string
          rate_reference?: number
          toil_convertible?: boolean
          toil_rate?: number
        }
        Update: {
          category?: string
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          max_monthly_hours?: number | null
          name?: string
          rate_reference?: number
          toil_convertible?: boolean
          toil_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "overtime_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          created_at: string
          description: string
          domain: string
          id: string
          is_sensitive: boolean
          key: string
        }
        Insert: {
          created_at?: string
          description?: string
          domain: string
          id?: string
          is_sensitive?: boolean
          key: string
        }
        Update: {
          created_at?: string
          description?: string
          domain?: string
          id?: string
          is_sensitive?: boolean
          key?: string
        }
        Relationships: []
      }
      position_headcount: {
        Row: {
          approved_by: string | null
          approved_count: number
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          id: string
          note: string | null
          planned_count: number
          position_id: string
        }
        Insert: {
          approved_by?: string | null
          approved_count?: number
          created_at?: string
          created_by?: string | null
          effective_from: string
          effective_to?: string | null
          id?: string
          note?: string | null
          planned_count?: number
          position_id: string
        }
        Update: {
          approved_by?: string | null
          approved_count?: number
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          note?: string | null
          planned_count?: number
          position_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "position_headcount_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      positions: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          department_id: string | null
          description: string | null
          id: string
          is_archived: boolean
          job_family_id: string | null
          job_grade_id: string | null
          reports_to_position_id: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string | null
          id?: string
          is_archived?: boolean
          job_family_id?: string | null
          job_grade_id?: string | null
          reports_to_position_id?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string | null
          id?: string
          is_archived?: boolean
          job_family_id?: string | null
          job_grade_id?: string | null
          reports_to_position_id?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "positions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "positions_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "positions_job_family_id_fkey"
            columns: ["job_family_id"]
            isOneToOne: false
            referencedRelation: "job_families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "positions_job_grade_id_fkey"
            columns: ["job_grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "positions_reports_to_position_id_fkey"
            columns: ["reports_to_position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_memberships: {
        Row: {
          created_at: string
          document_id: string | null
          employee_id: string
          expiry_date: string | null
          id: string
          member_since_year: number | null
          membership_number: string | null
          professional_body: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          document_id?: string | null
          employee_id: string
          expiry_date?: string | null
          id?: string
          member_since_year?: number | null
          membership_number?: string | null
          professional_body: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          document_id?: string | null
          employee_id?: string
          expiry_date?: string | null
          id?: string
          member_since_year?: number | null
          membership_number?: string | null
          professional_body?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_memberships_document"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_memberships_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "professional_memberships_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          deactivated_at: string | null
          deactivated_by: string | null
          email: string
          full_name: string
          id: string
          is_active: boolean
          last_login_at: string | null
          locale: string
          must_reset_password: boolean
          phone: string | null
          theme: string
          timezone: string
          updated_at: string
        }
        Insert: {
          avatar_path?: string | null
          created_at?: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          email: string
          full_name?: string
          id: string
          is_active?: boolean
          last_login_at?: string | null
          locale?: string
          must_reset_password?: boolean
          phone?: string | null
          theme?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          email?: string
          full_name?: string
          id?: string
          is_active?: boolean
          last_login_at?: string | null
          locale?: string
          must_reset_password?: boolean
          phone?: string | null
          theme?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      public_holidays: {
        Row: {
          branch_id: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          holiday_date: string
          id: string
          is_paid: boolean
          is_recurring_annual: boolean
          name: string
          organisation_id: string | null
          source: string
        }
        Insert: {
          branch_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          holiday_date: string
          id?: string
          is_paid?: boolean
          is_recurring_annual?: boolean
          name: string
          organisation_id?: string | null
          source?: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          holiday_date?: string
          id?: string
          is_paid?: boolean
          is_recurring_annual?: boolean
          name?: string
          organisation_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_holidays_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_holidays_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_holidays_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      raw_clock_events: {
        Row: {
          company_id: string
          created_at: string
          device_ref: string | null
          employee_id: string
          event_time: string
          gps_status: string | null
          id: string
          import_row_id: string | null
          kind: string
          note: string | null
          recorded_by: string | null
          source: string
        }
        Insert: {
          company_id: string
          created_at?: string
          device_ref?: string | null
          employee_id: string
          event_time: string
          gps_status?: string | null
          id?: string
          import_row_id?: string | null
          kind: string
          note?: string | null
          recorded_by?: string | null
          source?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          device_ref?: string | null
          employee_id?: string
          event_time?: string
          gps_status?: string | null
          id?: string
          import_row_id?: string | null
          kind?: string
          note?: string | null
          recorded_by?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "raw_clock_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "raw_clock_events_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "raw_clock_events_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      reporting_lines: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          id: string
          line_type: string
          position_id: string
          reports_to_position_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          line_type?: string
          position_id: string
          reports_to_position_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          line_type?: string
          position_id?: string
          reports_to_position_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reporting_lines_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporting_lines_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporting_lines_reports_to_position_id_fkey"
            columns: ["reports_to_position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      required_document_rules: {
        Row: {
          category_id: string
          company_id: string | null
          created_at: string
          created_by: string | null
          employment_type: string | null
          grace_days: number
          id: string
          is_mandatory: boolean
        }
        Insert: {
          category_id: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          employment_type?: string | null
          grace_days?: number
          id?: string
          is_mandatory?: boolean
        }
        Update: {
          category_id?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          employment_type?: string | null
          grace_days?: number
          id?: string
          is_mandatory?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "required_document_rules_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "document_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "required_document_rules_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      return_to_work_interviews: {
        Row: {
          absence_id: string
          conducted_by: string
          created_at: string
          fit_for_work: boolean
          id: string
          interview_date: string
          notes: string | null
        }
        Insert: {
          absence_id: string
          conducted_by: string
          created_at?: string
          fit_for_work?: boolean
          id?: string
          interview_date?: string
          notes?: string | null
        }
        Update: {
          absence_id?: string
          conducted_by?: string
          created_at?: string
          fit_for_work?: boolean
          id?: string
          interview_date?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "return_to_work_interviews_absence_id_fkey"
            columns: ["absence_id"]
            isOneToOne: false
            referencedRelation: "absence_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_to_work_interviews_conducted_by_fkey"
            columns: ["conducted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          granted_at: string
          granted_by: string | null
          permission_id: string
          role_id: string
        }
        Insert: {
          granted_at?: string
          granted_by?: string | null
          permission_id: string
          role_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          permission_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          key: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          key: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          key?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      roster_assignments: {
        Row: {
          created_at: string
          created_by: string | null
          employee_id: string
          id: string
          note: string | null
          roster_id: string
          shift_template_id: string | null
          status: string
          work_date: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          employee_id: string
          id?: string
          note?: string | null
          roster_id: string
          shift_template_id?: string | null
          status?: string
          work_date: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          employee_id?: string
          id?: string
          note?: string | null
          roster_id?: string
          shift_template_id?: string | null
          status?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "roster_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "roster_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_assignments_roster_id_fkey"
            columns: ["roster_id"]
            isOneToOne: false
            referencedRelation: "rosters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_assignments_shift_template_id_fkey"
            columns: ["shift_template_id"]
            isOneToOne: false
            referencedRelation: "shift_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      rosters: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          department_id: string | null
          id: string
          name: string
          period_end: string
          period_start: string
          published_at: string | null
          published_by: string | null
          status: string
          updated_at: string
          version: number
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          id?: string
          name: string
          period_end: string
          period_start: string
          published_at?: string | null
          published_by?: string | null
          status?: string
          updated_at?: string
          version?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          id?: string
          name?: string
          period_end?: string
          period_start?: string
          published_at?: string | null
          published_by?: string | null
          status?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "rosters_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rosters_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_jobs: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_enabled: boolean
          key: string
          name: string
          schedule: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_enabled?: boolean
          key: string
          name: string
          schedule: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_enabled?: boolean
          key?: string
          name?: string
          schedule?: string
          updated_at?: string
        }
        Relationships: []
      }
      security_events: {
        Row: {
          details: Json
          event_type: string
          id: string
          occurred_at: string
          severity: string
          user_id: string | null
        }
        Insert: {
          details?: Json
          event_type: string
          id?: string
          occurred_at?: string
          severity?: string
          user_id?: string | null
        }
        Update: {
          details?: Json
          event_type?: string
          id?: string
          occurred_at?: string
          severity?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "security_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_pattern_days: {
        Row: {
          day_no: number
          id: string
          pattern_id: string
          shift_template_id: string | null
        }
        Insert: {
          day_no: number
          id?: string
          pattern_id: string
          shift_template_id?: string | null
        }
        Update: {
          day_no?: number
          id?: string
          pattern_id?: string
          shift_template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shift_pattern_days_pattern_id_fkey"
            columns: ["pattern_id"]
            isOneToOne: false
            referencedRelation: "shift_patterns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_pattern_days_shift_template_id_fkey"
            columns: ["shift_template_id"]
            isOneToOne: false
            referencedRelation: "shift_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_patterns: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          cycle_days: number
          id: string
          is_archived: boolean
          name: string
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          cycle_days: number
          id?: string
          is_archived?: boolean
          name: string
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          cycle_days?: number
          id?: string
          is_archived?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_patterns_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_swap_requests: {
        Row: {
          assignment_id: string
          company_id: string
          counterpart_assignment_id: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          reason: string | null
          requested_by_employee: string
          status: string
          target_employee: string
        }
        Insert: {
          assignment_id: string
          company_id: string
          counterpart_assignment_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          reason?: string | null
          requested_by_employee: string
          status?: string
          target_employee: string
        }
        Update: {
          assignment_id?: string
          company_id?: string
          counterpart_assignment_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          reason?: string | null
          requested_by_employee?: string
          status?: string
          target_employee?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_swap_requests_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "roster_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_counterpart_assignment_id_fkey"
            columns: ["counterpart_assignment_id"]
            isOneToOne: false
            referencedRelation: "roster_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_requested_by_employee_fkey"
            columns: ["requested_by_employee"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_swap_requests_requested_by_employee_fkey"
            columns: ["requested_by_employee"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_target_employee_fkey"
            columns: ["target_employee"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_swap_requests_target_employee_fkey"
            columns: ["target_employee"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_templates: {
        Row: {
          break_minutes: number
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          crosses_midnight: boolean | null
          end_time: string
          grace_in_minutes: number
          grace_out_minutes: number
          id: string
          is_archived: boolean
          kind: string
          min_rest_hours: number
          name: string
          overtime_after_minutes: number | null
          paid_break: boolean
          start_time: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          break_minutes?: number
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          crosses_midnight?: boolean | null
          end_time: string
          grace_in_minutes?: number
          grace_out_minutes?: number
          id?: string
          is_archived?: boolean
          kind?: string
          min_rest_hours?: number
          name: string
          overtime_after_minutes?: number | null
          paid_break?: boolean
          start_time: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          break_minutes?: number
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          crosses_midnight?: boolean | null
          end_time?: string
          grace_in_minutes?: number
          grace_out_minutes?: number
          id?: string
          is_archived?: boolean
          kind?: string
          min_rest_hours?: number
          name?: string
          overtime_after_minutes?: number | null
          paid_break?: boolean
          start_time?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shift_templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      shutdown_periods: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          end_date: string
          id: string
          name: string
          start_date: string
          treat_as: string
        }
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          end_date: string
          id?: string
          name: string
          start_date: string
          treat_as?: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          end_date?: string
          id?: string
          name?: string
          start_date?: string
          treat_as?: string
        }
        Relationships: [
          {
            foreignKeyName: "shutdown_periods_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shutdown_periods_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      skills: {
        Row: {
          category: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      system_settings: {
        Row: {
          category: string
          company_id: string | null
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          id: string
          key: string
          note: string | null
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          category: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          key: string
          note?: string | null
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          category?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          key?: string
          note?: string | null
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "system_settings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          department_id: string
          id: string
          is_archived: boolean
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          department_id: string
          id?: string
          is_archived?: boolean
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          department_id?: string
          id?: string
          is_archived?: boolean
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teams_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      time_off_in_lieu_ledger: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          employee_id: string
          expiry_date: string | null
          hours: number
          id: string
          idempotency_key: string
          reason: string | null
          source_id: string | null
          source_type: string | null
          txn_type: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          employee_id: string
          expiry_date?: string | null
          hours: number
          id?: string
          idempotency_key: string
          reason?: string | null
          source_id?: string | null
          source_type?: string | null
          txn_type: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          employee_id?: string
          expiry_date?: string | null
          hours?: number
          id?: string
          idempotency_key?: string
          reason?: string | null
          source_id?: string | null
          source_type?: string | null
          txn_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_off_in_lieu_ledger_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_off_in_lieu_ledger_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "time_off_in_lieu_ledger_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      user_branch_scopes: {
        Row: {
          branch_id: string
          created_at: string
          granted_by: string | null
          id: string
          user_id: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          granted_by?: string | null
          id?: string
          user_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          granted_by?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_branch_scopes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_branch_scopes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_company_scopes: {
        Row: {
          company_id: string
          created_at: string
          granted_by: string | null
          id: string
          user_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          granted_by?: string | null
          id?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          granted_by?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_company_scopes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_company_scopes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_department_scopes: {
        Row: {
          created_at: string
          department_id: string
          granted_by: string | null
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          department_id: string
          granted_by?: string | null
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          department_id?: string
          granted_by?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_department_scopes_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_department_scopes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          assigned_by: string | null
          company_id: string | null
          created_at: string
          id: string
          role_id: string
          user_id: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          assigned_by?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          role_id: string
          user_id: string
          valid_from?: string
          valid_to?: string | null
        }
        Update: {
          assigned_by?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          role_id?: string
          user_id?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      work_experience: {
        Row: {
          created_at: string
          employee_id: string
          employer: string
          end_date: string | null
          id: string
          job_title: string
          reference_name: string | null
          reference_phone: string | null
          responsibilities: string | null
          start_date: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          employee_id: string
          employer: string
          end_date?: string | null
          id?: string
          job_title: string
          reference_name?: string | null
          reference_phone?: string | null
          responsibilities?: string | null
          start_date?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          employer?: string
          end_date?: string | null
          id?: string
          job_title?: string
          reference_name?: string | null
          reference_phone?: string | null
          responsibilities?: string | null
          start_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_experience_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "work_experience_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_actions: {
        Row: {
          acted_at: string
          action: string
          actor_id: string
          attachment_path: string | null
          comment: string | null
          delegated_from: string | null
          id: string
          instance_id: string
          step_no: number
        }
        Insert: {
          acted_at?: string
          action: string
          actor_id: string
          attachment_path?: string | null
          comment?: string | null
          delegated_from?: string | null
          id?: string
          instance_id: string
          step_no: number
        }
        Update: {
          acted_at?: string
          action?: string
          actor_id?: string
          attachment_path?: string | null
          comment?: string | null
          delegated_from?: string | null
          id?: string
          instance_id?: string
          step_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "workflow_actions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_actions_delegated_from_fkey"
            columns: ["delegated_from"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_actions_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "workflow_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_definitions: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          domain: string
          id: string
          is_active: boolean
          key: string
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          domain: string
          id?: string
          is_active?: boolean
          key: string
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          domain?: string
          id?: string
          is_active?: boolean
          key?: string
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workflow_definitions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_instances: {
        Row: {
          company_id: string
          completed_at: string | null
          created_at: string
          current_step: number
          definition_id: string
          entity_id: string
          entity_type: string
          id: string
          requested_by: string
          status: string
          updated_at: string
        }
        Insert: {
          company_id: string
          completed_at?: string | null
          created_at?: string
          current_step?: number
          definition_id: string
          entity_id: string
          entity_type: string
          id?: string
          requested_by: string
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          completed_at?: string | null
          created_at?: string
          current_step?: number
          definition_id?: string
          entity_id?: string
          entity_type?: string
          id?: string
          requested_by?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflow_instances_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_instances_definition_id_fkey"
            columns: ["definition_id"]
            isOneToOne: false
            referencedRelation: "workflow_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_instances_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_steps: {
        Row: {
          approver_role_id: string | null
          approver_type: string
          approver_user_id: string | null
          definition_id: string
          id: string
          is_optional: boolean
          mode: string
          name: string
          step_no: number
          threshold_amount: number | null
        }
        Insert: {
          approver_role_id?: string | null
          approver_type: string
          approver_user_id?: string | null
          definition_id: string
          id?: string
          is_optional?: boolean
          mode?: string
          name: string
          step_no: number
          threshold_amount?: number | null
        }
        Update: {
          approver_role_id?: string | null
          approver_type?: string
          approver_user_id?: string | null
          definition_id?: string
          id?: string
          is_optional?: boolean
          mode?: string
          name?: string
          step_no?: number
          threshold_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workflow_steps_approver_role_id_fkey"
            columns: ["approver_role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_steps_approver_user_id_fkey"
            columns: ["approver_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_steps_definition_id_fkey"
            columns: ["definition_id"]
            isOneToOne: false
            referencedRelation: "workflow_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      working_calendars: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          is_archived: boolean
          is_default: boolean
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          is_default?: boolean
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          is_default?: boolean
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "working_calendars_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      employee_profile_completion: {
        Row: {
          company_id: string | null
          completion_percent: number | null
          employee_id: string | null
        }
        Insert: {
          company_id?: string | null
          completion_percent?: never
          employee_id?: string | null
        }
        Update: {
          company_id?: string | null
          completion_percent?: never
          employee_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      allocate_number: {
        Args: { p_company_id: string; p_entity: string }
        Returns: string
      }
      apply_change_request: {
        Args: { p_decision_note?: string; p_request_id: string }
        Returns: string
      }
      calc_leave_days: {
        Args: {
          p_employee: string
          p_end: string
          p_end_half?: string
          p_leave_type: string
          p_start: string
          p_start_half?: string
        }
        Returns: {
          chargeable: boolean
          day: string
          exclusion_reason: string
          portion: number
        }[]
      }
      current_employee_id: { Args: never; Returns: string }
      current_user_permissions: {
        Args: never
        Returns: {
          permission_key: string
        }[]
      }
      decide_attendance_correction: {
        Args: { p_action: string; p_correction: string; p_note?: string }
        Returns: string
      }
      decide_leave_adjustment: {
        Args: { p_action: string; p_adjustment: string; p_note?: string }
        Returns: string
      }
      decide_leave_cancellation: {
        Args: { p_action: string; p_cancellation: string; p_note?: string }
        Returns: string
      }
      decide_leave_request: {
        Args: { p_action: string; p_note?: string; p_request: string }
        Returns: string
      }
      decide_overtime_request: {
        Args: {
          p_action: string
          p_convert_to_toil?: boolean
          p_note?: string
          p_request: string
        }
        Returns: string
      }
      decide_shift_swap: {
        Args: { p_action: string; p_note?: string; p_swap: string }
        Returns: string
      }
      detect_absences: {
        Args: { p_company?: string; p_date?: string }
        Returns: Json
      }
      finalise_attendance: {
        Args: { p_company?: string; p_date: string }
        Returns: Json
      }
      finalize_employee: {
        Args: {
          p_effective_date?: string
          p_employee_id: string
          p_reason?: string
        }
        Returns: string
      }
      get_effective_setting: {
        Args: {
          p_category: string
          p_company_id?: string
          p_key: string
          p_on_date?: string
        }
        Returns: Json
      }
      notify_user_rpc: {
        Args: {
          p_action_path?: string
          p_body?: string
          p_company_id?: string
          p_entity_id?: string
          p_entity_type?: string
          p_logical_key?: string
          p_priority?: string
          p_title: string
          p_type: string
          p_user_id: string
        }
        Returns: string
      }
      publish_roster: { Args: { p_roster: string }; Returns: Json }
      reconcile_leave_balances: {
        Args: { p_company?: string }
        Returns: {
          difference: number
          employee_id: string
          leave_type_id: string
          leave_year_id: string
          ledger_sum: number
          projected: number
        }[]
      }
      record_clock_event: {
        Args: {
          p_employee: string
          p_event_time?: string
          p_kind: string
          p_note?: string
          p_source?: string
        }
        Returns: string
      }
      record_login_event: {
        Args: { p_event: string; p_ip_address?: string; p_user_agent?: string }
        Returns: undefined
      }
      request_leave_cancellation: {
        Args: { p_reason: string; p_request: string }
        Returns: string
      }
      run_carry_forward_expiry: { Args: { p_as_of?: string }; Returns: Json }
      run_leave_accrual: {
        Args: { p_company?: string; p_dry_run?: boolean; p_period: string }
        Returns: Json
      }
      run_leave_carry_forward: {
        Args: { p_dry_run?: boolean; p_from_year: string }
        Returns: Json
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      submit_leave_request: {
        Args: {
          p_document?: string
          p_employee: string
          p_end: string
          p_end_half?: string
          p_hours?: number
          p_leave_type: string
          p_reason?: string
          p_request_id: string
          p_start: string
          p_start_half?: string
        }
        Returns: Json
      }
      toil_balance: { Args: { p_employee: string }; Returns: number }
      unread_notification_count: { Args: never; Returns: number }
      user_has_permission: { Args: { perm: string }; Returns: boolean }
      user_has_permission_in_company: {
        Args: { perm: string; target_company: string }
        Returns: boolean
      }
      write_audit_entry: {
        Args: {
          p_action: string
          p_approval_reference?: string
          p_company_id?: string
          p_correlation_id?: string
          p_entity_id?: string
          p_entity_type: string
          p_ip_address?: string
          p_new_values?: Json
          p_previous_values?: Json
          p_reason?: string
          p_session_context?: string
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  storage: {
    Tables: {
      buckets: {
        Row: {
          allowed_mime_types: string[] | null
          avif_autodetection: boolean | null
          created_at: string | null
          file_size_limit: number | null
          id: string
          name: string
          owner: string | null
          owner_id: string | null
          public: boolean | null
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string | null
        }
        Insert: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id: string
          name: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
        }
        Update: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id?: string
          name?: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
        }
        Relationships: []
      }
      buckets_analytics: {
        Row: {
          created_at: string
          deleted_at: string | null
          format: string
          id: string
          name: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      buckets_vectors: {
        Row: {
          created_at: string
          id: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      migrations: {
        Row: {
          executed_at: string | null
          hash: string
          id: number
          name: string
        }
        Insert: {
          executed_at?: string | null
          hash: string
          id: number
          name: string
        }
        Update: {
          executed_at?: string | null
          hash?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      objects: {
        Row: {
          bucket_id: string | null
          created_at: string | null
          id: string
          last_accessed_at: string | null
          metadata: Json | null
          name: string | null
          owner: string | null
          owner_id: string | null
          path_tokens: string[] | null
          updated_at: string | null
          user_metadata: Json | null
          version: string | null
        }
        Insert: {
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Update: {
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "objects_bucketId_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads: {
        Row: {
          bucket_id: string
          created_at: string
          id: string
          in_progress_size: number
          key: string
          metadata: Json | null
          owner_id: string | null
          upload_signature: string
          user_metadata: Json | null
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          id: string
          in_progress_size?: number
          key: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature: string
          user_metadata?: Json | null
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          id?: string
          in_progress_size?: number
          key?: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature?: string
          user_metadata?: Json | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads_parts: {
        Row: {
          bucket_id: string
          created_at: string
          etag: string
          id: string
          key: string
          owner_id: string | null
          part_number: number
          size: number
          upload_id: string
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          etag: string
          id?: string
          key: string
          owner_id?: string | null
          part_number: number
          size?: number
          upload_id: string
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          etag?: string
          id?: string
          key?: string
          owner_id?: string | null
          part_number?: number
          size?: number
          upload_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_parts_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "s3_multipart_uploads_parts_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "s3_multipart_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      vector_indexes: {
        Row: {
          bucket_id: string
          created_at: string
          data_type: string
          dimension: number
          distance_metric: string
          id: string
          metadata_configuration: Json | null
          name: string
          updated_at: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          data_type: string
          dimension: number
          distance_metric: string
          id?: string
          metadata_configuration?: Json | null
          name: string
          updated_at?: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          data_type?: string
          dimension?: number
          distance_metric?: string
          id?: string
          metadata_configuration?: Json | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vector_indexes_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets_vectors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      allow_any_operation: {
        Args: { expected_operations: string[] }
        Returns: boolean
      }
      allow_only_operation: {
        Args: { expected_operation: string }
        Returns: boolean
      }
      can_insert_object: {
        Args: { bucketid: string; metadata: Json; name: string; owner: string }
        Returns: undefined
      }
      extension: { Args: { name: string }; Returns: string }
      filename: { Args: { name: string }; Returns: string }
      foldername: { Args: { name: string }; Returns: string[] }
      get_common_prefix: {
        Args: { p_delimiter: string; p_key: string; p_prefix: string }
        Returns: string
      }
      get_size_by_bucket: {
        Args: never
        Returns: {
          bucket_id: string
          size: number
        }[]
      }
      list_multipart_uploads_with_delimiter: {
        Args: {
          bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_key_token?: string
          next_upload_token?: string
          prefix_param: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
        }[]
      }
      list_objects_with_delimiter: {
        Args: {
          _bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_token?: string
          prefix_param: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          created_at: string
          id: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      operation: { Args: never; Returns: string }
      search: {
        Args: {
          bucketname: string
          levels?: number
          limits?: number
          offsets?: number
          prefix: string
          search?: string
          sortcolumn?: string
          sortorder?: string
        }
        Returns: {
          created_at: string
          id: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      search_by_timestamp: {
        Args: {
          p_bucket_id: string
          p_level: number
          p_limit: number
          p_prefix: string
          p_sort_column: string
          p_sort_column_after: string
          p_sort_order: string
          p_start_after: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      search_v2: {
        Args: {
          bucket_name: string
          levels?: number
          limits?: number
          prefix: string
          sort_column?: string
          sort_column_after?: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
    }
    Enums: {
      buckettype: "STANDARD" | "ANALYTICS" | "VECTOR"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
  storage: {
    Enums: {
      buckettype: ["STANDARD", "ANALYTICS", "VECTOR"],
    },
  },
} as const
