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
      current_employee_id: { Args: never; Returns: string }
      current_user_permissions: {
        Args: never
        Returns: {
          permission_key: string
        }[]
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
      record_login_event: {
        Args: { p_event: string; p_ip_address?: string; p_user_agent?: string }
        Returns: undefined
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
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
