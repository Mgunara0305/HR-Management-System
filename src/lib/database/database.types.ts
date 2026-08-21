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
      accounting_journal_lines: {
        Row: {
          cost_centre_id: string | null
          credit: number
          debit: number
          description: string
          gl_account: string
          id: string
          journal_id: string
          line_no: number
        }
        Insert: {
          cost_centre_id?: string | null
          credit?: number
          debit?: number
          description: string
          gl_account: string
          id?: string
          journal_id: string
          line_no: number
        }
        Update: {
          cost_centre_id?: string | null
          credit?: number
          debit?: number
          description?: string
          gl_account?: string
          id?: string
          journal_id?: string
          line_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "accounting_journal_lines_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_journal_lines_journal_id_fkey"
            columns: ["journal_id"]
            isOneToOne: false
            referencedRelation: "accounting_journals"
            referencedColumns: ["id"]
          },
        ]
      }
      accounting_journals: {
        Row: {
          company_id: string
          created_at: string
          generated_by: string | null
          id: string
          journal_date: string
          reference: string
          run_id: string
          status: string
          total_credit: number
          total_debit: number
        }
        Insert: {
          company_id: string
          created_at?: string
          generated_by?: string | null
          id?: string
          journal_date: string
          reference: string
          run_id: string
          status?: string
          total_credit?: number
          total_debit?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          generated_by?: string | null
          id?: string
          journal_date?: string
          reference?: string
          run_id?: string
          status?: string
          total_credit?: number
          total_debit?: number
        }
        Relationships: [
          {
            foreignKeyName: "accounting_journals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_journals_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          company_id: string | null
          id: string
          is_archived: boolean
          last_message_at: string | null
          started_at: string
          title: string | null
          user_id: string
        }
        Insert: {
          company_id?: string | null
          id?: string
          is_archived?: boolean
          last_message_at?: string | null
          started_at?: string
          title?: string | null
          user_id: string
        }
        Update: {
          company_id?: string | null
          id?: string
          is_archived?: boolean
          last_message_at?: string | null
          started_at?: string
          title?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_feedback: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          message_id: string
          rating: string
          user_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          message_id: string
          rating: string
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          message_id?: string
          rating?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_feedback_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "ai_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          data_categories: string[] | null
          id: string
          latency_ms: number | null
          provenance: Json | null
          refusal_reason: string | null
          refused: boolean
          role: string
          tokens_used: number | null
        }
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          data_categories?: string[] | null
          id?: string
          latency_ms?: number | null
          provenance?: Json | null
          refusal_reason?: string | null
          refused?: boolean
          role: string
          tokens_used?: number | null
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          data_categories?: string[] | null
          id?: string
          latency_ms?: number | null
          provenance?: Json | null
          refusal_reason?: string | null
          refused?: boolean
          role?: string
          tokens_used?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_refusal_patterns: {
        Row: {
          category: string
          created_at: string
          description: string
          example: string
          guidance: string
          id: string
          is_active: boolean
          pattern: string
          priority: number
        }
        Insert: {
          category: string
          created_at?: string
          description: string
          example: string
          guidance: string
          id?: string
          is_active?: boolean
          pattern: string
          priority?: number
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          example?: string
          guidance?: string
          id?: string
          is_active?: boolean
          pattern?: string
          priority?: number
        }
        Relationships: []
      }
      ai_tool_calls: {
        Row: {
          arguments: Json | null
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          message_id: string
          row_count: number | null
          succeeded: boolean
          tool_code: string
        }
        Insert: {
          arguments?: Json | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          message_id: string
          row_count?: number | null
          succeeded?: boolean
          tool_code: string
        }
        Update: {
          arguments?: Json | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          message_id?: string
          row_count?: number | null
          succeeded?: boolean
          tool_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_tool_calls_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "ai_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tool_calls_tool_code_fkey"
            columns: ["tool_code"]
            isOneToOne: false
            referencedRelation: "ai_tools"
            referencedColumns: ["code"]
          },
        ]
      }
      ai_tools: {
        Row: {
          code: string
          created_at: string
          data_category: string
          description: string
          function_name: string
          is_enabled: boolean
          name: string
          parameters: Json
          returns_individuals: boolean
        }
        Insert: {
          code: string
          created_at?: string
          data_category: string
          description: string
          function_name: string
          is_enabled?: boolean
          name: string
          parameters?: Json
          returns_individuals?: boolean
        }
        Update: {
          code?: string
          created_at?: string
          data_category?: string
          description?: string
          function_name?: string
          is_enabled?: boolean
          name?: string
          parameters?: Json
          returns_individuals?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "ai_tools_data_category_fkey"
            columns: ["data_category"]
            isOneToOne: false
            referencedRelation: "data_categories"
            referencedColumns: ["code"]
          },
        ]
      }
      application_screenings: {
        Row: {
          application_id: string
          created_at: string
          id: string
          meets_minimum: boolean
          notes: string | null
          outcome: string
          reject_reason: string | null
          score: number | null
          screened_at: string
          screened_by: string | null
        }
        Insert: {
          application_id: string
          created_at?: string
          id?: string
          meets_minimum?: boolean
          notes?: string | null
          outcome?: string
          reject_reason?: string | null
          score?: number | null
          screened_at?: string
          screened_by?: string | null
        }
        Update: {
          application_id?: string
          created_at?: string
          id?: string
          meets_minimum?: boolean
          notes?: string | null
          outcome?: string
          reject_reason?: string | null
          score?: number | null
          screened_at?: string
          screened_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "application_screenings_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      application_stage_history: {
        Row: {
          application_id: string
          from_stage_id: string | null
          from_status: string | null
          id: string
          moved_at: string
          moved_by: string | null
          note: string | null
          to_stage_id: string | null
          to_status: string | null
        }
        Insert: {
          application_id: string
          from_stage_id?: string | null
          from_status?: string | null
          id?: string
          moved_at?: string
          moved_by?: string | null
          note?: string | null
          to_stage_id?: string | null
          to_status?: string | null
        }
        Update: {
          application_id?: string
          from_stage_id?: string | null
          from_status?: string | null
          id?: string
          moved_at?: string
          moved_by?: string | null
          note?: string | null
          to_stage_id?: string | null
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "application_stage_history_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_stage_history_from_stage_id_fkey"
            columns: ["from_stage_id"]
            isOneToOne: false
            referencedRelation: "recruitment_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_stage_history_to_stage_id_fkey"
            columns: ["to_stage_id"]
            isOneToOne: false
            referencedRelation: "recruitment_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          applied_at: string
          candidate_id: string
          company_id: string
          converted_employee_id: string | null
          cover_note: string | null
          created_at: string
          created_by: string | null
          cv_document_id: string | null
          id: string
          overall_score: number | null
          reference: string | null
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          screening_score: number | null
          stage_id: string | null
          status: string
          updated_at: string
          updated_by: string | null
          vacancy_id: string
          withdrawn_at: string | null
        }
        Insert: {
          applied_at?: string
          candidate_id: string
          company_id: string
          converted_employee_id?: string | null
          cover_note?: string | null
          created_at?: string
          created_by?: string | null
          cv_document_id?: string | null
          id?: string
          overall_score?: number | null
          reference?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          screening_score?: number | null
          stage_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          vacancy_id: string
          withdrawn_at?: string | null
        }
        Update: {
          applied_at?: string
          candidate_id?: string
          company_id?: string
          converted_employee_id?: string | null
          cover_note?: string | null
          created_at?: string
          created_by?: string | null
          cv_document_id?: string | null
          id?: string
          overall_score?: number | null
          reference?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          screening_score?: number | null
          stage_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          vacancy_id?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "applications_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_converted_employee_id_fkey"
            columns: ["converted_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "applications_converted_employee_id_fkey"
            columns: ["converted_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_cv_document_id_fkey"
            columns: ["cv_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "recruitment_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_vacancy_id_fkey"
            columns: ["vacancy_id"]
            isOneToOne: false
            referencedRelation: "vacancies"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_assignments: {
        Row: {
          acknowledged_at: string | null
          acknowledgement_note: string | null
          asset_id: string
          company_id: string
          condition_on_issue: string
          condition_on_return: string | null
          created_at: string
          employee_id: string
          expected_return_date: string | null
          id: string
          issued_by: string | null
          issued_on: string
          purpose: string | null
          received_by: string | null
          return_note: string | null
          returned_on: string | null
          status: string
          updated_at: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledgement_note?: string | null
          asset_id: string
          company_id: string
          condition_on_issue?: string
          condition_on_return?: string | null
          created_at?: string
          employee_id: string
          expected_return_date?: string | null
          id?: string
          issued_by?: string | null
          issued_on?: string
          purpose?: string | null
          received_by?: string | null
          return_note?: string | null
          returned_on?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledgement_note?: string | null
          asset_id?: string
          company_id?: string
          condition_on_issue?: string
          condition_on_return?: string | null
          created_at?: string
          employee_id?: string
          expected_return_date?: string | null
          id?: string
          issued_by?: string | null
          issued_on?: string
          purpose?: string | null
          received_by?: string | null
          return_note?: string | null
          returned_on?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_assignments_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_assignments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "asset_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_categories: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          description: string | null
          id: string
          is_archived: boolean
          name: string
          requires_return: boolean
          updated_at: string
          useful_life_months: number | null
        }
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          name: string
          requires_return?: boolean
          updated_at?: string
          useful_life_months?: number | null
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          requires_return?: boolean
          updated_at?: string
          useful_life_months?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "asset_categories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_incidents: {
        Row: {
          asset_id: string
          assignment_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string | null
          decided_at: string | null
          decided_by: string | null
          description: string
          employee_acknowledged_at: string | null
          employee_id: string | null
          employee_statement: string | null
          estimated_cost: number | null
          id: string
          incident_type: string
          occurred_on: string
          police_reference: string | null
          recovery_amount: number | null
          recovery_decision: string
          recovery_reason: string | null
          reported_on: string
          status: string
          updated_at: string
        }
        Insert: {
          asset_id: string
          assignment_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decided_at?: string | null
          decided_by?: string | null
          description: string
          employee_acknowledged_at?: string | null
          employee_id?: string | null
          employee_statement?: string | null
          estimated_cost?: number | null
          id?: string
          incident_type: string
          occurred_on?: string
          police_reference?: string | null
          recovery_amount?: number | null
          recovery_decision?: string
          recovery_reason?: string | null
          reported_on?: string
          status?: string
          updated_at?: string
        }
        Update: {
          asset_id?: string
          assignment_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decided_at?: string | null
          decided_by?: string | null
          description?: string
          employee_acknowledged_at?: string | null
          employee_id?: string | null
          employee_statement?: string | null
          estimated_cost?: number | null
          id?: string
          incident_type?: string
          occurred_on?: string
          police_reference?: string | null
          recovery_amount?: number | null
          recovery_decision?: string
          recovery_reason?: string | null
          reported_on?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_incidents_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_incidents_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "asset_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_incidents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_incidents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "asset_incidents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      assets: {
        Row: {
          asset_tag: string
          branch_id: string | null
          category_id: string
          company_id: string
          condition: string
          created_at: string
          created_by: string | null
          currency_code: string | null
          department_id: string | null
          description: string | null
          disposal_reason: string | null
          disposed_on: string | null
          id: string
          make: string | null
          model: string | null
          name: string
          notes: string | null
          purchase_cost: number | null
          purchase_date: string | null
          serial_number: string | null
          status: string
          supplier: string | null
          updated_at: string
          updated_by: string | null
          warranty_expires_on: string | null
        }
        Insert: {
          asset_tag: string
          branch_id?: string | null
          category_id: string
          company_id: string
          condition?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          department_id?: string | null
          description?: string | null
          disposal_reason?: string | null
          disposed_on?: string | null
          id?: string
          make?: string | null
          model?: string | null
          name: string
          notes?: string | null
          purchase_cost?: number | null
          purchase_date?: string | null
          serial_number?: string | null
          status?: string
          supplier?: string | null
          updated_at?: string
          updated_by?: string | null
          warranty_expires_on?: string | null
        }
        Update: {
          asset_tag?: string
          branch_id?: string | null
          category_id?: string
          company_id?: string
          condition?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          department_id?: string | null
          description?: string | null
          disposal_reason?: string | null
          disposed_on?: string | null
          id?: string
          make?: string | null
          model?: string | null
          name?: string
          notes?: string | null
          purchase_cost?: number | null
          purchase_date?: string | null
          serial_number?: string | null
          status?: string
          supplier?: string | null
          updated_at?: string
          updated_by?: string | null
          warranty_expires_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assets_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assets_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "asset_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assets_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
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
      background_checks: {
        Row: {
          application_id: string
          check_type: string
          completed_at: string | null
          created_at: string
          document_id: string | null
          id: string
          outcome_note: string | null
          provider: string | null
          recorded_by: string | null
          requested_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          application_id: string
          check_type: string
          completed_at?: string | null
          created_at?: string
          document_id?: string | null
          id?: string
          outcome_note?: string | null
          provider?: string | null
          recorded_by?: string | null
          requested_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          application_id?: string
          check_type?: string
          completed_at?: string | null
          created_at?: string
          document_id?: string | null
          id?: string
          outcome_note?: string | null
          provider?: string | null
          recorded_by?: string | null
          requested_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "background_checks_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "background_checks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_payment_batches: {
        Row: {
          company_id: string
          confirmed_at: string | null
          currency_code: string
          format: string
          generated_at: string
          generated_by: string | null
          id: string
          item_count: number
          payment_date: string
          reference: string
          run_id: string
          status: string
          total_amount: number
        }
        Insert: {
          company_id: string
          confirmed_at?: string | null
          currency_code?: string
          format?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          item_count?: number
          payment_date: string
          reference: string
          run_id: string
          status?: string
          total_amount?: number
        }
        Update: {
          company_id?: string
          confirmed_at?: string | null
          currency_code?: string
          format?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          item_count?: number
          payment_date?: string
          reference?: string
          run_id?: string
          status?: string
          total_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "bank_payment_batches_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_payment_batches_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_payment_items: {
        Row: {
          account_name: string
          account_number: string
          amount: number
          bank_name: string | null
          batch_id: string
          branch_code: string | null
          created_at: string
          employee_id: string
          id: string
          reference: string | null
        }
        Insert: {
          account_name: string
          account_number: string
          amount: number
          bank_name?: string | null
          batch_id: string
          branch_code?: string | null
          created_at?: string
          employee_id: string
          id?: string
          reference?: string | null
        }
        Update: {
          account_name?: string
          account_number?: string
          amount?: number
          bank_name?: string | null
          batch_id?: string
          branch_code?: string | null
          created_at?: string
          employee_id?: string
          id?: string
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bank_payment_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "bank_payment_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_payment_items_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "bank_payment_items_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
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
      benefit_plans: {
        Row: {
          benefit_type_id: string
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          deduction_type_id: string | null
          earning_type_id: string | null
          effective_from: string
          effective_to: string | null
          employee_amount: number
          employee_percent: number | null
          employer_amount: number
          employer_percent: number | null
          id: string
          is_archived: boolean
          name: string
          provider: string | null
          waiting_period_months: number
        }
        Insert: {
          benefit_type_id: string
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deduction_type_id?: string | null
          earning_type_id?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_amount?: number
          employee_percent?: number | null
          employer_amount?: number
          employer_percent?: number | null
          id?: string
          is_archived?: boolean
          name: string
          provider?: string | null
          waiting_period_months?: number
        }
        Update: {
          benefit_type_id?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deduction_type_id?: string | null
          earning_type_id?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_amount?: number
          employee_percent?: number | null
          employer_amount?: number
          employer_percent?: number | null
          id?: string
          is_archived?: boolean
          name?: string
          provider?: string | null
          waiting_period_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "benefit_plans_benefit_type_id_fkey"
            columns: ["benefit_type_id"]
            isOneToOne: false
            referencedRelation: "benefit_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "benefit_plans_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "benefit_plans_deduction_type_id_fkey"
            columns: ["deduction_type_id"]
            isOneToOne: false
            referencedRelation: "deduction_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "benefit_plans_earning_type_id_fkey"
            columns: ["earning_type_id"]
            isOneToOne: false
            referencedRelation: "earning_types"
            referencedColumns: ["id"]
          },
        ]
      }
      benefit_types: {
        Row: {
          category: string
          code: string
          company_id: string | null
          created_at: string
          created_by: string | null
          id: string
          is_archived: boolean
          name: string
        }
        Insert: {
          category?: string
          code: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          name: string
        }
        Update: {
          category?: string
          code?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "benefit_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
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
      calibration_adjustments: {
        Row: {
          adjusted_at: string
          adjusted_by: string | null
          adjusted_score: number
          delta: number | null
          id: string
          previous_score: number | null
          reason: string
          review_id: string
          session_id: string
        }
        Insert: {
          adjusted_at?: string
          adjusted_by?: string | null
          adjusted_score: number
          delta?: number | null
          id?: string
          previous_score?: number | null
          reason: string
          review_id: string
          session_id: string
        }
        Update: {
          adjusted_at?: string
          adjusted_by?: string | null
          adjusted_score?: number
          delta?: number | null
          id?: string
          previous_score?: number | null
          reason?: string
          review_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calibration_adjustments_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "performance_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calibration_adjustments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "calibration_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      calibration_participants: {
        Row: {
          employee_id: string
          id: string
          role: string
          session_id: string
        }
        Insert: {
          employee_id: string
          id?: string
          role?: string
          session_id: string
        }
        Update: {
          employee_id?: string
          id?: string
          role?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calibration_participants_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "calibration_participants_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calibration_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "calibration_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      calibration_sessions: {
        Row: {
          company_id: string
          comparison_basis: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          cycle_id: string
          department_id: string | null
          facilitator_employee_id: string | null
          grade_id: string | null
          id: string
          name: string
          notes: string | null
          scheduled_for: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id: string
          comparison_basis?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          cycle_id: string
          department_id?: string | null
          facilitator_employee_id?: string | null
          grade_id?: string | null
          id?: string
          name: string
          notes?: string | null
          scheduled_for?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          comparison_basis?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          cycle_id?: string
          department_id?: string | null
          facilitator_employee_id?: string | null
          grade_id?: string | null
          id?: string
          name?: string
          notes?: string | null
          scheduled_for?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calibration_sessions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calibration_sessions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calibration_sessions_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calibration_sessions_facilitator_employee_id_fkey"
            columns: ["facilitator_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "calibration_sessions_facilitator_employee_id_fkey"
            columns: ["facilitator_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calibration_sessions_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
        ]
      }
      candidates: {
        Row: {
          address: string | null
          company_id: string
          consent_at: string | null
          consent_given: boolean
          created_at: string
          created_by: string | null
          current_employer: string | null
          current_job_title: string | null
          date_of_birth: string | null
          do_not_hire: boolean
          do_not_hire_reason: string | null
          email: string | null
          employee_id: string | null
          first_name: string
          gender: string | null
          highest_qualification: string | null
          id: string
          is_internal: boolean
          linkedin_url: string | null
          national_id: string | null
          nationality: string | null
          notes: string | null
          notice_period: string | null
          phone: string | null
          reference: string | null
          referred_by_employee_id: string | null
          retention_until: string | null
          source: string
          surname: string
          updated_at: string
          updated_by: string | null
          years_experience: number | null
        }
        Insert: {
          address?: string | null
          company_id: string
          consent_at?: string | null
          consent_given?: boolean
          created_at?: string
          created_by?: string | null
          current_employer?: string | null
          current_job_title?: string | null
          date_of_birth?: string | null
          do_not_hire?: boolean
          do_not_hire_reason?: string | null
          email?: string | null
          employee_id?: string | null
          first_name: string
          gender?: string | null
          highest_qualification?: string | null
          id?: string
          is_internal?: boolean
          linkedin_url?: string | null
          national_id?: string | null
          nationality?: string | null
          notes?: string | null
          notice_period?: string | null
          phone?: string | null
          reference?: string | null
          referred_by_employee_id?: string | null
          retention_until?: string | null
          source?: string
          surname: string
          updated_at?: string
          updated_by?: string | null
          years_experience?: number | null
        }
        Update: {
          address?: string | null
          company_id?: string
          consent_at?: string | null
          consent_given?: boolean
          created_at?: string
          created_by?: string | null
          current_employer?: string | null
          current_job_title?: string | null
          date_of_birth?: string | null
          do_not_hire?: boolean
          do_not_hire_reason?: string | null
          email?: string | null
          employee_id?: string | null
          first_name?: string
          gender?: string | null
          highest_qualification?: string | null
          id?: string
          is_internal?: boolean
          linkedin_url?: string | null
          national_id?: string | null
          nationality?: string | null
          notes?: string | null
          notice_period?: string | null
          phone?: string | null
          reference?: string | null
          referred_by_employee_id?: string | null
          retention_until?: string | null
          source?: string
          surname?: string
          updated_at?: string
          updated_by?: string | null
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "candidates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidates_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "candidates_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidates_referred_by_employee_id_fkey"
            columns: ["referred_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "candidates_referred_by_employee_id_fkey"
            columns: ["referred_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      career_paths: {
        Row: {
          company_id: string
          created_at: string
          description: string | null
          from_grade_id: string | null
          from_position_id: string | null
          id: string
          is_archived: boolean
          name: string
          requirements: string | null
          to_grade_id: string | null
          to_position_id: string | null
          typical_years: number | null
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          description?: string | null
          from_grade_id?: string | null
          from_position_id?: string | null
          id?: string
          is_archived?: boolean
          name: string
          requirements?: string | null
          to_grade_id?: string | null
          to_position_id?: string | null
          typical_years?: number | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          description?: string | null
          from_grade_id?: string | null
          from_position_id?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          requirements?: string | null
          to_grade_id?: string | null
          to_position_id?: string | null
          typical_years?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "career_paths_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "career_paths_from_grade_id_fkey"
            columns: ["from_grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "career_paths_from_position_id_fkey"
            columns: ["from_position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "career_paths_to_grade_id_fkey"
            columns: ["to_grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "career_paths_to_position_id_fkey"
            columns: ["to_position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      clearance_items: {
        Row: {
          amount_outstanding: number | null
          area: string
          clearance_note: string | null
          cleared_at: string | null
          cleared_by: string | null
          created_at: string
          currency_code: string | null
          detail: string | null
          id: string
          is_mandatory: boolean
          item: string
          offboarding_id: string
          owner_employee_id: string | null
          source: string
          source_id: string | null
          status: string
          updated_at: string
          waiver_reason: string | null
        }
        Insert: {
          amount_outstanding?: number | null
          area: string
          clearance_note?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          created_at?: string
          currency_code?: string | null
          detail?: string | null
          id?: string
          is_mandatory?: boolean
          item: string
          offboarding_id: string
          owner_employee_id?: string | null
          source?: string
          source_id?: string | null
          status?: string
          updated_at?: string
          waiver_reason?: string | null
        }
        Update: {
          amount_outstanding?: number | null
          area?: string
          clearance_note?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          created_at?: string
          currency_code?: string | null
          detail?: string | null
          id?: string
          is_mandatory?: boolean
          item?: string
          offboarding_id?: string
          owner_employee_id?: string | null
          source?: string
          source_id?: string | null
          status?: string
          updated_at?: string
          waiver_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clearance_items_offboarding_id_fkey"
            columns: ["offboarding_id"]
            isOneToOne: false
            referencedRelation: "offboarding_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clearance_items_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "clearance_items_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      commissioning_blocker_types: {
        Row: {
          affected_function: string
          blocks_approval: boolean
          blocks_bank_file: boolean
          blocks_calculation: boolean
          blocks_expense_payment: boolean
          blocks_go_live: boolean
          blocks_journals: boolean
          blocks_locking: boolean
          blocks_payment_marking: boolean
          blocks_payslips: boolean
          blocks_statutory_reporting: boolean
          code: string
          created_at: string
          intake_category: string
          intake_sequence: number
          owner_role: string
          required_evidence: string
          required_input: string
          resolution_criteria: string
          secondary_intake_category: string | null
          severity: string
          title: string
        }
        Insert: {
          affected_function: string
          blocks_approval?: boolean
          blocks_bank_file?: boolean
          blocks_calculation?: boolean
          blocks_expense_payment?: boolean
          blocks_go_live?: boolean
          blocks_journals?: boolean
          blocks_locking?: boolean
          blocks_payment_marking?: boolean
          blocks_payslips?: boolean
          blocks_statutory_reporting?: boolean
          code: string
          created_at?: string
          intake_category: string
          intake_sequence?: number
          owner_role: string
          required_evidence: string
          required_input: string
          resolution_criteria: string
          secondary_intake_category?: string | null
          severity: string
          title: string
        }
        Update: {
          affected_function?: string
          blocks_approval?: boolean
          blocks_bank_file?: boolean
          blocks_calculation?: boolean
          blocks_expense_payment?: boolean
          blocks_go_live?: boolean
          blocks_journals?: boolean
          blocks_locking?: boolean
          blocks_payment_marking?: boolean
          blocks_payslips?: boolean
          blocks_statutory_reporting?: boolean
          code?: string
          created_at?: string
          intake_category?: string
          intake_sequence?: number
          owner_role?: string
          required_evidence?: string
          required_input?: string
          resolution_criteria?: string
          secondary_intake_category?: string | null
          severity?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "commissioning_blocker_types_intake_fkey"
            columns: ["intake_category"]
            isOneToOne: false
            referencedRelation: "commissioning_intake_categories"
            referencedColumns: ["code"]
          },
        ]
      }
      commissioning_documents: {
        Row: {
          company_id: string | null
          created_at: string
          external_url: string | null
          id: string
          issuing_body: string | null
          kind: string
          notes: string | null
          physical_location: string | null
          published_on: string | null
          reference: string
          storage_path: string | null
          title: string
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          external_url?: string | null
          id?: string
          issuing_body?: string | null
          kind: string
          notes?: string | null
          physical_location?: string | null
          published_on?: string | null
          reference: string
          storage_path?: string | null
          title: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          external_url?: string | null
          id?: string
          issuing_body?: string | null
          kind?: string
          notes?: string | null
          physical_location?: string | null
          published_on?: string | null
          reference?: string
          storage_path?: string | null
          title?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commissioning_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      commissioning_intake_categories: {
        Row: {
          blocked_by: string | null
          code: string
          created_at: string
          description: string
          owner_role: string
          sequence: number
          title: string
        }
        Insert: {
          blocked_by?: string | null
          code: string
          created_at?: string
          description: string
          owner_role: string
          sequence: number
          title: string
        }
        Update: {
          blocked_by?: string | null
          code?: string
          created_at?: string
          description?: string
          owner_role?: string
          sequence?: number
          title?: string
        }
        Relationships: []
      }
      commissioning_overrides: {
        Row: {
          authorised_at: string
          authorised_by: string
          created_at: string
          expires_on: string
          id: string
          reason: string
          revoked_at: string | null
          revoked_by: string | null
          rule_set_id: string | null
          scope: string
          travel_kind: string | null
          travel_ref: string | null
          waives: string
        }
        Insert: {
          authorised_at?: string
          authorised_by: string
          created_at?: string
          expires_on: string
          id?: string
          reason: string
          revoked_at?: string | null
          revoked_by?: string | null
          rule_set_id?: string | null
          scope?: string
          travel_kind?: string | null
          travel_ref?: string | null
          waives?: string
        }
        Update: {
          authorised_at?: string
          authorised_by?: string
          created_at?: string
          expires_on?: string
          id?: string
          reason?: string
          revoked_at?: string | null
          revoked_by?: string | null
          rule_set_id?: string | null
          scope?: string
          travel_kind?: string | null
          travel_ref?: string | null
          waives?: string
        }
        Relationships: [
          {
            foreignKeyName: "commissioning_overrides_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "statutory_rule_sets"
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
          parent_company_id: string | null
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
          parent_company_id?: string | null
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
          parent_company_id?: string | null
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
          {
            foreignKeyName: "companies_parent_company_id_fkey"
            columns: ["parent_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_closure: {
        Row: {
          ancestor_id: string
          depth: number
          descendant_id: string
        }
        Insert: {
          ancestor_id: string
          depth: number
          descendant_id: string
        }
        Update: {
          ancestor_id?: string
          depth?: number
          descendant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_closure_ancestor_id_fkey"
            columns: ["ancestor_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_closure_descendant_id_fkey"
            columns: ["descendant_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      competencies: {
        Row: {
          category: string | null
          code: string
          description: string | null
          framework_id: string
          id: string
          is_archived: boolean
          name: string
          sort_order: number
          weight: number
        }
        Insert: {
          category?: string | null
          code: string
          description?: string | null
          framework_id: string
          id?: string
          is_archived?: boolean
          name: string
          sort_order?: number
          weight?: number
        }
        Update: {
          category?: string | null
          code?: string
          description?: string | null
          framework_id?: string
          id?: string
          is_archived?: boolean
          name?: string
          sort_order?: number
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "competencies_framework_id_fkey"
            columns: ["framework_id"]
            isOneToOne: false
            referencedRelation: "competency_frameworks"
            referencedColumns: ["id"]
          },
        ]
      }
      competency_assignments: {
        Row: {
          company_id: string | null
          created_at: string
          department_id: string | null
          framework_id: string
          grade_id: string | null
          id: string
          position_id: string | null
          priority: number
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          department_id?: string | null
          framework_id: string
          grade_id?: string | null
          id?: string
          position_id?: string | null
          priority?: number
        }
        Update: {
          company_id?: string | null
          created_at?: string
          department_id?: string | null
          framework_id?: string
          grade_id?: string | null
          id?: string
          position_id?: string | null
          priority?: number
        }
        Relationships: [
          {
            foreignKeyName: "competency_assignments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competency_assignments_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competency_assignments_framework_id_fkey"
            columns: ["framework_id"]
            isOneToOne: false
            referencedRelation: "competency_frameworks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competency_assignments_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competency_assignments_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      competency_frameworks: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          description: string | null
          id: string
          is_archived: boolean
          name: string
          updated_at: string
        }
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "competency_frameworks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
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
      critical_roles: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          criticality: string
          department_id: string | null
          employee_id: string | null
          id: string
          impact_if_vacant: string | null
          is_archived: boolean
          minimum_successors: number
          position_id: string | null
          reason: string | null
          review_due: string | null
          title: string
          updated_at: string
          updated_by: string | null
          vacancy_risk: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          criticality?: string
          department_id?: string | null
          employee_id?: string | null
          id?: string
          impact_if_vacant?: string | null
          is_archived?: boolean
          minimum_successors?: number
          position_id?: string | null
          reason?: string | null
          review_due?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
          vacancy_risk?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          criticality?: string
          department_id?: string | null
          employee_id?: string | null
          id?: string
          impact_if_vacant?: string | null
          is_archived?: boolean
          minimum_successors?: number
          position_id?: string | null
          reason?: string | null
          review_due?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
          vacancy_risk?: string
        }
        Relationships: [
          {
            foreignKeyName: "critical_roles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "critical_roles_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "critical_roles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "critical_roles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "critical_roles_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      data_categories: {
        Row: {
          ai_accessible: boolean
          code: string
          created_at: string
          description: string
          name: string
          required_permission: string | null
          sensitivity: string
        }
        Insert: {
          ai_accessible?: boolean
          code: string
          created_at?: string
          description: string
          name: string
          required_permission?: string | null
          sensitivity?: string
        }
        Update: {
          ai_accessible?: boolean
          code?: string
          created_at?: string
          description?: string
          name?: string
          required_permission?: string | null
          sensitivity?: string
        }
        Relationships: []
      }
      deduction_types: {
        Row: {
          category: string
          code: string
          company_id: string | null
          created_at: string
          created_by: string | null
          employer_matched: boolean
          gl_account: string | null
          id: string
          is_archived: boolean
          is_system: boolean
          name: string
          priority: number
          reduces_taxable: boolean
        }
        Insert: {
          category?: string
          code: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          employer_matched?: boolean
          gl_account?: string | null
          id?: string
          is_archived?: boolean
          is_system?: boolean
          name: string
          priority?: number
          reduces_taxable?: boolean
        }
        Update: {
          category?: string
          code?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          employer_matched?: boolean
          gl_account?: string | null
          id?: string
          is_archived?: boolean
          is_system?: boolean
          name?: string
          priority?: number
          reduces_taxable?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "deduction_types_company_id_fkey"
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
      disciplinary_allegations: {
        Row: {
          allegation: string
          case_id: string
          created_at: string
          created_by: string | null
          detail: string | null
          employee_response: string | null
          finding: string | null
          finding_reason: string | null
          id: string
          notified_at: string | null
          notified_method: string | null
          policy_clause: string | null
          policy_version_id: string | null
          responded_at: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          allegation: string
          case_id: string
          created_at?: string
          created_by?: string | null
          detail?: string | null
          employee_response?: string | null
          finding?: string | null
          finding_reason?: string | null
          id?: string
          notified_at?: string | null
          notified_method?: string | null
          policy_clause?: string | null
          policy_version_id?: string | null
          responded_at?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          allegation?: string
          case_id?: string
          created_at?: string
          created_by?: string | null
          detail?: string | null
          employee_response?: string | null
          finding?: string | null
          finding_reason?: string | null
          id?: string
          notified_at?: string | null
          notified_method?: string | null
          policy_clause?: string | null
          policy_version_id?: string | null
          responded_at?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disciplinary_allegations_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "disciplinary_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_allegations_policy_version_id_fkey"
            columns: ["policy_version_id"]
            isOneToOne: false
            referencedRelation: "policy_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      disciplinary_appeals: {
        Row: {
          case_id: string
          chair_employee_id: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          document_id: string | null
          grounds: string
          hearing_date: string | null
          id: string
          lodged_by: string | null
          lodged_on: string
          outcome: string | null
          outcome_reason: string | null
          sanction_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          case_id: string
          chair_employee_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          document_id?: string | null
          grounds: string
          hearing_date?: string | null
          id?: string
          lodged_by?: string | null
          lodged_on?: string
          outcome?: string | null
          outcome_reason?: string | null
          sanction_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          case_id?: string
          chair_employee_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          document_id?: string | null
          grounds?: string
          hearing_date?: string | null
          id?: string
          lodged_by?: string | null
          lodged_on?: string
          outcome?: string | null
          outcome_reason?: string | null
          sanction_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disciplinary_appeals_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "disciplinary_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_appeals_chair_employee_id_fkey"
            columns: ["chair_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_appeals_chair_employee_id_fkey"
            columns: ["chair_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_appeals_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_appeals_sanction_id_fkey"
            columns: ["sanction_id"]
            isOneToOne: false
            referencedRelation: "disciplinary_sanctions"
            referencedColumns: ["id"]
          },
        ]
      }
      disciplinary_cases: {
        Row: {
          category: string
          chair_employee_id: string | null
          closed_at: string | null
          closed_by: string | null
          company_id: string
          created_at: string
          created_by: string | null
          employee_id: string
          hr_adviser_employee_id: string | null
          id: string
          incident_date: string | null
          investigator_employee_id: string | null
          outcome_summary: string | null
          reference: string | null
          reported_by: string | null
          reported_on: string
          severity: string
          status: string
          summary: string
          suspension_end: string | null
          suspension_is_paid: boolean | null
          suspension_start: string | null
          updated_at: string
          updated_by: string | null
          withdrawn_reason: string | null
        }
        Insert: {
          category?: string
          chair_employee_id?: string | null
          closed_at?: string | null
          closed_by?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          employee_id: string
          hr_adviser_employee_id?: string | null
          id?: string
          incident_date?: string | null
          investigator_employee_id?: string | null
          outcome_summary?: string | null
          reference?: string | null
          reported_by?: string | null
          reported_on?: string
          severity?: string
          status?: string
          summary: string
          suspension_end?: string | null
          suspension_is_paid?: boolean | null
          suspension_start?: string | null
          updated_at?: string
          updated_by?: string | null
          withdrawn_reason?: string | null
        }
        Update: {
          category?: string
          chair_employee_id?: string | null
          closed_at?: string | null
          closed_by?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          employee_id?: string
          hr_adviser_employee_id?: string | null
          id?: string
          incident_date?: string | null
          investigator_employee_id?: string | null
          outcome_summary?: string | null
          reference?: string | null
          reported_by?: string | null
          reported_on?: string
          severity?: string
          status?: string
          summary?: string
          suspension_end?: string | null
          suspension_is_paid?: boolean | null
          suspension_start?: string | null
          updated_at?: string
          updated_by?: string | null
          withdrawn_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "disciplinary_cases_chair_employee_id_fkey"
            columns: ["chair_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_cases_chair_employee_id_fkey"
            columns: ["chair_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_cases_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_cases_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_cases_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_cases_hr_adviser_employee_id_fkey"
            columns: ["hr_adviser_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_cases_hr_adviser_employee_id_fkey"
            columns: ["hr_adviser_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_cases_investigator_employee_id_fkey"
            columns: ["investigator_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_cases_investigator_employee_id_fkey"
            columns: ["investigator_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      disciplinary_hearings: {
        Row: {
          absence_justification: string | null
          adjourned_reason: string | null
          case_id: string
          chair_employee_id: string | null
          companion_name: string | null
          companion_offered: boolean
          created_at: string
          created_by: string | null
          employee_attended: boolean | null
          employee_notified_at: string | null
          hearing_number: number
          hr_present_employee_id: string | null
          id: string
          location: string | null
          minutes: string | null
          minutes_document_id: string | null
          non_attendance_reason: string | null
          notice_document_id: string | null
          proceeded_in_absence: boolean
          scheduled_for: string
          status: string
          updated_at: string
        }
        Insert: {
          absence_justification?: string | null
          adjourned_reason?: string | null
          case_id: string
          chair_employee_id?: string | null
          companion_name?: string | null
          companion_offered?: boolean
          created_at?: string
          created_by?: string | null
          employee_attended?: boolean | null
          employee_notified_at?: string | null
          hearing_number?: number
          hr_present_employee_id?: string | null
          id?: string
          location?: string | null
          minutes?: string | null
          minutes_document_id?: string | null
          non_attendance_reason?: string | null
          notice_document_id?: string | null
          proceeded_in_absence?: boolean
          scheduled_for: string
          status?: string
          updated_at?: string
        }
        Update: {
          absence_justification?: string | null
          adjourned_reason?: string | null
          case_id?: string
          chair_employee_id?: string | null
          companion_name?: string | null
          companion_offered?: boolean
          created_at?: string
          created_by?: string | null
          employee_attended?: boolean | null
          employee_notified_at?: string | null
          hearing_number?: number
          hr_present_employee_id?: string | null
          id?: string
          location?: string | null
          minutes?: string | null
          minutes_document_id?: string | null
          non_attendance_reason?: string | null
          notice_document_id?: string | null
          proceeded_in_absence?: boolean
          scheduled_for?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disciplinary_hearings_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "disciplinary_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_hearings_chair_employee_id_fkey"
            columns: ["chair_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_hearings_chair_employee_id_fkey"
            columns: ["chair_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_hearings_hr_present_employee_id_fkey"
            columns: ["hr_present_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_hearings_hr_present_employee_id_fkey"
            columns: ["hr_present_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_hearings_minutes_document_id_fkey"
            columns: ["minutes_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_hearings_notice_document_id_fkey"
            columns: ["notice_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      disciplinary_investigations: {
        Row: {
          case_id: string
          completed_on: string | null
          created_at: string
          created_by: string | null
          findings: string | null
          id: string
          investigator_employee_id: string | null
          recommendation: string | null
          report_document_id: string | null
          started_on: string
          terms_of_reference: string | null
          updated_at: string
        }
        Insert: {
          case_id: string
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          findings?: string | null
          id?: string
          investigator_employee_id?: string | null
          recommendation?: string | null
          report_document_id?: string | null
          started_on?: string
          terms_of_reference?: string | null
          updated_at?: string
        }
        Update: {
          case_id?: string
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          findings?: string | null
          id?: string
          investigator_employee_id?: string | null
          recommendation?: string | null
          report_document_id?: string | null
          started_on?: string
          terms_of_reference?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disciplinary_investigations_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "disciplinary_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_investigations_investigator_employee_id_fkey"
            columns: ["investigator_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_investigations_investigator_employee_id_fkey"
            columns: ["investigator_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_investigations_report_document_id_fkey"
            columns: ["report_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      disciplinary_sanctions: {
        Row: {
          case_id: string
          company_id: string
          created_at: string
          decided_by: string | null
          decided_by_employee_id: string | null
          document_id: string | null
          effective_from: string
          employee_acknowledged_at: string | null
          employee_id: string
          expires_on: string | null
          hearing_id: string | null
          id: string
          issued_on: string
          reason: string
          revoked_at: string | null
          revoked_reason: string | null
          sanction_type_id: string
          status: string
          updated_at: string
        }
        Insert: {
          case_id: string
          company_id: string
          created_at?: string
          decided_by?: string | null
          decided_by_employee_id?: string | null
          document_id?: string | null
          effective_from?: string
          employee_acknowledged_at?: string | null
          employee_id: string
          expires_on?: string | null
          hearing_id?: string | null
          id?: string
          issued_on?: string
          reason: string
          revoked_at?: string | null
          revoked_reason?: string | null
          sanction_type_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          case_id?: string
          company_id?: string
          created_at?: string
          decided_by?: string | null
          decided_by_employee_id?: string | null
          document_id?: string | null
          effective_from?: string
          employee_acknowledged_at?: string | null
          employee_id?: string
          expires_on?: string | null
          hearing_id?: string | null
          id?: string
          issued_on?: string
          reason?: string
          revoked_at?: string | null
          revoked_reason?: string | null
          sanction_type_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disciplinary_sanctions_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "disciplinary_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_sanctions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_sanctions_decided_by_employee_id_fkey"
            columns: ["decided_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_sanctions_decided_by_employee_id_fkey"
            columns: ["decided_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_sanctions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_sanctions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "disciplinary_sanctions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_sanctions_hearing_id_fkey"
            columns: ["hearing_id"]
            isOneToOne: false
            referencedRelation: "disciplinary_hearings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disciplinary_sanctions_sanction_type_id_fkey"
            columns: ["sanction_type_id"]
            isOneToOne: false
            referencedRelation: "sanction_types"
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
      earning_types: {
        Row: {
          affects_pension: boolean
          affects_social_security: boolean
          category: string
          code: string
          company_id: string | null
          created_at: string
          created_by: string | null
          gl_account: string | null
          id: string
          is_archived: boolean
          is_recurring_default: boolean
          is_taxable: boolean
          name: string
          prorate_on_partial_period: boolean
          sort_order: number
          taxable_portion: number
        }
        Insert: {
          affects_pension?: boolean
          affects_social_security?: boolean
          category?: string
          code: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          gl_account?: string | null
          id?: string
          is_archived?: boolean
          is_recurring_default?: boolean
          is_taxable?: boolean
          name: string
          prorate_on_partial_period?: boolean
          sort_order?: number
          taxable_portion?: number
        }
        Update: {
          affects_pension?: boolean
          affects_social_security?: boolean
          category?: string
          code?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          gl_account?: string | null
          id?: string
          is_archived?: boolean
          is_recurring_default?: boolean
          is_taxable?: boolean
          name?: string
          prorate_on_partial_period?: boolean
          sort_order?: number
          taxable_portion?: number
        }
        Relationships: [
          {
            foreignKeyName: "earning_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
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
      employee_bank_accounts: {
        Row: {
          account_name: string
          account_number: string
          account_type: string
          bank_name: string
          branch_code: string | null
          branch_name: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          employee_id: string
          id: string
          is_archived: boolean
          is_primary: boolean
          is_verified: boolean
          split_percent: number | null
          swift_code: string | null
          updated_at: string
          updated_by: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          account_name: string
          account_number: string
          account_type?: string
          bank_name: string
          branch_code?: string | null
          branch_name?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          employee_id: string
          id?: string
          is_archived?: boolean
          is_primary?: boolean
          is_verified?: boolean
          split_percent?: number | null
          swift_code?: string | null
          updated_at?: string
          updated_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          account_name?: string
          account_number?: string
          account_type?: string
          bank_name?: string
          branch_code?: string | null
          branch_name?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          employee_id?: string
          id?: string
          is_archived?: boolean
          is_primary?: boolean
          is_verified?: boolean
          split_percent?: number | null
          swift_code?: string | null
          updated_at?: string
          updated_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_bank_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_bank_accounts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_bank_accounts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_benefits: {
        Row: {
          benefit_plan_id: string
          company_id: string
          created_at: string
          created_by: string | null
          dependants_count: number
          effective_from: string
          effective_to: string | null
          employee_amount_override: number | null
          employee_id: string
          employer_amount_override: number | null
          id: string
          status: string
        }
        Insert: {
          benefit_plan_id: string
          company_id: string
          created_at?: string
          created_by?: string | null
          dependants_count?: number
          effective_from?: string
          effective_to?: string | null
          employee_amount_override?: number | null
          employee_id: string
          employer_amount_override?: number | null
          id?: string
          status?: string
        }
        Update: {
          benefit_plan_id?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          dependants_count?: number
          effective_from?: string
          effective_to?: string | null
          employee_amount_override?: number | null
          employee_id?: string
          employer_amount_override?: number | null
          id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_benefits_benefit_plan_id_fkey"
            columns: ["benefit_plan_id"]
            isOneToOne: false
            referencedRelation: "benefit_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_benefits_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_benefits_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_benefits_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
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
      employee_career_interests: {
        Row: {
          aspiration: string | null
          career_path_id: string | null
          created_at: string
          employee_id: string
          expressed_on: string
          id: string
          mobility: string | null
          target_position_id: string | null
          updated_at: string
        }
        Insert: {
          aspiration?: string | null
          career_path_id?: string | null
          created_at?: string
          employee_id: string
          expressed_on?: string
          id?: string
          mobility?: string | null
          target_position_id?: string | null
          updated_at?: string
        }
        Update: {
          aspiration?: string | null
          career_path_id?: string | null
          created_at?: string
          employee_id?: string
          expressed_on?: string
          id?: string
          mobility?: string | null
          target_position_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_career_interests_career_path_id_fkey"
            columns: ["career_path_id"]
            isOneToOne: false
            referencedRelation: "career_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_career_interests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_career_interests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_career_interests_target_position_id_fkey"
            columns: ["target_position_id"]
            isOneToOne: false
            referencedRelation: "positions"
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
      employee_compensation: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          basic_salary: number
          change_reason: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          effective_from: string
          effective_to: string | null
          employee_id: string
          hourly_divisor: number | null
          id: string
          pay_frequency: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          basic_salary: number
          change_reason?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          effective_from: string
          effective_to?: string | null
          employee_id: string
          hourly_divisor?: number | null
          id?: string
          pay_frequency?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          basic_salary?: number
          change_reason?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          effective_from?: string
          effective_to?: string | null
          employee_id?: string
          hourly_divisor?: number | null
          id?: string
          pay_frequency?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_compensation_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_compensation_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_compensation_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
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
      employee_goals: {
        Row: {
          actual_value: number | null
          agreed_at: string | null
          agreed_by: string | null
          category: string | null
          company_id: string
          created_at: string
          created_by: string | null
          cycle_id: string
          description: string | null
          due_date: string | null
          employee_id: string
          goal_type: string
          id: string
          measure: string | null
          parent_goal_id: string | null
          progress_percent: number | null
          sort_order: number
          start_date: string | null
          status: string
          target_value: number | null
          title: string
          unit: string | null
          updated_at: string
          updated_by: string | null
          weight: number
        }
        Insert: {
          actual_value?: number | null
          agreed_at?: string | null
          agreed_by?: string | null
          category?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          cycle_id: string
          description?: string | null
          due_date?: string | null
          employee_id: string
          goal_type?: string
          id?: string
          measure?: string | null
          parent_goal_id?: string | null
          progress_percent?: number | null
          sort_order?: number
          start_date?: string | null
          status?: string
          target_value?: number | null
          title: string
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
          weight?: number
        }
        Update: {
          actual_value?: number | null
          agreed_at?: string | null
          agreed_by?: string | null
          category?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          cycle_id?: string
          description?: string | null
          due_date?: string | null
          employee_id?: string
          goal_type?: string
          id?: string
          measure?: string | null
          parent_goal_id?: string | null
          progress_percent?: number | null
          sort_order?: number
          start_date?: string | null
          status?: string
          target_value?: number | null
          title?: string
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "employee_goals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_goals_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_goals_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_goals_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_goals_parent_goal_id_fkey"
            columns: ["parent_goal_id"]
            isOneToOne: false
            referencedRelation: "employee_goals"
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
      employee_loans: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          balance: number
          company_id: string
          created_at: string
          currency_code: string
          decision_note: string | null
          document_id: string | null
          employee_id: string
          end_date: string | null
          guarantor_contact: string | null
          guarantor_name: string | null
          id: string
          instalment_amount: number
          interest_method: string
          interest_rate_percent: number
          loan_type_id: string
          principal: number
          purpose: string | null
          reference: string
          requested_by: string
          start_date: string
          status: string
          term_months: number
          total_repayable: number
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          balance?: number
          company_id: string
          created_at?: string
          currency_code?: string
          decision_note?: string | null
          document_id?: string | null
          employee_id: string
          end_date?: string | null
          guarantor_contact?: string | null
          guarantor_name?: string | null
          id?: string
          instalment_amount: number
          interest_method?: string
          interest_rate_percent?: number
          loan_type_id: string
          principal: number
          purpose?: string | null
          reference: string
          requested_by: string
          start_date: string
          status?: string
          term_months: number
          total_repayable: number
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          balance?: number
          company_id?: string
          created_at?: string
          currency_code?: string
          decision_note?: string | null
          document_id?: string | null
          employee_id?: string
          end_date?: string | null
          guarantor_contact?: string | null
          guarantor_name?: string | null
          id?: string
          instalment_amount?: number
          interest_method?: string
          interest_rate_percent?: number
          loan_type_id?: string
          principal?: number
          purpose?: string | null
          reference?: string
          requested_by?: string
          start_date?: string
          status?: string
          term_months?: number
          total_repayable?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_loans_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_loans_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_loans_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_loans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_loans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_loans_loan_type_id_fkey"
            columns: ["loan_type_id"]
            isOneToOne: false
            referencedRelation: "loan_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_loans_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
      employee_payroll_assignments: {
        Row: {
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          employee_id: string
          id: string
          payroll_group_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_id: string
          id?: string
          payroll_group_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_id?: string
          id?: string
          payroll_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_payroll_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_payroll_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_payroll_assignments_payroll_group_id_fkey"
            columns: ["payroll_group_id"]
            isOneToOne: false
            referencedRelation: "payroll_groups"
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
      employee_recurring_deductions: {
        Row: {
          amount: number | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          deduction_type_id: string
          effective_from: string
          effective_to: string | null
          employee_id: string
          id: string
          note: string | null
          percent_of_basic: number | null
        }
        Insert: {
          amount?: number | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deduction_type_id: string
          effective_from?: string
          effective_to?: string | null
          employee_id: string
          id?: string
          note?: string | null
          percent_of_basic?: number | null
        }
        Update: {
          amount?: number | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deduction_type_id?: string
          effective_from?: string
          effective_to?: string | null
          employee_id?: string
          id?: string
          note?: string | null
          percent_of_basic?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_recurring_deductions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_recurring_deductions_deduction_type_id_fkey"
            columns: ["deduction_type_id"]
            isOneToOne: false
            referencedRelation: "deduction_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_recurring_deductions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_recurring_deductions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_recurring_earnings: {
        Row: {
          amount: number | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          earning_type_id: string
          effective_from: string
          effective_to: string | null
          employee_id: string
          id: string
          note: string | null
          percent_of_basic: number | null
        }
        Insert: {
          amount?: number | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          earning_type_id: string
          effective_from?: string
          effective_to?: string | null
          employee_id: string
          id?: string
          note?: string | null
          percent_of_basic?: number | null
        }
        Update: {
          amount?: number | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          earning_type_id?: string
          effective_from?: string
          effective_to?: string | null
          employee_id?: string
          id?: string
          note?: string | null
          percent_of_basic?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_recurring_earnings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_recurring_earnings_earning_type_id_fkey"
            columns: ["earning_type_id"]
            isOneToOne: false
            referencedRelation: "earning_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_recurring_earnings_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_recurring_earnings_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_skills: {
        Row: {
          assessed_by: string | null
          assessed_on: string | null
          assessment_method: string | null
          certificate_number: string | null
          certified_on: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          current_level: number | null
          document_id: string | null
          employee_id: string
          evidence_note: string | null
          expires_on: string | null
          id: string
          skill_id: string
          updated_at: string
          updated_by: string | null
          years_experience: number | null
        }
        Insert: {
          assessed_by?: string | null
          assessed_on?: string | null
          assessment_method?: string | null
          certificate_number?: string | null
          certified_on?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          current_level?: number | null
          document_id?: string | null
          employee_id: string
          evidence_note?: string | null
          expires_on?: string | null
          id?: string
          skill_id: string
          updated_at?: string
          updated_by?: string | null
          years_experience?: number | null
        }
        Update: {
          assessed_by?: string | null
          assessed_on?: string | null
          assessment_method?: string | null
          certificate_number?: string | null
          certified_on?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          current_level?: number | null
          document_id?: string | null
          employee_id?: string
          evidence_note?: string | null
          expires_on?: string | null
          id?: string
          skill_id?: string
          updated_at?: string
          updated_by?: string | null
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_skills_assessed_by_fkey"
            columns: ["assessed_by"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_skills_assessed_by_fkey"
            columns: ["assessed_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_skills_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_skills_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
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
      employee_statutory_credits: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          credit_type_id: string
          effective_from: string
          effective_to: string | null
          employee_id: string
          evidence_document_id: string | null
          id: string
          note: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          credit_type_id: string
          effective_from: string
          effective_to?: string | null
          employee_id: string
          evidence_document_id?: string | null
          id?: string
          note?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          credit_type_id?: string
          effective_from?: string
          effective_to?: string | null
          employee_id?: string
          evidence_document_id?: string | null
          id?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_statutory_credits_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_statutory_credits_credit_type_id_fkey"
            columns: ["credit_type_id"]
            isOneToOne: false
            referencedRelation: "statutory_credit_types"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "employee_statutory_credits_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_statutory_credits_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_statutory_credits_evidence_document_id_fkey"
            columns: ["evidence_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_statutory_details: {
        Row: {
          company_id: string
          employee_id: string
          medical_aid_number: string | null
          medical_aid_scheme: string | null
          pension_number: string | null
          pension_scheme: string | null
          social_security_number: string | null
          tax_directive_rate: number | null
          tax_number: string | null
          tax_status: string
          union_member: boolean
          union_name: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id: string
          employee_id: string
          medical_aid_number?: string | null
          medical_aid_scheme?: string | null
          pension_number?: string | null
          pension_scheme?: string | null
          social_security_number?: string | null
          tax_directive_rate?: number | null
          tax_number?: string | null
          tax_status?: string
          union_member?: boolean
          union_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          employee_id?: string
          medical_aid_number?: string | null
          medical_aid_scheme?: string | null
          pension_number?: string | null
          pension_scheme?: string | null
          social_security_number?: string | null
          tax_directive_rate?: number | null
          tax_number?: string | null
          tax_status?: string
          union_member?: boolean
          union_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_statutory_details_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_statutory_details_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_statutory_details_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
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
      exchange_rates: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          from_currency: string
          id: string
          rate: number
          source: string | null
          to_currency: string
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          effective_from: string
          effective_to?: string | null
          from_currency: string
          id?: string
          rate: number
          source?: string | null
          to_currency: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          from_currency?: string
          id?: string
          rate?: number
          source?: string | null
          to_currency?: string
        }
        Relationships: [
          {
            foreignKeyName: "exchange_rates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      exit_interviews: {
        Row: {
          company_id: string
          conducted_by_employee_id: string | null
          conducted_on: string | null
          created_at: string
          created_by: string | null
          declined: boolean
          document_id: string | null
          employee_id: string
          id: string
          management_feedback: string | null
          names_individuals: boolean
          offboarding_id: string
          primary_reason: string | null
          share_with_manager: boolean
          suggestions: string | null
          updated_at: string
          what_did_not: string | null
          what_worked: string | null
          would_recommend: boolean | null
          would_return: boolean | null
        }
        Insert: {
          company_id: string
          conducted_by_employee_id?: string | null
          conducted_on?: string | null
          created_at?: string
          created_by?: string | null
          declined?: boolean
          document_id?: string | null
          employee_id: string
          id?: string
          management_feedback?: string | null
          names_individuals?: boolean
          offboarding_id: string
          primary_reason?: string | null
          share_with_manager?: boolean
          suggestions?: string | null
          updated_at?: string
          what_did_not?: string | null
          what_worked?: string | null
          would_recommend?: boolean | null
          would_return?: boolean | null
        }
        Update: {
          company_id?: string
          conducted_by_employee_id?: string | null
          conducted_on?: string | null
          created_at?: string
          created_by?: string | null
          declined?: boolean
          document_id?: string | null
          employee_id?: string
          id?: string
          management_feedback?: string | null
          names_individuals?: boolean
          offboarding_id?: string
          primary_reason?: string | null
          share_with_manager?: boolean
          suggestions?: string | null
          updated_at?: string
          what_did_not?: string | null
          what_worked?: string | null
          would_recommend?: boolean | null
          would_return?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "exit_interviews_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exit_interviews_conducted_by_employee_id_fkey"
            columns: ["conducted_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "exit_interviews_conducted_by_employee_id_fkey"
            columns: ["conducted_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exit_interviews_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exit_interviews_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "exit_interviews_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exit_interviews_offboarding_id_fkey"
            columns: ["offboarding_id"]
            isOneToOne: true
            referencedRelation: "offboarding_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          description: string | null
          gl_account: string | null
          id: string
          is_archived: boolean
          is_taxable: boolean
          max_per_claim: number | null
          name: string
          receipt_threshold: number | null
          requires_receipt: boolean
          updated_at: string
        }
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          gl_account?: string | null
          id?: string
          is_archived?: boolean
          is_taxable?: boolean
          max_per_claim?: number | null
          name: string
          receipt_threshold?: number | null
          requires_receipt?: boolean
          updated_at?: string
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          gl_account?: string | null
          id?: string
          is_archived?: boolean
          is_taxable?: boolean
          max_per_claim?: number | null
          name?: string
          receipt_threshold?: number | null
          requires_receipt?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_claims: {
        Row: {
          advance_offset: number
          approved_at: string | null
          approved_by: string | null
          claim_period_end: string | null
          claim_period_start: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          decision_note: string | null
          employee_id: string
          id: string
          net_payable: number
          paid_on: string | null
          payment_reference: string | null
          payroll_run_id: string | null
          reference: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          title: string
          total_approved: number
          total_claimed: number
          travel_request_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          advance_offset?: number
          approved_at?: string | null
          approved_by?: string | null
          claim_period_end?: string | null
          claim_period_start?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code: string
          decision_note?: string | null
          employee_id: string
          id?: string
          net_payable?: number
          paid_on?: string | null
          payment_reference?: string | null
          payroll_run_id?: string | null
          reference?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          title: string
          total_approved?: number
          total_claimed?: number
          travel_request_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          advance_offset?: number
          approved_at?: string | null
          approved_by?: string | null
          claim_period_end?: string | null
          claim_period_start?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          decision_note?: string | null
          employee_id?: string
          id?: string
          net_payable?: number
          paid_on?: string | null
          payment_reference?: string | null
          payroll_run_id?: string | null
          reference?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          title?: string
          total_approved?: number
          total_claimed?: number
          travel_request_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expense_claims_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_claims_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "expense_claims_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_claims_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_claims_travel_request_id_fkey"
            columns: ["travel_request_id"]
            isOneToOne: false
            referencedRelation: "travel_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_lines: {
        Row: {
          amount_approved: number | null
          amount_claimed: number
          amount_in_claim_currency: number | null
          category_id: string
          claim_id: string
          created_at: string
          currency_code: string
          description: string
          distance_km: number | null
          duplicate_of_line_id: string | null
          exchange_rate: number | null
          expense_date: string
          id: string
          is_duplicate_suspected: boolean
          journey_from: string | null
          journey_to: string | null
          line_type: string
          merchant: string | null
          mileage_rate_id: string | null
          per_diem_days: number | null
          per_diem_rate_id: string | null
          receipt_document_id: string | null
          review_note: string | null
          updated_at: string
          vehicle_registration: string | null
        }
        Insert: {
          amount_approved?: number | null
          amount_claimed: number
          amount_in_claim_currency?: number | null
          category_id: string
          claim_id: string
          created_at?: string
          currency_code: string
          description: string
          distance_km?: number | null
          duplicate_of_line_id?: string | null
          exchange_rate?: number | null
          expense_date: string
          id?: string
          is_duplicate_suspected?: boolean
          journey_from?: string | null
          journey_to?: string | null
          line_type?: string
          merchant?: string | null
          mileage_rate_id?: string | null
          per_diem_days?: number | null
          per_diem_rate_id?: string | null
          receipt_document_id?: string | null
          review_note?: string | null
          updated_at?: string
          vehicle_registration?: string | null
        }
        Update: {
          amount_approved?: number | null
          amount_claimed?: number
          amount_in_claim_currency?: number | null
          category_id?: string
          claim_id?: string
          created_at?: string
          currency_code?: string
          description?: string
          distance_km?: number | null
          duplicate_of_line_id?: string | null
          exchange_rate?: number | null
          expense_date?: string
          id?: string
          is_duplicate_suspected?: boolean
          journey_from?: string | null
          journey_to?: string | null
          line_type?: string
          merchant?: string | null
          mileage_rate_id?: string | null
          per_diem_days?: number | null
          per_diem_rate_id?: string | null
          receipt_document_id?: string | null
          review_note?: string | null
          updated_at?: string
          vehicle_registration?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expense_lines_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_lines_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "expense_claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_lines_duplicate_of_line_id_fkey"
            columns: ["duplicate_of_line_id"]
            isOneToOne: false
            referencedRelation: "expense_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_lines_mileage_rate_id_fkey"
            columns: ["mileage_rate_id"]
            isOneToOne: false
            referencedRelation: "mileage_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_lines_per_diem_rate_id_fkey"
            columns: ["per_diem_rate_id"]
            isOneToOne: false
            referencedRelation: "per_diem_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_lines_receipt_document_id_fkey"
            columns: ["receipt_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      final_settlements: {
        Row: {
          advance_recovery: number
          approved_at: string | null
          approved_by: string | null
          asset_recovery: number
          calculated_at: string | null
          calculation_note: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          employee_acknowledged_at: string | null
          employee_id: string
          gross_payable: number
          id: string
          leave_days_paid: number
          leave_payment: number
          loan_recovery: number
          net_payable: number
          notice_payment: number
          offboarding_id: string
          other_deductions: number
          other_deductions_note: string | null
          other_payments: number
          other_payments_note: string | null
          outstanding_salary: number
          paid_on: string | null
          payment_reference: string | null
          payroll_run_id: string | null
          severance_payment: number
          status: string
          total_deductions: number
          updated_at: string
        }
        Insert: {
          advance_recovery?: number
          approved_at?: string | null
          approved_by?: string | null
          asset_recovery?: number
          calculated_at?: string | null
          calculation_note?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code: string
          employee_acknowledged_at?: string | null
          employee_id: string
          gross_payable?: number
          id?: string
          leave_days_paid?: number
          leave_payment?: number
          loan_recovery?: number
          net_payable?: number
          notice_payment?: number
          offboarding_id: string
          other_deductions?: number
          other_deductions_note?: string | null
          other_payments?: number
          other_payments_note?: string | null
          outstanding_salary?: number
          paid_on?: string | null
          payment_reference?: string | null
          payroll_run_id?: string | null
          severance_payment?: number
          status?: string
          total_deductions?: number
          updated_at?: string
        }
        Update: {
          advance_recovery?: number
          approved_at?: string | null
          approved_by?: string | null
          asset_recovery?: number
          calculated_at?: string | null
          calculation_note?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          employee_acknowledged_at?: string | null
          employee_id?: string
          gross_payable?: number
          id?: string
          leave_days_paid?: number
          leave_payment?: number
          loan_recovery?: number
          net_payable?: number
          notice_payment?: number
          offboarding_id?: string
          other_deductions?: number
          other_deductions_note?: string | null
          other_payments?: number
          other_payments_note?: string | null
          outstanding_salary?: number
          paid_on?: string | null
          payment_reference?: string | null
          payroll_run_id?: string | null
          severance_payment?: number
          status?: string
          total_deductions?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "final_settlements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "final_settlements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "final_settlements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "final_settlements_offboarding_id_fkey"
            columns: ["offboarding_id"]
            isOneToOne: true
            referencedRelation: "offboarding_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "final_settlements_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      generated_letters: {
        Row: {
          addressed_to: string | null
          approved_at: string | null
          approved_by: string | null
          company_id: string
          created_at: string
          document_id: string | null
          employee_id: string
          id: string
          issued_at: string | null
          issued_by: string | null
          merge_values: Json | null
          purpose: string | null
          reference: string | null
          rendered_body: string
          requested_by: string | null
          status: string
          subject: string | null
          template_version_id: string
          updated_at: string
          void_reason: string | null
        }
        Insert: {
          addressed_to?: string | null
          approved_at?: string | null
          approved_by?: string | null
          company_id: string
          created_at?: string
          document_id?: string | null
          employee_id: string
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          merge_values?: Json | null
          purpose?: string | null
          reference?: string | null
          rendered_body: string
          requested_by?: string | null
          status?: string
          subject?: string | null
          template_version_id: string
          updated_at?: string
          void_reason?: string | null
        }
        Update: {
          addressed_to?: string | null
          approved_at?: string | null
          approved_by?: string | null
          company_id?: string
          created_at?: string
          document_id?: string | null
          employee_id?: string
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          merge_values?: Json | null
          purpose?: string | null
          reference?: string | null
          rendered_body?: string
          requested_by?: string | null
          status?: string
          subject?: string | null
          template_version_id?: string
          updated_at?: string
          void_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "generated_letters_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_letters_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_letters_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "generated_letters_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_letters_template_version_id_fkey"
            columns: ["template_version_id"]
            isOneToOne: false
            referencedRelation: "letter_template_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      go_live_attestations: {
        Row: {
          attested_at: string
          attested_by_name: string
          attested_by_role: string
          attested_by_user: string | null
          environment: string
          evidence_reference: string
          gate_code: string
          id: string
          notes: string | null
          superseded_by: string | null
        }
        Insert: {
          attested_at?: string
          attested_by_name: string
          attested_by_role: string
          attested_by_user?: string | null
          environment?: string
          evidence_reference: string
          gate_code: string
          id?: string
          notes?: string | null
          superseded_by?: string | null
        }
        Update: {
          attested_at?: string
          attested_by_name?: string
          attested_by_role?: string
          attested_by_user?: string | null
          environment?: string
          evidence_reference?: string
          gate_code?: string
          id?: string
          notes?: string | null
          superseded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "go_live_attestations_gate_code_fkey"
            columns: ["gate_code"]
            isOneToOne: false
            referencedRelation: "go_live_gates"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "go_live_attestations_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "go_live_attestations"
            referencedColumns: ["id"]
          },
        ]
      }
      go_live_gates: {
        Row: {
          area: string
          code: string
          created_at: string
          description: string
          display_order: number
          evidence_required: string | null
          is_blocking: boolean
          owner: string
          title: string
          verification: string
        }
        Insert: {
          area: string
          code: string
          created_at?: string
          description: string
          display_order?: number
          evidence_required?: string | null
          is_blocking?: boolean
          owner: string
          title: string
          verification: string
        }
        Update: {
          area?: string
          code?: string
          created_at?: string
          description?: string
          display_order?: number
          evidence_required?: string | null
          is_blocking?: boolean
          owner?: string
          title?: string
          verification?: string
        }
        Relationships: []
      }
      goal_progress_updates: {
        Row: {
          actual_value: number | null
          created_at: string
          goal_id: string
          id: string
          note: string | null
          progress_percent: number | null
          update_date: string
          updated_by: string | null
        }
        Insert: {
          actual_value?: number | null
          created_at?: string
          goal_id: string
          id?: string
          note?: string | null
          progress_percent?: number | null
          update_date?: string
          updated_by?: string | null
        }
        Update: {
          actual_value?: number | null
          created_at?: string
          goal_id?: string
          id?: string
          note?: string | null
          progress_percent?: number | null
          update_date?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goal_progress_updates_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "employee_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      grievance_actions: {
        Row: {
          action: string
          completed_on: string | null
          created_at: string
          created_by: string | null
          due_date: string | null
          grievance_id: string
          id: string
          note: string | null
          owner_employee_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          action: string
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          grievance_id: string
          id?: string
          note?: string | null
          owner_employee_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          action?: string
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          grievance_id?: string
          id?: string
          note?: string | null
          owner_employee_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "grievance_actions_grievance_id_fkey"
            columns: ["grievance_id"]
            isOneToOne: false
            referencedRelation: "grievances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grievance_actions_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "grievance_actions_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      grievance_meetings: {
        Row: {
          chair_employee_id: string | null
          companion_name: string | null
          companion_offered: boolean
          created_at: string
          created_by: string | null
          document_id: string | null
          employee_attended: boolean | null
          grievance_id: string
          held_at: string
          id: string
          location: string | null
          meeting_number: number
          notes: string | null
        }
        Insert: {
          chair_employee_id?: string | null
          companion_name?: string | null
          companion_offered?: boolean
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_attended?: boolean | null
          grievance_id: string
          held_at: string
          id?: string
          location?: string | null
          meeting_number?: number
          notes?: string | null
        }
        Update: {
          chair_employee_id?: string | null
          companion_name?: string | null
          companion_offered?: boolean
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_attended?: boolean | null
          grievance_id?: string
          held_at?: string
          id?: string
          location?: string | null
          meeting_number?: number
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grievance_meetings_chair_employee_id_fkey"
            columns: ["chair_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "grievance_meetings_chair_employee_id_fkey"
            columns: ["chair_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grievance_meetings_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grievance_meetings_grievance_id_fkey"
            columns: ["grievance_id"]
            isOneToOne: false
            referencedRelation: "grievances"
            referencedColumns: ["id"]
          },
        ]
      }
      grievances: {
        Row: {
          about_department_id: string | null
          about_employee_id: string | null
          acknowledged_at: string | null
          category: string
          company_id: string
          created_at: string
          created_by: string | null
          desired_outcome: string | null
          detail: string | null
          document_id: string | null
          employee_satisfied: boolean | null
          handler_employee_id: string | null
          id: string
          is_confidential: boolean
          outcome: string | null
          outcome_reason: string | null
          raised_by_employee_id: string
          raised_on: string
          reference: string | null
          resolved_at: string | null
          resolved_by: string | null
          stage: string
          status: string
          summary: string
          target_resolution_date: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          about_department_id?: string | null
          about_employee_id?: string | null
          acknowledged_at?: string | null
          category?: string
          company_id: string
          created_at?: string
          created_by?: string | null
          desired_outcome?: string | null
          detail?: string | null
          document_id?: string | null
          employee_satisfied?: boolean | null
          handler_employee_id?: string | null
          id?: string
          is_confidential?: boolean
          outcome?: string | null
          outcome_reason?: string | null
          raised_by_employee_id: string
          raised_on?: string
          reference?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          stage?: string
          status?: string
          summary: string
          target_resolution_date?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          about_department_id?: string | null
          about_employee_id?: string | null
          acknowledged_at?: string | null
          category?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          desired_outcome?: string | null
          detail?: string | null
          document_id?: string | null
          employee_satisfied?: boolean | null
          handler_employee_id?: string | null
          id?: string
          is_confidential?: boolean
          outcome?: string | null
          outcome_reason?: string | null
          raised_by_employee_id?: string
          raised_on?: string
          reference?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          stage?: string
          status?: string
          summary?: string
          target_resolution_date?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grievances_about_department_id_fkey"
            columns: ["about_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grievances_about_employee_id_fkey"
            columns: ["about_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "grievances_about_employee_id_fkey"
            columns: ["about_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grievances_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grievances_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grievances_handler_employee_id_fkey"
            columns: ["handler_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "grievances_handler_employee_id_fkey"
            columns: ["handler_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grievances_raised_by_employee_id_fkey"
            columns: ["raised_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "grievances_raised_by_employee_id_fkey"
            columns: ["raised_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      helpdesk_categories: {
        Row: {
          assigned_team: string | null
          code: string
          company_id: string | null
          created_at: string
          default_priority: string
          description: string | null
          id: string
          is_archived: boolean
          is_confidential: boolean
          name: string
          updated_at: string
        }
        Insert: {
          assigned_team?: string | null
          code: string
          company_id?: string | null
          created_at?: string
          default_priority?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          is_confidential?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          assigned_team?: string | null
          code?: string
          company_id?: string | null
          created_at?: string
          default_priority?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          is_confidential?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helpdesk_categories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      helpdesk_messages: {
        Row: {
          author_user_id: string | null
          body: string
          created_at: string
          direction: string
          document_id: string | null
          id: string
          ticket_id: string
        }
        Insert: {
          author_user_id?: string | null
          body: string
          created_at?: string
          direction: string
          document_id?: string | null
          id?: string
          ticket_id: string
        }
        Update: {
          author_user_id?: string | null
          body?: string
          created_at?: string
          direction?: string
          document_id?: string | null
          id?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "helpdesk_messages_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helpdesk_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "helpdesk_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      helpdesk_sla_targets: {
        Row: {
          category_id: string | null
          company_id: string
          created_at: string
          effective_from: string
          effective_to: string | null
          id: string
          priority: string
          resolve_within_hours: number
          respond_within_hours: number
          updated_at: string
        }
        Insert: {
          category_id?: string | null
          company_id: string
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          priority: string
          resolve_within_hours: number
          respond_within_hours: number
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          company_id?: string
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          priority?: string
          resolve_within_hours?: number
          respond_within_hours?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helpdesk_sla_targets_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "helpdesk_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helpdesk_sla_targets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      helpdesk_tickets: {
        Row: {
          assigned_to_employee_id: string | null
          category_id: string | null
          closed_at: string | null
          company_id: string
          created_at: string
          created_by: string | null
          detail: string
          escalated_at: string | null
          escalated_to_employee_id: string | null
          escalation_reason: string | null
          first_response_at: string | null
          id: string
          is_confidential: boolean
          opened_at: string
          priority: string
          raised_by_employee_id: string
          raised_on_behalf: boolean
          reference: string | null
          resolution: string | null
          resolve_due_at: string | null
          resolved_at: string | null
          respond_due_at: string | null
          satisfaction_at: string | null
          satisfaction_comment: string | null
          satisfaction_rating: number | null
          sla_target_id: string | null
          status: string
          subject: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          assigned_to_employee_id?: string | null
          category_id?: string | null
          closed_at?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          detail: string
          escalated_at?: string | null
          escalated_to_employee_id?: string | null
          escalation_reason?: string | null
          first_response_at?: string | null
          id?: string
          is_confidential?: boolean
          opened_at?: string
          priority?: string
          raised_by_employee_id: string
          raised_on_behalf?: boolean
          reference?: string | null
          resolution?: string | null
          resolve_due_at?: string | null
          resolved_at?: string | null
          respond_due_at?: string | null
          satisfaction_at?: string | null
          satisfaction_comment?: string | null
          satisfaction_rating?: number | null
          sla_target_id?: string | null
          status?: string
          subject: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assigned_to_employee_id?: string | null
          category_id?: string | null
          closed_at?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          detail?: string
          escalated_at?: string | null
          escalated_to_employee_id?: string | null
          escalation_reason?: string | null
          first_response_at?: string | null
          id?: string
          is_confidential?: boolean
          opened_at?: string
          priority?: string
          raised_by_employee_id?: string
          raised_on_behalf?: boolean
          reference?: string | null
          resolution?: string | null
          resolve_due_at?: string | null
          resolved_at?: string | null
          respond_due_at?: string | null
          satisfaction_at?: string | null
          satisfaction_comment?: string | null
          satisfaction_rating?: number | null
          sla_target_id?: string | null
          status?: string
          subject?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "helpdesk_tickets_assigned_to_employee_id_fkey"
            columns: ["assigned_to_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "helpdesk_tickets_assigned_to_employee_id_fkey"
            columns: ["assigned_to_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helpdesk_tickets_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "helpdesk_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helpdesk_tickets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helpdesk_tickets_escalated_to_employee_id_fkey"
            columns: ["escalated_to_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "helpdesk_tickets_escalated_to_employee_id_fkey"
            columns: ["escalated_to_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helpdesk_tickets_raised_by_employee_id_fkey"
            columns: ["raised_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "helpdesk_tickets_raised_by_employee_id_fkey"
            columns: ["raised_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helpdesk_tickets_sla_target_id_fkey"
            columns: ["sla_target_id"]
            isOneToOne: false
            referencedRelation: "helpdesk_sla_targets"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_actions: {
        Row: {
          action: string
          action_type: string
          company_id: string
          completed_by: string | null
          completed_on: string | null
          completion_note: string | null
          control_level: string | null
          created_at: string
          created_by: string | null
          due_date: string | null
          id: string
          incident_id: string | null
          inspection_id: string | null
          owner_employee_id: string | null
          priority: string
          status: string
          updated_at: string
          verified_by_employee_id: string | null
          verified_on: string | null
        }
        Insert: {
          action: string
          action_type?: string
          company_id: string
          completed_by?: string | null
          completed_on?: string | null
          completion_note?: string | null
          control_level?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          incident_id?: string | null
          inspection_id?: string | null
          owner_employee_id?: string | null
          priority?: string
          status?: string
          updated_at?: string
          verified_by_employee_id?: string | null
          verified_on?: string | null
        }
        Update: {
          action?: string
          action_type?: string
          company_id?: string
          completed_by?: string | null
          completed_on?: string | null
          completion_note?: string | null
          control_level?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          incident_id?: string | null
          inspection_id?: string | null
          owner_employee_id?: string | null
          priority?: string
          status?: string
          updated_at?: string
          verified_by_employee_id?: string | null
          verified_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_hse_actions_inspection"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "hse_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_actions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_actions_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "hse_incidents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_actions_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "hse_actions_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_actions_verified_by_employee_id_fkey"
            columns: ["verified_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "hse_actions_verified_by_employee_id_fkey"
            columns: ["verified_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_incident_people: {
        Row: {
          contractor_company: string | null
          created_at: string
          employee_id: string | null
          id: string
          incident_id: string
          involvement: string
          is_employee: boolean
          person_name: string | null
        }
        Insert: {
          contractor_company?: string | null
          created_at?: string
          employee_id?: string | null
          id?: string
          incident_id: string
          involvement?: string
          is_employee?: boolean
          person_name?: string | null
        }
        Update: {
          contractor_company?: string | null
          created_at?: string
          employee_id?: string | null
          id?: string
          incident_id?: string
          involvement?: string
          is_employee?: boolean
          person_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hse_incident_people_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "hse_incident_people_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_incident_people_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "hse_incidents"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_incidents: {
        Row: {
          authority_reference: string | null
          branch_id: string | null
          closed_at: string | null
          closed_by: string | null
          company_id: string
          created_at: string
          created_by: string | null
          department_id: string | null
          description: string
          equipment_involved: string | null
          id: string
          immediate_action: string | null
          incident_type: string
          is_anonymous_report: boolean
          is_reportable: boolean
          location_detail: string
          occurred_at: string
          people_involved_count: number
          reference: string | null
          reportable_basis: string | null
          reported_at: string
          reported_by_employee_id: string | null
          reported_to_authority_on: string | null
          severity: string
          status: string
          updated_at: string
          updated_by: string | null
          work_stopped: boolean
        }
        Insert: {
          authority_reference?: string | null
          branch_id?: string | null
          closed_at?: string | null
          closed_by?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description: string
          equipment_involved?: string | null
          id?: string
          immediate_action?: string | null
          incident_type?: string
          is_anonymous_report?: boolean
          is_reportable?: boolean
          location_detail: string
          occurred_at: string
          people_involved_count?: number
          reference?: string | null
          reportable_basis?: string | null
          reported_at?: string
          reported_by_employee_id?: string | null
          reported_to_authority_on?: string | null
          severity?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          work_stopped?: boolean
        }
        Update: {
          authority_reference?: string | null
          branch_id?: string | null
          closed_at?: string | null
          closed_by?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string
          equipment_involved?: string | null
          id?: string
          immediate_action?: string | null
          incident_type?: string
          is_anonymous_report?: boolean
          is_reportable?: boolean
          location_detail?: string
          occurred_at?: string
          people_involved_count?: number
          reference?: string | null
          reportable_basis?: string | null
          reported_at?: string
          reported_by_employee_id?: string | null
          reported_to_authority_on?: string | null
          severity?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          work_stopped?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "hse_incidents_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_incidents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_incidents_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_incidents_reported_by_employee_id_fkey"
            columns: ["reported_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "hse_incidents_reported_by_employee_id_fkey"
            columns: ["reported_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_injuries: {
        Row: {
          actual_return_date: string | null
          body_part: string | null
          company_id: string
          created_at: string
          created_by: string | null
          days_lost: number
          description: string | null
          employee_id: string | null
          expected_return_date: string | null
          hospital_name: string | null
          id: string
          incident_id: string
          injury_type: string
          medical_certificate_document_id: string | null
          person_name: string | null
          restricted_duties: boolean
          treated_by: string | null
          treatment: string
          updated_at: string
        }
        Insert: {
          actual_return_date?: string | null
          body_part?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          days_lost?: number
          description?: string | null
          employee_id?: string | null
          expected_return_date?: string | null
          hospital_name?: string | null
          id?: string
          incident_id: string
          injury_type: string
          medical_certificate_document_id?: string | null
          person_name?: string | null
          restricted_duties?: boolean
          treated_by?: string | null
          treatment?: string
          updated_at?: string
        }
        Update: {
          actual_return_date?: string | null
          body_part?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          days_lost?: number
          description?: string | null
          employee_id?: string | null
          expected_return_date?: string | null
          hospital_name?: string | null
          id?: string
          incident_id?: string
          injury_type?: string
          medical_certificate_document_id?: string | null
          person_name?: string | null
          restricted_duties?: boolean
          treated_by?: string | null
          treatment?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hse_injuries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_injuries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "hse_injuries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_injuries_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "hse_incidents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_injuries_medical_certificate_document_id_fkey"
            columns: ["medical_certificate_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_inspection_findings: {
        Row: {
          action_id: string | null
          created_at: string
          finding: string
          id: string
          inspection_id: string
          location: string | null
          photo_document_id: string | null
          risk_rating: string
        }
        Insert: {
          action_id?: string | null
          created_at?: string
          finding: string
          id?: string
          inspection_id: string
          location?: string | null
          photo_document_id?: string | null
          risk_rating?: string
        }
        Update: {
          action_id?: string | null
          created_at?: string
          finding?: string
          id?: string
          inspection_id?: string
          location?: string | null
          photo_document_id?: string | null
          risk_rating?: string
        }
        Relationships: [
          {
            foreignKeyName: "hse_inspection_findings_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "hse_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_inspection_findings_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "hse_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_inspection_findings_photo_document_id_fkey"
            columns: ["photo_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_inspections: {
        Row: {
          area: string | null
          branch_id: string | null
          carried_out_on: string | null
          company_id: string
          created_at: string
          created_by: string | null
          department_id: string | null
          document_id: string | null
          external_inspector: string | null
          id: string
          inspection_type: string
          inspector_employee_id: string | null
          max_score: number | null
          next_due_on: string | null
          reference: string | null
          scheduled_for: string | null
          score: number | null
          status: string
          summary: string | null
          updated_at: string
        }
        Insert: {
          area?: string | null
          branch_id?: string | null
          carried_out_on?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          document_id?: string | null
          external_inspector?: string | null
          id?: string
          inspection_type?: string
          inspector_employee_id?: string | null
          max_score?: number | null
          next_due_on?: string | null
          reference?: string | null
          scheduled_for?: string | null
          score?: number | null
          status?: string
          summary?: string | null
          updated_at?: string
        }
        Update: {
          area?: string | null
          branch_id?: string | null
          carried_out_on?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          document_id?: string | null
          external_inspector?: string | null
          id?: string
          inspection_type?: string
          inspector_employee_id?: string | null
          max_score?: number | null
          next_due_on?: string | null
          reference?: string | null
          scheduled_for?: string | null
          score?: number | null
          status?: string
          summary?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hse_inspections_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_inspections_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_inspections_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_inspections_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_inspections_inspector_employee_id_fkey"
            columns: ["inspector_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "hse_inspections_inspector_employee_id_fkey"
            columns: ["inspector_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_investigations: {
        Row: {
          completed_on: string | null
          contributing_factors: string | null
          created_at: string
          created_by: string | null
          findings: string | null
          id: string
          immediate_cause: string | null
          incident_id: string
          investigator_employee_id: string | null
          method: string | null
          report_document_id: string | null
          root_cause: string | null
          started_on: string
          system_failures: string | null
          updated_at: string
        }
        Insert: {
          completed_on?: string | null
          contributing_factors?: string | null
          created_at?: string
          created_by?: string | null
          findings?: string | null
          id?: string
          immediate_cause?: string | null
          incident_id: string
          investigator_employee_id?: string | null
          method?: string | null
          report_document_id?: string | null
          root_cause?: string | null
          started_on?: string
          system_failures?: string | null
          updated_at?: string
        }
        Update: {
          completed_on?: string | null
          contributing_factors?: string | null
          created_at?: string
          created_by?: string | null
          findings?: string | null
          id?: string
          immediate_cause?: string | null
          incident_id?: string
          investigator_employee_id?: string | null
          method?: string | null
          report_document_id?: string | null
          root_cause?: string | null
          started_on?: string
          system_failures?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hse_investigations_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "hse_incidents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_investigations_investigator_employee_id_fkey"
            columns: ["investigator_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "hse_investigations_investigator_employee_id_fkey"
            columns: ["investigator_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_investigations_report_document_id_fkey"
            columns: ["report_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      improvement_plan_checkins: {
        Row: {
          checkin_date: string
          conducted_by: string | null
          created_at: string
          created_by: string | null
          document_id: string | null
          employee_comment: string | null
          id: string
          is_on_track: boolean | null
          plan_id: string
          progress_summary: string
          support_provided: string | null
        }
        Insert: {
          checkin_date: string
          conducted_by?: string | null
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_comment?: string | null
          id?: string
          is_on_track?: boolean | null
          plan_id: string
          progress_summary: string
          support_provided?: string | null
        }
        Update: {
          checkin_date?: string
          conducted_by?: string | null
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_comment?: string | null
          id?: string
          is_on_track?: boolean | null
          plan_id?: string
          progress_summary?: string
          support_provided?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "improvement_plan_checkins_conducted_by_fkey"
            columns: ["conducted_by"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "improvement_plan_checkins_conducted_by_fkey"
            columns: ["conducted_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_plan_checkins_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_plan_checkins_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "improvement_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      improvement_plan_objectives: {
        Row: {
          assessment_note: string | null
          created_at: string
          description: string | null
          id: string
          measure: string
          plan_id: string
          sort_order: number
          status: string
          target_date: string | null
          title: string
          updated_at: string
        }
        Insert: {
          assessment_note?: string | null
          created_at?: string
          description?: string | null
          id?: string
          measure: string
          plan_id: string
          sort_order?: number
          status?: string
          target_date?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assessment_note?: string | null
          created_at?: string
          description?: string | null
          id?: string
          measure?: string
          plan_id?: string
          sort_order?: number
          status?: string
          target_date?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "improvement_plan_objectives_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "improvement_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      improvement_plans: {
        Row: {
          company_id: string
          concerns: string
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          document_id: string | null
          employee_acknowledged_at: string | null
          employee_comment: string | null
          employee_id: string
          end_date: string
          hr_employee_id: string | null
          id: string
          manager_employee_id: string | null
          outcome_note: string | null
          reason: string
          reference: string | null
          review_frequency_days: number
          review_id: string | null
          start_date: string
          status: string
          support_offered: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id: string
          concerns: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          document_id?: string | null
          employee_acknowledged_at?: string | null
          employee_comment?: string | null
          employee_id: string
          end_date: string
          hr_employee_id?: string | null
          id?: string
          manager_employee_id?: string | null
          outcome_note?: string | null
          reason: string
          reference?: string | null
          review_frequency_days?: number
          review_id?: string | null
          start_date: string
          status?: string
          support_offered?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          concerns?: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          document_id?: string | null
          employee_acknowledged_at?: string | null
          employee_comment?: string | null
          employee_id?: string
          end_date?: string
          hr_employee_id?: string | null
          id?: string
          manager_employee_id?: string | null
          outcome_note?: string | null
          reason?: string
          reference?: string | null
          review_frequency_days?: number
          review_id?: string | null
          start_date?: string
          status?: string
          support_offered?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "improvement_plans_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_plans_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_plans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "improvement_plans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_plans_hr_employee_id_fkey"
            columns: ["hr_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "improvement_plans_hr_employee_id_fkey"
            columns: ["hr_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_plans_manager_employee_id_fkey"
            columns: ["manager_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "improvement_plans_manager_employee_id_fkey"
            columns: ["manager_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_plans_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "performance_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      interview_criteria: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          description: string | null
          id: string
          is_archived: boolean
          max_score: number
          name: string
          sort_order: number
          updated_at: string
          weight: number
        }
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          max_score?: number
          name: string
          sort_order?: number
          updated_at?: string
          weight?: number
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          max_score?: number
          name?: string
          sort_order?: number
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "interview_criteria_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      interview_panellists: {
        Row: {
          employee_id: string | null
          external_name: string | null
          has_submitted: boolean
          id: string
          interview_id: string
          is_lead: boolean
        }
        Insert: {
          employee_id?: string | null
          external_name?: string | null
          has_submitted?: boolean
          id?: string
          interview_id: string
          is_lead?: boolean
        }
        Update: {
          employee_id?: string | null
          external_name?: string | null
          has_submitted?: boolean
          id?: string
          interview_id?: string
          is_lead?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "interview_panellists_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "interview_panellists_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interview_panellists_interview_id_fkey"
            columns: ["interview_id"]
            isOneToOne: false
            referencedRelation: "interviews"
            referencedColumns: ["id"]
          },
        ]
      }
      interview_scorecards: {
        Row: {
          concerns: string | null
          created_at: string
          id: string
          interview_id: string
          panellist_id: string | null
          recommendation: string | null
          strengths: string | null
          submitted_at: string
          submitted_by: string | null
          weighted_score: number | null
        }
        Insert: {
          concerns?: string | null
          created_at?: string
          id?: string
          interview_id: string
          panellist_id?: string | null
          recommendation?: string | null
          strengths?: string | null
          submitted_at?: string
          submitted_by?: string | null
          weighted_score?: number | null
        }
        Update: {
          concerns?: string | null
          created_at?: string
          id?: string
          interview_id?: string
          panellist_id?: string | null
          recommendation?: string | null
          strengths?: string | null
          submitted_at?: string
          submitted_by?: string | null
          weighted_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "interview_scorecards_interview_id_fkey"
            columns: ["interview_id"]
            isOneToOne: false
            referencedRelation: "interviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interview_scorecards_panellist_id_fkey"
            columns: ["panellist_id"]
            isOneToOne: false
            referencedRelation: "interview_panellists"
            referencedColumns: ["id"]
          },
        ]
      }
      interview_scores: {
        Row: {
          comment: string | null
          criterion_id: string
          id: string
          score: number
          scorecard_id: string
        }
        Insert: {
          comment?: string | null
          criterion_id: string
          id?: string
          score: number
          scorecard_id: string
        }
        Update: {
          comment?: string | null
          criterion_id?: string
          id?: string
          score?: number
          scorecard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "interview_scores_criterion_id_fkey"
            columns: ["criterion_id"]
            isOneToOne: false
            referencedRelation: "interview_criteria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interview_scores_scorecard_id_fkey"
            columns: ["scorecard_id"]
            isOneToOne: false
            referencedRelation: "interview_scorecards"
            referencedColumns: ["id"]
          },
        ]
      }
      interviews: {
        Row: {
          application_id: string
          created_at: string
          created_by: string | null
          id: string
          interview_type: string
          location: string | null
          meeting_link: string | null
          outcome: string | null
          overall_score: number | null
          round_number: number
          scheduled_end: string | null
          scheduled_start: string | null
          stage_id: string | null
          status: string
          summary: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          application_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          interview_type?: string
          location?: string | null
          meeting_link?: string | null
          outcome?: string | null
          overall_score?: number | null
          round_number?: number
          scheduled_end?: string | null
          scheduled_start?: string | null
          stage_id?: string | null
          status?: string
          summary?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          application_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          interview_type?: string
          location?: string | null
          meeting_link?: string | null
          outcome?: string | null
          overall_score?: number | null
          round_number?: number
          scheduled_end?: string | null
          scheduled_start?: string | null
          stage_id?: string | null
          status?: string
          summary?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interviews_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "recruitment_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      investigation_evidence: {
        Row: {
          collected_by: string | null
          collected_on: string
          confidentiality_reason: string | null
          created_at: string
          detail: string | null
          document_id: string | null
          evidence_type: string
          id: string
          investigation_id: string
          is_confidential: boolean
          title: string
          witness_employee_id: string | null
          witness_name: string | null
        }
        Insert: {
          collected_by?: string | null
          collected_on?: string
          confidentiality_reason?: string | null
          created_at?: string
          detail?: string | null
          document_id?: string | null
          evidence_type?: string
          id?: string
          investigation_id: string
          is_confidential?: boolean
          title: string
          witness_employee_id?: string | null
          witness_name?: string | null
        }
        Update: {
          collected_by?: string | null
          collected_on?: string
          confidentiality_reason?: string | null
          created_at?: string
          detail?: string | null
          document_id?: string | null
          evidence_type?: string
          id?: string
          investigation_id?: string
          is_confidential?: boolean
          title?: string
          witness_employee_id?: string | null
          witness_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "investigation_evidence_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "investigation_evidence_investigation_id_fkey"
            columns: ["investigation_id"]
            isOneToOne: false
            referencedRelation: "disciplinary_investigations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "investigation_evidence_witness_employee_id_fkey"
            columns: ["witness_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "investigation_evidence_witness_employee_id_fkey"
            columns: ["witness_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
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
      job_offers: {
        Row: {
          application_id: string
          approved_at: string | null
          approved_by: string | null
          basic_salary: number | null
          benefits_summary: string | null
          branch_id: string | null
          company_id: string
          conditions: string | null
          contract_end_date: string | null
          created_at: string
          created_by: string | null
          currency_code: string | null
          decline_reason: string | null
          department_id: string | null
          document_id: string | null
          employment_type: string
          expires_on: string | null
          grade_id: string | null
          id: string
          issued_at: string | null
          job_title: string
          pay_frequency: string | null
          position_id: string | null
          prepared_by: string | null
          probation_months: number | null
          proposed_start_date: string | null
          reference: string | null
          responded_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        Insert: {
          application_id: string
          approved_at?: string | null
          approved_by?: string | null
          basic_salary?: number | null
          benefits_summary?: string | null
          branch_id?: string | null
          company_id: string
          conditions?: string | null
          contract_end_date?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decline_reason?: string | null
          department_id?: string | null
          document_id?: string | null
          employment_type?: string
          expires_on?: string | null
          grade_id?: string | null
          id?: string
          issued_at?: string | null
          job_title: string
          pay_frequency?: string | null
          position_id?: string | null
          prepared_by?: string | null
          probation_months?: number | null
          proposed_start_date?: string | null
          reference?: string | null
          responded_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          application_id?: string
          approved_at?: string | null
          approved_by?: string | null
          basic_salary?: number | null
          benefits_summary?: string | null
          branch_id?: string | null
          company_id?: string
          conditions?: string | null
          contract_end_date?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decline_reason?: string | null
          department_id?: string | null
          document_id?: string | null
          employment_type?: string
          expires_on?: string | null
          grade_id?: string | null
          id?: string
          issued_at?: string | null
          job_title?: string
          pay_frequency?: string | null
          position_id?: string | null
          prepared_by?: string | null
          probation_months?: number | null
          proposed_start_date?: string | null
          reference?: string | null
          responded_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "job_offers_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_offers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_offers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_offers_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_offers_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_offers_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_offers_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      job_postings: {
        Row: {
          advert_body: string | null
          advert_title: string | null
          channel: string
          channel_name: string | null
          closes_on: string | null
          created_at: string
          created_by: string | null
          external_url: string | null
          id: string
          is_published: boolean
          opens_on: string | null
          published_at: string | null
          published_by: string | null
          updated_at: string
          updated_by: string | null
          vacancy_id: string
        }
        Insert: {
          advert_body?: string | null
          advert_title?: string | null
          channel?: string
          channel_name?: string | null
          closes_on?: string | null
          created_at?: string
          created_by?: string | null
          external_url?: string | null
          id?: string
          is_published?: boolean
          opens_on?: string | null
          published_at?: string | null
          published_by?: string | null
          updated_at?: string
          updated_by?: string | null
          vacancy_id: string
        }
        Update: {
          advert_body?: string | null
          advert_title?: string | null
          channel?: string
          channel_name?: string | null
          closes_on?: string | null
          created_at?: string
          created_by?: string | null
          external_url?: string | null
          id?: string
          is_published?: boolean
          opens_on?: string | null
          published_at?: string | null
          published_by?: string | null
          updated_at?: string
          updated_by?: string | null
          vacancy_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_postings_vacancy_id_fkey"
            columns: ["vacancy_id"]
            isOneToOne: false
            referencedRelation: "vacancies"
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
      letter_template_versions: {
        Row: {
          allowed_fields: string[]
          approved_at: string | null
          approved_by: string | null
          body: string
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          status: string
          subject: string | null
          template_id: string
          updated_at: string
          version_number: number
        }
        Insert: {
          allowed_fields?: string[]
          approved_at?: string | null
          approved_by?: string | null
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          status?: string
          subject?: string | null
          template_id: string
          updated_at?: string
          version_number: number
        }
        Update: {
          allowed_fields?: string[]
          approved_at?: string | null
          approved_by?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          status?: string
          subject?: string | null
          template_id?: string
          updated_at?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "letter_template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "letter_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      letter_templates: {
        Row: {
          category: string
          code: string
          company_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          discloses_compensation: boolean
          id: string
          is_archived: boolean
          name: string
          requires_approval_to_issue: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          category?: string
          code: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          discloses_compensation?: boolean
          id?: string
          is_archived?: boolean
          name: string
          requires_approval_to_issue?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          category?: string
          code?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          discloses_compensation?: boolean
          id?: string
          is_archived?: boolean
          name?: string
          requires_approval_to_issue?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "letter_templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_repayment_schedules: {
        Row: {
          due_date: string
          id: string
          instalment_no: number
          interest_due: number
          loan_id: string
          principal_due: number
          status: string
          total_due: number
        }
        Insert: {
          due_date: string
          id?: string
          instalment_no: number
          interest_due?: number
          loan_id: string
          principal_due?: number
          status?: string
          total_due: number
        }
        Update: {
          due_date?: string
          id?: string
          instalment_no?: number
          interest_due?: number
          loan_id?: string
          principal_due?: number
          status?: string
          total_due?: number
        }
        Relationships: [
          {
            foreignKeyName: "loan_repayment_schedules_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "employee_loans"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_repayments: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          created_by: string | null
          id: string
          idempotency_key: string
          interest_part: number
          loan_id: string
          paid_on: string
          payroll_run_id: string | null
          principal_part: number
          schedule_id: string | null
          source: string
        }
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key: string
          interest_part?: number
          loan_id: string
          paid_on?: string
          payroll_run_id?: string | null
          principal_part?: number
          schedule_id?: string | null
          source?: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key?: string
          interest_part?: number
          loan_id?: string
          paid_on?: string
          payroll_run_id?: string | null
          principal_part?: number
          schedule_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_loan_repayments_run"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_repayments_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "employee_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_repayments_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "loan_repayment_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_types: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          deduction_type_id: string | null
          id: string
          interest_method: string
          interest_rate_percent: number
          is_archived: boolean
          max_amount: number | null
          max_percent_of_net: number
          max_term_months: number | null
          name: string
          requires_guarantor: boolean
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          deduction_type_id?: string | null
          id?: string
          interest_method?: string
          interest_rate_percent?: number
          is_archived?: boolean
          max_amount?: number | null
          max_percent_of_net?: number
          max_term_months?: number | null
          name: string
          requires_guarantor?: boolean
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          deduction_type_id?: string | null
          id?: string
          interest_method?: string
          interest_rate_percent?: number
          is_archived?: boolean
          max_amount?: number | null
          max_percent_of_net?: number
          max_term_months?: number | null
          name?: string
          requires_guarantor?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "loan_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_types_deduction_type_id_fkey"
            columns: ["deduction_type_id"]
            isOneToOne: false
            referencedRelation: "deduction_types"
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
      metric_definitions: {
        Row: {
          caveat: string | null
          code: string
          created_at: string
          data_category: string
          definition: string
          higher_is_better: boolean | null
          id: string
          is_archived: boolean
          method: string
          minimum_population: number | null
          name: string
          source_function: string | null
          unit: string
          updated_at: string
        }
        Insert: {
          caveat?: string | null
          code: string
          created_at?: string
          data_category: string
          definition: string
          higher_is_better?: boolean | null
          id?: string
          is_archived?: boolean
          method: string
          minimum_population?: number | null
          name: string
          source_function?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          caveat?: string | null
          code?: string
          created_at?: string
          data_category?: string
          definition?: string
          higher_is_better?: boolean | null
          id?: string
          is_archived?: boolean
          method?: string
          minimum_population?: number | null
          name?: string
          source_function?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "metric_definitions_data_category_fkey"
            columns: ["data_category"]
            isOneToOne: false
            referencedRelation: "data_categories"
            referencedColumns: ["code"]
          },
        ]
      }
      mileage_rates: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          company_id: string
          created_at: string
          currency_code: string
          effective_from: string
          effective_to: string | null
          engine_size_cc: number | null
          entered_by: string | null
          environment_scope: string
          id: string
          is_placeholder: boolean
          is_test: boolean
          policy_approved_on: string | null
          policy_document: string | null
          policy_document_id: string | null
          policy_reference: string | null
          rate_above_threshold: number | null
          rate_per_km: number
          source_reference: string | null
          status: string
          threshold_km: number | null
          updated_at: string
          vehicle_type: string
          verified_at: string | null
          verified_by: string | null
          version: number
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          company_id: string
          created_at?: string
          currency_code: string
          effective_from: string
          effective_to?: string | null
          engine_size_cc?: number | null
          entered_by?: string | null
          environment_scope?: string
          id?: string
          is_placeholder?: boolean
          is_test?: boolean
          policy_approved_on?: string | null
          policy_document?: string | null
          policy_document_id?: string | null
          policy_reference?: string | null
          rate_above_threshold?: number | null
          rate_per_km: number
          source_reference?: string | null
          status?: string
          threshold_km?: number | null
          updated_at?: string
          vehicle_type?: string
          verified_at?: string | null
          verified_by?: string | null
          version?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          company_id?: string
          created_at?: string
          currency_code?: string
          effective_from?: string
          effective_to?: string | null
          engine_size_cc?: number | null
          entered_by?: string | null
          environment_scope?: string
          id?: string
          is_placeholder?: boolean
          is_test?: boolean
          policy_approved_on?: string | null
          policy_document?: string | null
          policy_document_id?: string | null
          policy_reference?: string | null
          rate_above_threshold?: number | null
          rate_per_km?: number
          source_reference?: string | null
          status?: string
          threshold_km?: number | null
          updated_at?: string
          vehicle_type?: string
          verified_at?: string | null
          verified_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "mileage_rates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mileage_rates_policy_document_id_fkey"
            columns: ["policy_document_id"]
            isOneToOne: false
            referencedRelation: "commissioning_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_categories: {
        Row: {
          code: string
          created_at: string
          default_email: boolean
          default_in_app: boolean
          default_sms: boolean
          default_whatsapp: boolean
          description: string
          display_order: number
          is_mandatory: boolean
          mandatory_reason: string | null
          name: string
        }
        Insert: {
          code: string
          created_at?: string
          default_email?: boolean
          default_in_app?: boolean
          default_sms?: boolean
          default_whatsapp?: boolean
          description: string
          display_order?: number
          is_mandatory?: boolean
          mandatory_reason?: string | null
          name: string
        }
        Update: {
          code?: string
          created_at?: string
          default_email?: boolean
          default_in_app?: boolean
          default_sms?: boolean
          default_whatsapp?: boolean
          description?: string
          display_order?: number
          is_mandatory?: boolean
          mandatory_reason?: string | null
          name?: string
        }
        Relationships: []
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
            foreignKeyName: "notification_preferences_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "notification_categories"
            referencedColumns: ["code"]
          },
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
      offboarding_cases: {
        Row: {
          company_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          eligible_for_rehire: boolean | null
          employee_id: string
          handover_notes: string | null
          handover_to_employee_id: string | null
          id: string
          initiated_at: string
          initiated_by: string | null
          last_working_day: string
          notice_given_on: string | null
          notice_period_days: number | null
          notice_worked: boolean | null
          payment_in_lieu: boolean
          reason: string
          reason_detail: string | null
          reference: string | null
          rehire_note: string | null
          status: string
          termination_date: string
          updated_at: string
        }
        Insert: {
          company_id: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          eligible_for_rehire?: boolean | null
          employee_id: string
          handover_notes?: string | null
          handover_to_employee_id?: string | null
          id?: string
          initiated_at?: string
          initiated_by?: string | null
          last_working_day: string
          notice_given_on?: string | null
          notice_period_days?: number | null
          notice_worked?: boolean | null
          payment_in_lieu?: boolean
          reason: string
          reason_detail?: string | null
          reference?: string | null
          rehire_note?: string | null
          status?: string
          termination_date: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          eligible_for_rehire?: boolean | null
          employee_id?: string
          handover_notes?: string | null
          handover_to_employee_id?: string | null
          id?: string
          initiated_at?: string
          initiated_by?: string | null
          last_working_day?: string
          notice_given_on?: string | null
          notice_period_days?: number | null
          notice_worked?: boolean | null
          payment_in_lieu?: boolean
          reason?: string
          reason_detail?: string | null
          reference?: string | null
          rehire_note?: string | null
          status?: string
          termination_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "offboarding_cases_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offboarding_cases_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "offboarding_cases_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offboarding_cases_handover_to_employee_id_fkey"
            columns: ["handover_to_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "offboarding_cases_handover_to_employee_id_fkey"
            columns: ["handover_to_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_plans: {
        Row: {
          application_id: string | null
          cancelled_reason: string | null
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          id: string
          start_date: string
          status: string
          target_completion_date: string | null
          template_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          application_id?: string | null
          cancelled_reason?: string | null
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          employee_id: string
          id?: string
          start_date: string
          status?: string
          target_completion_date?: string | null
          template_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          application_id?: string | null
          cancelled_reason?: string | null
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string
          id?: string
          start_date?: string
          status?: string
          target_completion_date?: string | null
          template_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_plans_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_plans_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_plans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "onboarding_plans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_plans_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "onboarding_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_tasks: {
        Row: {
          code: string | null
          completed_at: string | null
          completed_by: string | null
          created_at: string
          depends_on_task_id: string | null
          description: string | null
          due_date: string | null
          escalated_at: string | null
          evidence_document_id: string | null
          id: string
          is_mandatory: boolean
          notes: string | null
          owner_employee_id: string | null
          owner_role: string
          plan_id: string
          reminder_sent_at: string | null
          requires_evidence: boolean
          status: string
          task_order: number
          template_task_id: string | null
          title: string
          updated_at: string
          waiver_reason: string | null
        }
        Insert: {
          code?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          depends_on_task_id?: string | null
          description?: string | null
          due_date?: string | null
          escalated_at?: string | null
          evidence_document_id?: string | null
          id?: string
          is_mandatory?: boolean
          notes?: string | null
          owner_employee_id?: string | null
          owner_role?: string
          plan_id: string
          reminder_sent_at?: string | null
          requires_evidence?: boolean
          status?: string
          task_order?: number
          template_task_id?: string | null
          title: string
          updated_at?: string
          waiver_reason?: string | null
        }
        Update: {
          code?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          depends_on_task_id?: string | null
          description?: string | null
          due_date?: string | null
          escalated_at?: string | null
          evidence_document_id?: string | null
          id?: string
          is_mandatory?: boolean
          notes?: string | null
          owner_employee_id?: string | null
          owner_role?: string
          plan_id?: string
          reminder_sent_at?: string | null
          requires_evidence?: boolean
          status?: string
          task_order?: number
          template_task_id?: string | null
          title?: string
          updated_at?: string
          waiver_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_tasks_depends_on_task_id_fkey"
            columns: ["depends_on_task_id"]
            isOneToOne: false
            referencedRelation: "onboarding_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_tasks_evidence_document_id_fkey"
            columns: ["evidence_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_tasks_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "onboarding_tasks_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_tasks_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "onboarding_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_tasks_template_task_id_fkey"
            columns: ["template_task_id"]
            isOneToOne: false
            referencedRelation: "onboarding_template_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_template_tasks: {
        Row: {
          code: string
          created_at: string
          depends_on_task_id: string | null
          description: string | null
          document_category_id: string | null
          due_offset_days: number
          escalate_after_days: number | null
          escalate_to_role: string | null
          evidence_note: string | null
          id: string
          is_mandatory: boolean
          owner_employee_id: string | null
          owner_role: string
          reminder_days_before: number | null
          requires_evidence: boolean
          task_order: number
          template_id: string
          title: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          depends_on_task_id?: string | null
          description?: string | null
          document_category_id?: string | null
          due_offset_days?: number
          escalate_after_days?: number | null
          escalate_to_role?: string | null
          evidence_note?: string | null
          id?: string
          is_mandatory?: boolean
          owner_employee_id?: string | null
          owner_role?: string
          reminder_days_before?: number | null
          requires_evidence?: boolean
          task_order?: number
          template_id: string
          title: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          depends_on_task_id?: string | null
          description?: string | null
          document_category_id?: string | null
          due_offset_days?: number
          escalate_after_days?: number | null
          escalate_to_role?: string | null
          evidence_note?: string | null
          id?: string
          is_mandatory?: boolean
          owner_employee_id?: string | null
          owner_role?: string
          reminder_days_before?: number | null
          requires_evidence?: boolean
          task_order?: number
          template_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_template_tasks_depends_on_task_id_fkey"
            columns: ["depends_on_task_id"]
            isOneToOne: false
            referencedRelation: "onboarding_template_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_template_tasks_document_category_id_fkey"
            columns: ["document_category_id"]
            isOneToOne: false
            referencedRelation: "document_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_template_tasks_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "onboarding_template_tasks_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_template_tasks_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "onboarding_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_templates: {
        Row: {
          applies_to_employment_type: string | null
          code: string
          company_id: string | null
          created_at: string
          created_by: string | null
          department_id: string | null
          description: string | null
          grade_id: string | null
          id: string
          is_archived: boolean
          is_default: boolean
          name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          applies_to_employment_type?: string | null
          code: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string | null
          grade_id?: string | null
          id?: string
          is_archived?: boolean
          is_default?: boolean
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          applies_to_employment_type?: string | null
          code?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string | null
          grade_id?: string | null
          id?: string
          is_archived?: boolean
          is_default?: boolean
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_templates_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_templates_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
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
      parallel_payroll_comparisons: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          notes: string | null
          period_label: string
          prepared_by: string
          prepared_on: string
          prepared_role: string
          run_id: string | null
          signed_off_at: string | null
          signed_off_by: string | null
          source_description: string
          status: string
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          notes?: string | null
          period_label: string
          prepared_by: string
          prepared_on: string
          prepared_role: string
          run_id?: string | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          source_description: string
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          notes?: string | null
          period_label?: string
          prepared_by?: string
          prepared_on?: string
          prepared_role?: string
          run_id?: string | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          source_description?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "parallel_payroll_comparisons_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parallel_payroll_comparisons_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      parallel_payroll_lines: {
        Row: {
          actual_value: number | null
          approved_at: string | null
          approved_by: string | null
          comparison_id: string
          created_at: string
          difference: number | null
          employee_id: string
          expected_value: number
          id: string
          measure: string
          reason: string | null
          resolution: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          updated_at: string
          within_threshold: boolean | null
        }
        Insert: {
          actual_value?: number | null
          approved_at?: string | null
          approved_by?: string | null
          comparison_id: string
          created_at?: string
          difference?: number | null
          employee_id: string
          expected_value: number
          id?: string
          measure: string
          reason?: string | null
          resolution?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
          within_threshold?: boolean | null
        }
        Update: {
          actual_value?: number | null
          approved_at?: string | null
          approved_by?: string | null
          comparison_id?: string
          created_at?: string
          difference?: number | null
          employee_id?: string
          expected_value?: number
          id?: string
          measure?: string
          reason?: string | null
          resolution?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
          within_threshold?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "parallel_payroll_lines_comparison_id_fkey"
            columns: ["comparison_id"]
            isOneToOne: false
            referencedRelation: "parallel_payroll_comparisons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parallel_payroll_lines_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "parallel_payroll_lines_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_approvals: {
        Row: {
          acted_at: string
          action: string
          actor_id: string
          comment: string | null
          id: string
          run_id: string
          stage: string
          totals: Json | null
        }
        Insert: {
          acted_at?: string
          action: string
          actor_id: string
          comment?: string | null
          id?: string
          run_id: string
          stage: string
          totals?: Json | null
        }
        Update: {
          acted_at?: string
          action?: string
          actor_id?: string
          comment?: string | null
          id?: string
          run_id?: string
          stage?: string
          totals?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "payroll_approvals_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_approvals_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_deductions: {
        Row: {
          amount: number
          basis_amount: number | null
          code: string
          created_at: string
          currency_code: string
          deduction_type_id: string
          description: string
          id: string
          rule_set_id: string | null
          run_id: string
          snapshot_id: string
          source_id: string | null
          source_type: string | null
        }
        Insert: {
          amount: number
          basis_amount?: number | null
          code: string
          created_at?: string
          currency_code?: string
          deduction_type_id: string
          description: string
          id?: string
          rule_set_id?: string | null
          run_id: string
          snapshot_id: string
          source_id?: string | null
          source_type?: string | null
        }
        Update: {
          amount?: number
          basis_amount?: number | null
          code?: string
          created_at?: string
          currency_code?: string
          deduction_type_id?: string
          description?: string
          id?: string
          rule_set_id?: string | null
          run_id?: string
          snapshot_id?: string
          source_id?: string | null
          source_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payroll_deductions_deduction_type_id_fkey"
            columns: ["deduction_type_id"]
            isOneToOne: false
            referencedRelation: "deduction_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_deductions_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "statutory_rule_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_deductions_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_deductions_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "payroll_employee_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_earnings: {
        Row: {
          amount: number
          code: string
          created_at: string
          currency_code: string
          description: string
          earning_type_id: string
          id: string
          quantity: number | null
          rate: number | null
          run_id: string
          snapshot_id: string
          source_id: string | null
          source_type: string | null
          taxable_amount: number
        }
        Insert: {
          amount: number
          code: string
          created_at?: string
          currency_code?: string
          description: string
          earning_type_id: string
          id?: string
          quantity?: number | null
          rate?: number | null
          run_id: string
          snapshot_id: string
          source_id?: string | null
          source_type?: string | null
          taxable_amount?: number
        }
        Update: {
          amount?: number
          code?: string
          created_at?: string
          currency_code?: string
          description?: string
          earning_type_id?: string
          id?: string
          quantity?: number | null
          rate?: number | null
          run_id?: string
          snapshot_id?: string
          source_id?: string | null
          source_type?: string | null
          taxable_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_earnings_earning_type_id_fkey"
            columns: ["earning_type_id"]
            isOneToOne: false
            referencedRelation: "earning_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_earnings_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_earnings_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "payroll_employee_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_employee_snapshots: {
        Row: {
          bank_account_id: string | null
          bank_account_masked: string | null
          bank_name: string | null
          basic_salary: number
          branch_id: string | null
          calculation_notes: Json
          company_id: string
          compensation_id: string | null
          cost_centre_id: string | null
          cost_to_company: number
          created_at: string
          currency_code: string
          days_in_period: number | null
          days_worked: number | null
          department_id: string | null
          employee_id: string
          employee_number: string | null
          full_name: string
          gross: number
          id: string
          job_title: string | null
          net_pay: number
          proration_factor: number
          rule_versions: Json
          run_id: string
          tax_number: string | null
          tax_status: string | null
          taxable_gross: number
          total_deductions: number
          total_employer: number
          unpaid_days: number
          ytd_gross: number
          ytd_net: number
          ytd_tax: number
          ytd_taxable: number
        }
        Insert: {
          bank_account_id?: string | null
          bank_account_masked?: string | null
          bank_name?: string | null
          basic_salary?: number
          branch_id?: string | null
          calculation_notes?: Json
          company_id: string
          compensation_id?: string | null
          cost_centre_id?: string | null
          cost_to_company?: number
          created_at?: string
          currency_code?: string
          days_in_period?: number | null
          days_worked?: number | null
          department_id?: string | null
          employee_id: string
          employee_number?: string | null
          full_name: string
          gross?: number
          id?: string
          job_title?: string | null
          net_pay?: number
          proration_factor?: number
          rule_versions?: Json
          run_id: string
          tax_number?: string | null
          tax_status?: string | null
          taxable_gross?: number
          total_deductions?: number
          total_employer?: number
          unpaid_days?: number
          ytd_gross?: number
          ytd_net?: number
          ytd_tax?: number
          ytd_taxable?: number
        }
        Update: {
          bank_account_id?: string | null
          bank_account_masked?: string | null
          bank_name?: string | null
          basic_salary?: number
          branch_id?: string | null
          calculation_notes?: Json
          company_id?: string
          compensation_id?: string | null
          cost_centre_id?: string | null
          cost_to_company?: number
          created_at?: string
          currency_code?: string
          days_in_period?: number | null
          days_worked?: number | null
          department_id?: string | null
          employee_id?: string
          employee_number?: string | null
          full_name?: string
          gross?: number
          id?: string
          job_title?: string | null
          net_pay?: number
          proration_factor?: number
          rule_versions?: Json
          run_id?: string
          tax_number?: string | null
          tax_status?: string | null
          taxable_gross?: number
          total_deductions?: number
          total_employer?: number
          unpaid_days?: number
          ytd_gross?: number
          ytd_net?: number
          ytd_tax?: number
          ytd_taxable?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_employee_snapshots_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "employee_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employee_snapshots_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employee_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employee_snapshots_compensation_id_fkey"
            columns: ["compensation_id"]
            isOneToOne: false
            referencedRelation: "employee_compensation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employee_snapshots_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employee_snapshots_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employee_snapshots_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "payroll_employee_snapshots_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employee_snapshots_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_employer_contributions: {
        Row: {
          amount: number
          basis_amount: number | null
          code: string
          created_at: string
          currency_code: string
          description: string
          id: string
          rule_set_id: string | null
          run_id: string
          snapshot_id: string | null
        }
        Insert: {
          amount: number
          basis_amount?: number | null
          code: string
          created_at?: string
          currency_code?: string
          description: string
          id?: string
          rule_set_id?: string | null
          run_id: string
          snapshot_id?: string | null
        }
        Update: {
          amount?: number
          basis_amount?: number | null
          code?: string
          created_at?: string
          currency_code?: string
          description?: string
          id?: string
          rule_set_id?: string | null
          run_id?: string
          snapshot_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payroll_employer_contributions_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "statutory_rule_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employer_contributions_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employer_contributions_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "payroll_employee_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_exceptions: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          code: string
          created_at: string
          detail: Json
          employee_id: string | null
          id: string
          message: string
          note: string | null
          run_id: string
          severity: string
          snapshot_id: string | null
          status: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          code: string
          created_at?: string
          detail?: Json
          employee_id?: string | null
          id?: string
          message: string
          note?: string | null
          run_id: string
          severity?: string
          snapshot_id?: string | null
          status?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          code?: string
          created_at?: string
          detail?: Json
          employee_id?: string | null
          id?: string
          message?: string
          note?: string | null
          run_id?: string
          severity?: string
          snapshot_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_exceptions_acknowledged_by_fkey"
            columns: ["acknowledged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_exceptions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "payroll_exceptions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_exceptions_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_exceptions_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "payroll_employee_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_groups: {
        Row: {
          code: string
          company_id: string
          cost_centre_id: string | null
          created_at: string
          created_by: string | null
          currency_code: string
          frequency: string
          hourly_divisor: number
          id: string
          is_archived: boolean
          name: string
          payslip_footer: string | null
          period_days: number
          rounding_dp: number
          rounding_mode: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          code: string
          company_id: string
          cost_centre_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          frequency?: string
          hourly_divisor?: number
          id?: string
          is_archived?: boolean
          name: string
          payslip_footer?: string | null
          period_days?: number
          rounding_dp?: number
          rounding_mode?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          company_id?: string
          cost_centre_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          frequency?: string
          hourly_divisor?: number
          id?: string
          is_archived?: boolean
          name?: string
          payslip_footer?: string | null
          period_days?: number
          rounding_dp?: number
          rounding_mode?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payroll_groups_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_groups_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centres"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_periods: {
        Row: {
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          payment_date: string
          payroll_group_id: string
          period_end: string
          period_start: string
          status: string
          tax_year: number
        }
        Insert: {
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          payment_date: string
          payroll_group_id: string
          period_end: string
          period_start: string
          status?: string
          tax_year: number
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          payment_date?: string
          payroll_group_id?: string
          period_end?: string
          period_start?: string
          status?: string
          tax_year?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_periods_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_periods_payroll_group_id_fkey"
            columns: ["payroll_group_id"]
            isOneToOne: false
            referencedRelation: "payroll_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_run_versions: {
        Row: {
          approved_by: string | null
          created_at: string
          id: string
          reason: string | null
          reopened_by: string | null
          run_id: string
          status_at_close: string
          totals: Json
          version: number
        }
        Insert: {
          approved_by?: string | null
          created_at?: string
          id?: string
          reason?: string | null
          reopened_by?: string | null
          run_id: string
          status_at_close: string
          totals: Json
          version: number
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          id?: string
          reason?: string | null
          reopened_by?: string | null
          run_id?: string
          status_at_close?: string
          totals?: Json
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_run_versions_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_runs: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          calculated_at: string | null
          calculated_by: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          employee_count: number
          id: string
          is_test: boolean
          locked_at: string | null
          locked_by: string | null
          notes: string | null
          paid_at: string | null
          payment_reference: string | null
          payroll_group_id: string
          period_id: string
          reference: string
          run_type: string
          status: string
          submitted_at: string | null
          submitted_by: string | null
          total_cost: number
          total_deductions: number
          total_employer: number
          total_gross: number
          total_net: number
          total_taxable: number
          updated_at: string
          version: number
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          calculated_at?: string | null
          calculated_by?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          employee_count?: number
          id?: string
          is_test?: boolean
          locked_at?: string | null
          locked_by?: string | null
          notes?: string | null
          paid_at?: string | null
          payment_reference?: string | null
          payroll_group_id: string
          period_id: string
          reference: string
          run_type?: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          total_cost?: number
          total_deductions?: number
          total_employer?: number
          total_gross?: number
          total_net?: number
          total_taxable?: number
          updated_at?: string
          version?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          calculated_at?: string | null
          calculated_by?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          employee_count?: number
          id?: string
          is_test?: boolean
          locked_at?: string | null
          locked_by?: string | null
          notes?: string | null
          paid_at?: string | null
          payment_reference?: string | null
          payroll_group_id?: string
          period_id?: string
          reference?: string
          run_type?: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          total_cost?: number
          total_deductions?: number
          total_employer?: number
          total_gross?: number
          total_net?: number
          total_taxable?: number
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_runs_payroll_group_id_fkey"
            columns: ["payroll_group_id"]
            isOneToOne: false
            referencedRelation: "payroll_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_runs_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "payroll_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_source_links: {
        Row: {
          amount: number | null
          created_at: string
          id: string
          note: string | null
          run_id: string
          snapshot_id: string | null
          source_id: string
          source_type: string
        }
        Insert: {
          amount?: number | null
          created_at?: string
          id?: string
          note?: string | null
          run_id: string
          snapshot_id?: string | null
          source_id: string
          source_type: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          id?: string
          note?: string | null
          run_id?: string
          snapshot_id?: string | null
          source_id?: string
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_source_links_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_source_links_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "payroll_employee_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_tax_credits: {
        Row: {
          amount: number
          created_at: string
          credit_type_id: string
          currency_code: string
          id: string
          rule_set_id: string | null
          run_id: string
          snapshot_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          credit_type_id: string
          currency_code: string
          id?: string
          rule_set_id?: string | null
          run_id: string
          snapshot_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          credit_type_id?: string
          currency_code?: string
          id?: string
          rule_set_id?: string | null
          run_id?: string
          snapshot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_tax_credits_credit_type_id_fkey"
            columns: ["credit_type_id"]
            isOneToOne: false
            referencedRelation: "statutory_credit_types"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "payroll_tax_credits_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "statutory_rule_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_tax_credits_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_tax_credits_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "payroll_employee_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      payslips: {
        Row: {
          company_id: string
          created_at: string
          document_id: string | null
          employee_id: string
          id: string
          payslip_number: string
          period_code: string
          published: boolean
          published_at: string | null
          run_id: string
          snapshot_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          document_id?: string | null
          employee_id: string
          id?: string
          payslip_number: string
          period_code: string
          published?: boolean
          published_at?: string | null
          run_id: string
          snapshot_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          document_id?: string | null
          employee_id?: string
          id?: string
          payslip_number?: string
          period_code?: string
          published?: boolean
          published_at?: string | null
          run_id?: string
          snapshot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payslips_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "payslips_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "payroll_employee_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      per_diem_rates: {
        Row: {
          accommodation_provided_amount: number | null
          approved_at: string | null
          approved_by: string | null
          company_id: string
          created_at: string
          currency_code: string
          daily_amount: number
          destination: string | null
          destination_type: string
          effective_from: string
          effective_to: string | null
          entered_by: string | null
          environment_scope: string
          grade_id: string | null
          id: string
          is_placeholder: boolean
          is_test: boolean
          meals_provided_amount: number | null
          policy_approved_on: string | null
          policy_document: string | null
          policy_document_id: string | null
          policy_reference: string | null
          source_reference: string | null
          status: string
          updated_at: string
          verified_at: string | null
          verified_by: string | null
          version: number
        }
        Insert: {
          accommodation_provided_amount?: number | null
          approved_at?: string | null
          approved_by?: string | null
          company_id: string
          created_at?: string
          currency_code: string
          daily_amount: number
          destination?: string | null
          destination_type?: string
          effective_from: string
          effective_to?: string | null
          entered_by?: string | null
          environment_scope?: string
          grade_id?: string | null
          id?: string
          is_placeholder?: boolean
          is_test?: boolean
          meals_provided_amount?: number | null
          policy_approved_on?: string | null
          policy_document?: string | null
          policy_document_id?: string | null
          policy_reference?: string | null
          source_reference?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          version?: number
        }
        Update: {
          accommodation_provided_amount?: number | null
          approved_at?: string | null
          approved_by?: string | null
          company_id?: string
          created_at?: string
          currency_code?: string
          daily_amount?: number
          destination?: string | null
          destination_type?: string
          effective_from?: string
          effective_to?: string | null
          entered_by?: string | null
          environment_scope?: string
          grade_id?: string | null
          id?: string
          is_placeholder?: boolean
          is_test?: boolean
          meals_provided_amount?: number | null
          policy_approved_on?: string | null
          policy_document?: string | null
          policy_document_id?: string | null
          policy_reference?: string | null
          source_reference?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "per_diem_rates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "per_diem_rates_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "per_diem_rates_policy_document_id_fkey"
            columns: ["policy_document_id"]
            isOneToOne: false
            referencedRelation: "commissioning_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_cycle_participants: {
        Row: {
          added_at: string
          cycle_id: string
          employee_id: string
          exclusion_reason: string | null
          id: string
          is_eligible: boolean
          reviewer_employee_id: string | null
        }
        Insert: {
          added_at?: string
          cycle_id: string
          employee_id: string
          exclusion_reason?: string | null
          id?: string
          is_eligible?: boolean
          reviewer_employee_id?: string | null
        }
        Update: {
          added_at?: string
          cycle_id?: string
          employee_id?: string
          exclusion_reason?: string | null
          id?: string
          is_eligible?: boolean
          reviewer_employee_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_cycle_participants_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_cycle_participants_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "performance_cycle_participants_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_cycle_participants_reviewer_employee_id_fkey"
            columns: ["reviewer_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "performance_cycle_participants_reviewer_employee_id_fkey"
            columns: ["reviewer_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_cycles: {
        Row: {
          allow_self_assessment: boolean
          calibration_due: string | null
          code: string
          company_id: string
          competency_weight_percent: number
          created_at: string
          created_by: string | null
          cycle_type: string
          finalised_at: string | null
          finalised_by: string | null
          goal_weight_percent: number
          id: string
          manager_review_due: string | null
          min_evidence_items: number
          name: string
          opened_at: string | null
          period_end: string
          period_start: string
          rating_scale_id: string | null
          require_calibration: boolean
          require_evidence_for_top_ratings: boolean
          self_assessment_due: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allow_self_assessment?: boolean
          calibration_due?: string | null
          code: string
          company_id: string
          competency_weight_percent?: number
          created_at?: string
          created_by?: string | null
          cycle_type?: string
          finalised_at?: string | null
          finalised_by?: string | null
          goal_weight_percent?: number
          id?: string
          manager_review_due?: string | null
          min_evidence_items?: number
          name: string
          opened_at?: string | null
          period_end: string
          period_start: string
          rating_scale_id?: string | null
          require_calibration?: boolean
          require_evidence_for_top_ratings?: boolean
          self_assessment_due?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allow_self_assessment?: boolean
          calibration_due?: string | null
          code?: string
          company_id?: string
          competency_weight_percent?: number
          created_at?: string
          created_by?: string | null
          cycle_type?: string
          finalised_at?: string | null
          finalised_by?: string | null
          goal_weight_percent?: number
          id?: string
          manager_review_due?: string | null
          min_evidence_items?: number
          name?: string
          opened_at?: string | null
          period_end?: string
          period_start?: string
          rating_scale_id?: string | null
          require_calibration?: boolean
          require_evidence_for_top_ratings?: boolean
          self_assessment_due?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_cycles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_cycles_rating_scale_id_fkey"
            columns: ["rating_scale_id"]
            isOneToOne: false
            referencedRelation: "rating_scales"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_evidence: {
        Row: {
          company_id: string
          competency_id: string | null
          created_at: string
          cycle_id: string | null
          detail: string | null
          document_id: string | null
          employee_id: string
          evidence_date: string
          evidence_type: string
          goal_id: string | null
          id: string
          source: string | null
          submitted_by: string | null
          title: string
        }
        Insert: {
          company_id: string
          competency_id?: string | null
          created_at?: string
          cycle_id?: string | null
          detail?: string | null
          document_id?: string | null
          employee_id: string
          evidence_date?: string
          evidence_type?: string
          goal_id?: string | null
          id?: string
          source?: string | null
          submitted_by?: string | null
          title: string
        }
        Update: {
          company_id?: string
          competency_id?: string | null
          created_at?: string
          cycle_id?: string | null
          detail?: string | null
          document_id?: string | null
          employee_id?: string
          evidence_date?: string
          evidence_type?: string
          goal_id?: string | null
          id?: string
          source?: string | null
          submitted_by?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_evidence_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_evidence_competency_id_fkey"
            columns: ["competency_id"]
            isOneToOne: false
            referencedRelation: "competencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_evidence_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_evidence_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_evidence_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "performance_evidence_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_evidence_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "employee_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_reviews: {
        Row: {
          acknowledged_at: string | null
          calculated_score: number | null
          calibrated_score: number | null
          company_id: string
          competency_score: number | null
          created_at: string
          cycle_id: string
          employee_acknowledgement: string | null
          employee_id: string
          final_rating_label: string | null
          final_score: number | null
          finalised_at: string | null
          finalised_by: string | null
          goal_score: number | null
          id: string
          manager_comment: string | null
          manager_submitted_at: string | null
          rating_scale_id: string | null
          reviewer_employee_id: string | null
          score_breakdown: Json | null
          self_comment: string | null
          self_submitted_at: string | null
          shared_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          acknowledged_at?: string | null
          calculated_score?: number | null
          calibrated_score?: number | null
          company_id: string
          competency_score?: number | null
          created_at?: string
          cycle_id: string
          employee_acknowledgement?: string | null
          employee_id: string
          final_rating_label?: string | null
          final_score?: number | null
          finalised_at?: string | null
          finalised_by?: string | null
          goal_score?: number | null
          id?: string
          manager_comment?: string | null
          manager_submitted_at?: string | null
          rating_scale_id?: string | null
          reviewer_employee_id?: string | null
          score_breakdown?: Json | null
          self_comment?: string | null
          self_submitted_at?: string | null
          shared_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          calculated_score?: number | null
          calibrated_score?: number | null
          company_id?: string
          competency_score?: number | null
          created_at?: string
          cycle_id?: string
          employee_acknowledgement?: string | null
          employee_id?: string
          final_rating_label?: string | null
          final_score?: number | null
          finalised_at?: string | null
          finalised_by?: string | null
          goal_score?: number | null
          id?: string
          manager_comment?: string | null
          manager_submitted_at?: string | null
          rating_scale_id?: string | null
          reviewer_employee_id?: string | null
          score_breakdown?: Json | null
          self_comment?: string | null
          self_submitted_at?: string | null
          shared_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_reviews_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_reviews_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_reviews_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "performance_reviews_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_reviews_rating_scale_id_fkey"
            columns: ["rating_scale_id"]
            isOneToOne: false
            referencedRelation: "rating_scales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_reviews_reviewer_employee_id_fkey"
            columns: ["reviewer_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "performance_reviews_reviewer_employee_id_fkey"
            columns: ["reviewer_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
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
      policies: {
        Row: {
          category: string
          code: string
          company_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_archived: boolean
          owner_employee_id: string | null
          review_cycle_months: number | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          category?: string
          code: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_archived?: boolean
          owner_employee_id?: string | null
          review_cycle_months?: number | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          category?: string
          code?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_archived?: boolean
          owner_employee_id?: string | null
          review_cycle_months?: number | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "policies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policies_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "policies_owner_employee_id_fkey"
            columns: ["owner_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      policy_acknowledgements: {
        Row: {
          acknowledged_at: string
          acknowledged_by: string | null
          company_id: string
          document_id: string | null
          employee_id: string
          id: string
          ip_address: string | null
          method: string
          note: string | null
          version_id: string
        }
        Insert: {
          acknowledged_at?: string
          acknowledged_by?: string | null
          company_id: string
          document_id?: string | null
          employee_id: string
          id?: string
          ip_address?: string | null
          method?: string
          note?: string | null
          version_id: string
        }
        Update: {
          acknowledged_at?: string
          acknowledged_by?: string | null
          company_id?: string
          document_id?: string | null
          employee_id?: string
          id?: string
          ip_address?: string | null
          method?: string
          note?: string | null
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "policy_acknowledgements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policy_acknowledgements_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policy_acknowledgements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "policy_acknowledgements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policy_acknowledgements_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "policy_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      policy_audiences: {
        Row: {
          branch_id: string | null
          created_at: string
          department_id: string | null
          employment_type: string | null
          grade_id: string | null
          id: string
          position_id: string | null
          version_id: string
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          department_id?: string | null
          employment_type?: string | null
          grade_id?: string | null
          id?: string
          position_id?: string | null
          version_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          department_id?: string | null
          employment_type?: string | null
          grade_id?: string | null
          id?: string
          position_id?: string | null
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "policy_audiences_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policy_audiences_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policy_audiences_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policy_audiences_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policy_audiences_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "policy_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      policy_versions: {
        Row: {
          acknowledgement_due_days: number
          applies_to_all: boolean
          approved_at: string | null
          approved_by: string | null
          body: string | null
          created_at: string
          created_by: string | null
          document_id: string | null
          effective_from: string
          effective_to: string | null
          id: string
          policy_id: string
          published_at: string | null
          published_by: string | null
          requires_acknowledgement: boolean
          status: string
          summary_of_changes: string | null
          updated_at: string
          version_number: number
        }
        Insert: {
          acknowledgement_due_days?: number
          applies_to_all?: boolean
          approved_at?: string | null
          approved_by?: string | null
          body?: string | null
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          effective_from: string
          effective_to?: string | null
          id?: string
          policy_id: string
          published_at?: string | null
          published_by?: string | null
          requires_acknowledgement?: boolean
          status?: string
          summary_of_changes?: string | null
          updated_at?: string
          version_number: number
        }
        Update: {
          acknowledgement_due_days?: number
          applies_to_all?: boolean
          approved_at?: string | null
          approved_by?: string | null
          body?: string | null
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          policy_id?: string
          published_at?: string | null
          published_by?: string | null
          requires_acknowledgement?: boolean
          status?: string
          summary_of_changes?: string | null
          updated_at?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "policy_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policy_versions_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "policies"
            referencedColumns: ["id"]
          },
        ]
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
      ppe_issues: {
        Row: {
          company_id: string
          condition_on_return: string | null
          created_at: string
          employee_acknowledged_at: string | null
          employee_id: string
          fit_tested_on: string | null
          id: string
          issued_by: string | null
          issued_on: string
          note: string | null
          ppe_type_id: string
          quantity: number
          replacement_due: string | null
          returned_on: string | null
          serial_number: string | null
          size: string | null
          status: string
          updated_at: string
        }
        Insert: {
          company_id: string
          condition_on_return?: string | null
          created_at?: string
          employee_acknowledged_at?: string | null
          employee_id: string
          fit_tested_on?: string | null
          id?: string
          issued_by?: string | null
          issued_on?: string
          note?: string | null
          ppe_type_id: string
          quantity?: number
          replacement_due?: string | null
          returned_on?: string | null
          serial_number?: string | null
          size?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          condition_on_return?: string | null
          created_at?: string
          employee_acknowledged_at?: string | null
          employee_id?: string
          fit_tested_on?: string | null
          id?: string
          issued_by?: string | null
          issued_on?: string
          note?: string | null
          ppe_type_id?: string
          quantity?: number
          replacement_due?: string | null
          returned_on?: string | null
          serial_number?: string | null
          size?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ppe_issues_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ppe_issues_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "ppe_issues_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ppe_issues_ppe_type_id_fkey"
            columns: ["ppe_type_id"]
            isOneToOne: false
            referencedRelation: "ppe_types"
            referencedColumns: ["id"]
          },
        ]
      }
      ppe_types: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          description: string | null
          id: string
          is_archived: boolean
          name: string
          replacement_months: number | null
          requires_fit_test: boolean
          updated_at: string
        }
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          name: string
          replacement_months?: number | null
          requires_fit_test?: boolean
          updated_at?: string
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          replacement_months?: number | null
          requires_fit_test?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ppe_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      probation_checkins: {
        Row: {
          checkin_date: string
          concerns_raised: boolean
          conducted_by: string | null
          created_at: string
          created_by: string | null
          document_id: string | null
          employee_comment: string | null
          id: string
          probation_id: string
          summary: string | null
          support_agreed: string | null
        }
        Insert: {
          checkin_date: string
          concerns_raised?: boolean
          conducted_by?: string | null
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_comment?: string | null
          id?: string
          probation_id: string
          summary?: string | null
          support_agreed?: string | null
        }
        Update: {
          checkin_date?: string
          concerns_raised?: boolean
          conducted_by?: string | null
          created_at?: string
          created_by?: string | null
          document_id?: string | null
          employee_comment?: string | null
          id?: string
          probation_id?: string
          summary?: string | null
          support_agreed?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "probation_checkins_conducted_by_fkey"
            columns: ["conducted_by"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "probation_checkins_conducted_by_fkey"
            columns: ["conducted_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "probation_checkins_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "probation_checkins_probation_id_fkey"
            columns: ["probation_id"]
            isOneToOne: false
            referencedRelation: "probation_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      probation_objectives: {
        Row: {
          assessment_note: string | null
          created_at: string
          description: string | null
          id: string
          measure: string | null
          probation_id: string
          sort_order: number
          status: string
          target_date: string | null
          title: string
          updated_at: string
          weight: number
        }
        Insert: {
          assessment_note?: string | null
          created_at?: string
          description?: string | null
          id?: string
          measure?: string | null
          probation_id: string
          sort_order?: number
          status?: string
          target_date?: string | null
          title: string
          updated_at?: string
          weight?: number
        }
        Update: {
          assessment_note?: string | null
          created_at?: string
          description?: string | null
          id?: string
          measure?: string | null
          probation_id?: string
          sort_order?: number
          status?: string
          target_date?: string | null
          title?: string
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "probation_objectives_probation_id_fkey"
            columns: ["probation_id"]
            isOneToOne: false
            referencedRelation: "probation_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      probation_periods: {
        Row: {
          company_id: string
          confirmation_letter_id: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          employee_id: string
          end_date: string
          extension_count: number
          id: string
          original_end_date: string | null
          outcome: string | null
          outcome_note: string | null
          start_date: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          company_id: string
          confirmation_letter_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          employee_id: string
          end_date: string
          extension_count?: number
          id?: string
          original_end_date?: string | null
          outcome?: string | null
          outcome_note?: string | null
          start_date: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          confirmation_letter_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          employee_id?: string
          end_date?: string
          extension_count?: number
          id?: string
          original_end_date?: string | null
          outcome?: string | null
          outcome_note?: string | null
          start_date?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "probation_periods_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "probation_periods_confirmation_letter_id_fkey"
            columns: ["confirmation_letter_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "probation_periods_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "probation_periods_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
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
      rating_scale_points: {
        Row: {
          description: string | null
          evidence_expectation: string | null
          id: string
          label: string
          scale_id: string
          sort_order: number
          value: number
        }
        Insert: {
          description?: string | null
          evidence_expectation?: string | null
          id?: string
          label: string
          scale_id: string
          sort_order?: number
          value: number
        }
        Update: {
          description?: string | null
          evidence_expectation?: string | null
          id?: string
          label?: string
          scale_id?: string
          sort_order?: number
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "rating_scale_points_scale_id_fkey"
            columns: ["scale_id"]
            isOneToOne: false
            referencedRelation: "rating_scales"
            referencedColumns: ["id"]
          },
        ]
      }
      rating_scales: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          description: string | null
          id: string
          is_archived: boolean
          name: string
          updated_at: string
        }
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rating_scales_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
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
      recognition_types: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          currency_code: string | null
          default_amount: number | null
          description: string | null
          has_monetary_value: boolean
          id: string
          is_archived: boolean
          name: string
          requires_approval: boolean
          updated_at: string
        }
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          currency_code?: string | null
          default_amount?: number | null
          description?: string | null
          has_monetary_value?: boolean
          id?: string
          is_archived?: boolean
          name: string
          requires_approval?: boolean
          updated_at?: string
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          currency_code?: string | null
          default_amount?: number | null
          description?: string | null
          has_monetary_value?: boolean
          id?: string
          is_archived?: boolean
          name?: string
          requires_approval?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recognition_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      recognitions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          awarded_on: string
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string | null
          employee_id: string
          id: string
          is_public: boolean
          monetary_amount: number | null
          nominated_by_employee_id: string | null
          payroll_run_id: string | null
          reason: string
          recognition_type_id: string
          status: string
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          awarded_on?: string
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          employee_id: string
          id?: string
          is_public?: boolean
          monetary_amount?: number | null
          nominated_by_employee_id?: string | null
          payroll_run_id?: string | null
          reason: string
          recognition_type_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          awarded_on?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          employee_id?: string
          id?: string
          is_public?: boolean
          monetary_amount?: number | null
          nominated_by_employee_id?: string | null
          payroll_run_id?: string | null
          reason?: string
          recognition_type_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recognitions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recognitions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "recognitions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recognitions_nominated_by_employee_id_fkey"
            columns: ["nominated_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "recognitions_nominated_by_employee_id_fkey"
            columns: ["nominated_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recognitions_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recognitions_recognition_type_id_fkey"
            columns: ["recognition_type_id"]
            isOneToOne: false
            referencedRelation: "recognition_types"
            referencedColumns: ["id"]
          },
        ]
      }
      recruitment_stages: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          id: string
          is_archived: boolean
          is_terminal: boolean
          name: string
          requires_score: boolean
          stage_kind: string
          stage_order: number
          updated_at: string
        }
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          id?: string
          is_archived?: boolean
          is_terminal?: boolean
          name: string
          requires_score?: boolean
          stage_kind?: string
          stage_order: number
          updated_at?: string
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          id?: string
          is_archived?: boolean
          is_terminal?: boolean
          name?: string
          requires_score?: boolean
          stage_kind?: string
          stage_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recruitment_stages_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      report_definitions: {
        Row: {
          available_columns: Json | null
          category: string
          code: string
          created_at: string
          data_category: string
          default_parameters: Json | null
          description: string
          id: string
          is_archived: boolean
          name: string
          required_permission: string
          source_function: string
          supports_csv: boolean
          supports_excel: boolean
          supports_pdf: boolean
          updated_at: string
        }
        Insert: {
          available_columns?: Json | null
          category?: string
          code: string
          created_at?: string
          data_category: string
          default_parameters?: Json | null
          description: string
          id?: string
          is_archived?: boolean
          name: string
          required_permission: string
          source_function: string
          supports_csv?: boolean
          supports_excel?: boolean
          supports_pdf?: boolean
          updated_at?: string
        }
        Update: {
          available_columns?: Json | null
          category?: string
          code?: string
          created_at?: string
          data_category?: string
          default_parameters?: Json | null
          description?: string
          id?: string
          is_archived?: boolean
          name?: string
          required_permission?: string
          source_function?: string
          supports_csv?: boolean
          supports_excel?: boolean
          supports_pdf?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_definitions_data_category_fkey"
            columns: ["data_category"]
            isOneToOne: false
            referencedRelation: "data_categories"
            referencedColumns: ["code"]
          },
        ]
      }
      report_export_jobs: {
        Row: {
          attempts: number
          byte_size: number | null
          company_id: string | null
          download_count: number
          downloaded_at: string | null
          error: string | null
          expires_at: string | null
          export_id: string | null
          finished_at: string | null
          format: string
          id: string
          idempotency_key: string | null
          max_attempts: number
          parameters: Json
          report_code: string
          report_id: string | null
          requested_at: string
          requested_by: string
          row_count: number | null
          schedule_id: string | null
          started_at: string | null
          status: string
          storage_path: string | null
        }
        Insert: {
          attempts?: number
          byte_size?: number | null
          company_id?: string | null
          download_count?: number
          downloaded_at?: string | null
          error?: string | null
          expires_at?: string | null
          export_id?: string | null
          finished_at?: string | null
          format: string
          id?: string
          idempotency_key?: string | null
          max_attempts?: number
          parameters?: Json
          report_code: string
          report_id?: string | null
          requested_at?: string
          requested_by: string
          row_count?: number | null
          schedule_id?: string | null
          started_at?: string | null
          status?: string
          storage_path?: string | null
        }
        Update: {
          attempts?: number
          byte_size?: number | null
          company_id?: string | null
          download_count?: number
          downloaded_at?: string | null
          error?: string | null
          expires_at?: string | null
          export_id?: string | null
          finished_at?: string | null
          format?: string
          id?: string
          idempotency_key?: string | null
          max_attempts?: number
          parameters?: Json
          report_code?: string
          report_id?: string | null
          requested_at?: string
          requested_by?: string
          row_count?: number | null
          schedule_id?: string | null
          started_at?: string | null
          status?: string
          storage_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "report_export_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_export_jobs_export_id_fkey"
            columns: ["export_id"]
            isOneToOne: false
            referencedRelation: "report_exports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_export_jobs_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "report_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_export_jobs_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "report_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      report_exports: {
        Row: {
          byte_size: number | null
          company_id: string | null
          created_at: string
          data_category: string | null
          delivery: string
          expires_at: string | null
          exported_at: string
          exported_by: string | null
          format: string
          id: string
          ip_address: string | null
          job_id: string | null
          parameters: Json | null
          report_code: string
          report_id: string | null
          row_count: number
          schedule_id: string | null
          storage_path: string | null
        }
        Insert: {
          byte_size?: number | null
          company_id?: string | null
          created_at?: string
          data_category?: string | null
          delivery?: string
          expires_at?: string | null
          exported_at?: string
          exported_by?: string | null
          format: string
          id?: string
          ip_address?: string | null
          job_id?: string | null
          parameters?: Json | null
          report_code: string
          report_id?: string | null
          row_count?: number
          schedule_id?: string | null
          storage_path?: string | null
        }
        Update: {
          byte_size?: number | null
          company_id?: string | null
          created_at?: string
          data_category?: string | null
          delivery?: string
          expires_at?: string | null
          exported_at?: string
          exported_by?: string | null
          format?: string
          id?: string
          ip_address?: string | null
          job_id?: string | null
          parameters?: Json | null
          report_code?: string
          report_id?: string | null
          row_count?: number
          schedule_id?: string | null
          storage_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "report_exports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_exports_data_category_fkey"
            columns: ["data_category"]
            isOneToOne: false
            referencedRelation: "data_categories"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "report_exports_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "report_export_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_exports_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "report_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_exports_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "report_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      report_schedule_recipients: {
        Row: {
          employee_id: string
          id: string
          schedule_id: string
        }
        Insert: {
          employee_id: string
          id?: string
          schedule_id: string
        }
        Update: {
          employee_id?: string
          id?: string
          schedule_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_schedule_recipients_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "report_schedule_recipients_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_schedule_recipients_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "report_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      report_schedules: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          day_of_month: number | null
          day_of_week: number | null
          format: string
          frequency: string
          id: string
          is_active: boolean
          last_run_at: string | null
          name: string
          next_run_on: string | null
          report_id: string
          saved_view_id: string | null
          send_at: string
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          day_of_month?: number | null
          day_of_week?: number | null
          format?: string
          frequency: string
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          name: string
          next_run_on?: string | null
          report_id: string
          saved_view_id?: string | null
          send_at?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          day_of_month?: number | null
          day_of_week?: number | null
          format?: string
          frequency?: string
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          name?: string
          next_run_on?: string | null
          report_id?: string
          saved_view_id?: string | null
          send_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_schedules_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_schedules_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "report_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_schedules_saved_view_id_fkey"
            columns: ["saved_view_id"]
            isOneToOne: false
            referencedRelation: "saved_report_views"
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
      retention_archives: {
        Row: {
          action_taken: string
          archived_at: string
          candidate_id: string
          company_id: string | null
          id: string
          record_class: string
          run_id: string | null
          snapshot: Json
        }
        Insert: {
          action_taken: string
          archived_at?: string
          candidate_id: string
          company_id?: string | null
          id?: string
          record_class?: string
          run_id?: string | null
          snapshot: Json
        }
        Update: {
          action_taken?: string
          archived_at?: string
          candidate_id?: string
          company_id?: string | null
          id?: string
          record_class?: string
          run_id?: string | null
          snapshot?: Json
        }
        Relationships: [
          {
            foreignKeyName: "retention_archives_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "retention_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      retention_assessments: {
        Row: {
          assessed_by: string | null
          assessed_on: string
          company_id: string
          created_at: string
          employee_id: string
          id: string
          impact_level: string
          reasoning: string
          retention_actions: string | null
          review_due: string | null
          risk_level: string
        }
        Insert: {
          assessed_by?: string | null
          assessed_on?: string
          company_id: string
          created_at?: string
          employee_id: string
          id?: string
          impact_level?: string
          reasoning: string
          retention_actions?: string | null
          review_due?: string | null
          risk_level: string
        }
        Update: {
          assessed_by?: string | null
          assessed_on?: string
          company_id?: string
          created_at?: string
          employee_id?: string
          id?: string
          impact_level?: string
          reasoning?: string
          retention_actions?: string | null
          review_due?: string | null
          risk_level?: string
        }
        Relationships: [
          {
            foreignKeyName: "retention_assessments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "retention_assessments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "retention_assessments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      retention_holds: {
        Row: {
          candidate_id: string
          expires_on: string | null
          hold_type: string
          id: string
          placed_at: string
          placed_by: string | null
          placed_by_name: string
          reason: string
          release_reason: string | null
          released_at: string | null
          released_by: string | null
        }
        Insert: {
          candidate_id: string
          expires_on?: string | null
          hold_type: string
          id?: string
          placed_at?: string
          placed_by?: string | null
          placed_by_name: string
          reason: string
          release_reason?: string | null
          released_at?: string | null
          released_by?: string | null
        }
        Update: {
          candidate_id?: string
          expires_on?: string | null
          hold_type?: string
          id?: string
          placed_at?: string
          placed_by?: string | null
          placed_by_name?: string
          reason?: string
          release_reason?: string | null
          released_at?: string | null
          released_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "retention_holds_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      retention_policies: {
        Row: {
          action: string
          approved_by_name: string
          approved_by_role: string
          approved_on: string
          company_id: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          legal_basis: string
          policy_reference: string
          record_class: string
          retain_months: number
        }
        Insert: {
          action?: string
          approved_by_name: string
          approved_by_role: string
          approved_on: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          legal_basis: string
          policy_reference: string
          record_class?: string
          retain_months: number
        }
        Update: {
          action?: string
          approved_by_name?: string
          approved_by_role?: string
          approved_on?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          legal_basis?: string
          policy_reference?: string
          record_class?: string
          retain_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "retention_policies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      retention_run_items: {
        Row: {
          candidate_id: string
          decision: string
          exempt_reason: string | null
          id: string
          outcome: string | null
          outcome_at: string | null
          outcome_reason: string | null
          run_id: string
        }
        Insert: {
          candidate_id: string
          decision: string
          exempt_reason?: string | null
          id?: string
          outcome?: string | null
          outcome_at?: string | null
          outcome_reason?: string | null
          run_id: string
        }
        Update: {
          candidate_id?: string
          decision?: string
          exempt_reason?: string | null
          id?: string
          outcome?: string | null
          outcome_at?: string | null
          outcome_reason?: string | null
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "retention_run_items_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "retention_run_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "retention_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      retention_runs: {
        Row: {
          anonymised_count: number
          approval_note: string | null
          approved_at: string | null
          approved_by: string | null
          approved_by_name: string | null
          as_of: string
          company_id: string | null
          eligible_count: number
          error: string | null
          executed_at: string | null
          exempt_count: number
          id: string
          idempotency_key: string | null
          purged_count: number
          record_class: string
          requested_at: string
          requested_by: string | null
          requested_by_name: string | null
          skipped_at_execution: number
          status: string
        }
        Insert: {
          anonymised_count?: number
          approval_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          as_of?: string
          company_id?: string | null
          eligible_count?: number
          error?: string | null
          executed_at?: string | null
          exempt_count?: number
          id?: string
          idempotency_key?: string | null
          purged_count?: number
          record_class?: string
          requested_at?: string
          requested_by?: string | null
          requested_by_name?: string | null
          skipped_at_execution?: number
          status?: string
        }
        Update: {
          anonymised_count?: number
          approval_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          as_of?: string
          company_id?: string | null
          eligible_count?: number
          error?: string | null
          executed_at?: string | null
          exempt_count?: number
          id?: string
          idempotency_key?: string | null
          purged_count?: number
          record_class?: string
          requested_at?: string
          requested_by?: string | null
          requested_by_name?: string | null
          skipped_at_execution?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "retention_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      return_to_work: {
        Row: {
          absence_end: string | null
          absence_start: string
          adjustments_agreed: string | null
          company_id: string
          created_at: string
          created_by: string | null
          employee_id: string
          fit_for_full_duties: boolean | null
          id: string
          injury_id: string | null
          interview_held_on: string | null
          interviewer_employee_id: string | null
          medical_clearance_document_id: string | null
          notes: string | null
          restrictions: string | null
          review_date: string | null
          status: string
          updated_at: string
        }
        Insert: {
          absence_end?: string | null
          absence_start: string
          adjustments_agreed?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          employee_id: string
          fit_for_full_duties?: boolean | null
          id?: string
          injury_id?: string | null
          interview_held_on?: string | null
          interviewer_employee_id?: string | null
          medical_clearance_document_id?: string | null
          notes?: string | null
          restrictions?: string | null
          review_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          absence_end?: string | null
          absence_start?: string
          adjustments_agreed?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          employee_id?: string
          fit_for_full_duties?: boolean | null
          id?: string
          injury_id?: string | null
          interview_held_on?: string | null
          interviewer_employee_id?: string | null
          medical_clearance_document_id?: string | null
          notes?: string | null
          restrictions?: string | null
          review_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "return_to_work_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_to_work_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "return_to_work_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_to_work_injury_id_fkey"
            columns: ["injury_id"]
            isOneToOne: false
            referencedRelation: "hse_injuries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_to_work_interviewer_employee_id_fkey"
            columns: ["interviewer_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "return_to_work_interviewer_employee_id_fkey"
            columns: ["interviewer_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_to_work_medical_clearance_document_id_fkey"
            columns: ["medical_clearance_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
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
      review_competency_ratings: {
        Row: {
          competency_id: string
          evidence_count: number
          id: string
          manager_comment: string | null
          manager_score: number | null
          review_id: string
          self_comment: string | null
          self_score: number | null
        }
        Insert: {
          competency_id: string
          evidence_count?: number
          id?: string
          manager_comment?: string | null
          manager_score?: number | null
          review_id: string
          self_comment?: string | null
          self_score?: number | null
        }
        Update: {
          competency_id?: string
          evidence_count?: number
          id?: string
          manager_comment?: string | null
          manager_score?: number | null
          review_id?: string
          self_comment?: string | null
          self_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "review_competency_ratings_competency_id_fkey"
            columns: ["competency_id"]
            isOneToOne: false
            referencedRelation: "competencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_competency_ratings_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "performance_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      review_goal_ratings: {
        Row: {
          evidence_count: number
          goal_id: string
          id: string
          manager_comment: string | null
          manager_score: number | null
          review_id: string
          self_comment: string | null
          self_score: number | null
        }
        Insert: {
          evidence_count?: number
          goal_id: string
          id?: string
          manager_comment?: string | null
          manager_score?: number | null
          review_id: string
          self_comment?: string | null
          self_score?: number | null
        }
        Update: {
          evidence_count?: number
          goal_id?: string
          id?: string
          manager_comment?: string | null
          manager_score?: number | null
          review_id?: string
          self_comment?: string | null
          self_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "review_goal_ratings_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "employee_goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_goal_ratings_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "performance_reviews"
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
      role_skill_requirements: {
        Row: {
          company_id: string | null
          created_at: string
          department_id: string | null
          grade_id: string | null
          id: string
          is_mandatory: boolean
          position_id: string | null
          required_level: number
          skill_id: string
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          department_id?: string | null
          grade_id?: string | null
          id?: string
          is_mandatory?: boolean
          position_id?: string | null
          required_level: number
          skill_id: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          department_id?: string | null
          grade_id?: string | null
          id?: string
          is_mandatory?: boolean
          position_id?: string | null
          required_level?: number
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_skill_requirements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_skill_requirements_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_skill_requirements_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_skill_requirements_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_skill_requirements_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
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
      salary_advance_requests: {
        Row: {
          amount: number
          company_id: string
          created_at: string
          currency_code: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          employee_id: string
          id: string
          reason: string
          recover_in_period_id: string | null
          requested_by: string
          status: string
        }
        Insert: {
          amount: number
          company_id: string
          created_at?: string
          currency_code?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          employee_id: string
          id?: string
          reason: string
          recover_in_period_id?: string | null
          requested_by: string
          status?: string
        }
        Update: {
          amount?: number
          company_id?: string
          created_at?: string
          currency_code?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          employee_id?: string
          id?: string
          reason?: string
          recover_in_period_id?: string | null
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "salary_advance_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salary_advance_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salary_advance_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "salary_advance_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salary_advance_requests_recover_in_period_id_fkey"
            columns: ["recover_in_period_id"]
            isOneToOne: false
            referencedRelation: "payroll_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salary_advance_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sanction_types: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          default_validity_months: number | null
          description: string | null
          ends_employment: boolean
          id: string
          is_archived: boolean
          name: string
          requires_hearing: boolean
          severity_rank: number
          updated_at: string
        }
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          default_validity_months?: number | null
          description?: string | null
          ends_employment?: boolean
          id?: string
          is_archived?: boolean
          name: string
          requires_hearing?: boolean
          severity_rank?: number
          updated_at?: string
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          default_validity_months?: number | null
          description?: string | null
          ends_employment?: boolean
          id?: string
          is_archived?: boolean
          name?: string
          requires_hearing?: boolean
          severity_rank?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sanction_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_report_views: {
        Row: {
          columns: Json | null
          company_id: string | null
          created_at: string
          id: string
          is_shared: boolean
          name: string
          owner_user_id: string
          parameters: Json
          report_id: string
          sort_order: string | null
          updated_at: string
        }
        Insert: {
          columns?: Json | null
          company_id?: string | null
          created_at?: string
          id?: string
          is_shared?: boolean
          name: string
          owner_user_id: string
          parameters?: Json
          report_id: string
          sort_order?: string | null
          updated_at?: string
        }
        Update: {
          columns?: Json | null
          company_id?: string | null
          created_at?: string
          id?: string
          is_shared?: boolean
          name?: string
          owner_user_id?: string
          parameters?: Json
          report_id?: string
          sort_order?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_report_views_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_report_views_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "report_definitions"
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
          code: string | null
          company_id: string | null
          created_at: string
          description: string | null
          expires_after_months: number | null
          id: string
          is_archived: boolean
          is_certifiable: boolean
          name: string
          rating_scale_id: string | null
          updated_at: string
        }
        Insert: {
          category?: string | null
          code?: string | null
          company_id?: string | null
          created_at?: string
          description?: string | null
          expires_after_months?: number | null
          id?: string
          is_archived?: boolean
          is_certifiable?: boolean
          name: string
          rating_scale_id?: string | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          code?: string | null
          company_id?: string | null
          created_at?: string
          description?: string | null
          expires_after_months?: number | null
          id?: string
          is_archived?: boolean
          is_certifiable?: boolean
          name?: string
          rating_scale_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "skills_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skills_rating_scale_id_fkey"
            columns: ["rating_scale_id"]
            isOneToOne: false
            referencedRelation: "rating_scales"
            referencedColumns: ["id"]
          },
        ]
      }
      statutory_calculation_bases: {
        Row: {
          code: string
          created_at: string
          description: string
          name: string
          requires_basis_rule: boolean
          resolution: string
        }
        Insert: {
          code: string
          created_at?: string
          description: string
          name: string
          requires_basis_rule?: boolean
          resolution: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string
          name?: string
          requires_basis_rule?: boolean
          resolution?: string
        }
        Relationships: []
      }
      statutory_credit_types: {
        Row: {
          code: string
          created_at: string
          credit_basis: string
          description: string
          is_active: boolean
          jurisdiction: string
          name: string
          requires_evidence: boolean
        }
        Insert: {
          code: string
          created_at?: string
          credit_basis?: string
          description: string
          is_active?: boolean
          jurisdiction?: string
          name: string
          requires_evidence?: boolean
        }
        Update: {
          code?: string
          created_at?: string
          credit_basis?: string
          description?: string
          is_active?: boolean
          jurisdiction?: string
          name?: string
          requires_evidence?: boolean
        }
        Relationships: []
      }
      statutory_returns: {
        Row: {
          authority_reference: string | null
          company_id: string
          created_at: string
          currency_code: string
          employee_count: number
          employee_total: number
          employer_total: number
          generated_at: string | null
          generated_by: string | null
          id: string
          notes: string | null
          period_code: string
          period_end: string
          period_start: string
          reference: string | null
          rule_type: string
          run_id: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          authority_reference?: string | null
          company_id: string
          created_at?: string
          currency_code: string
          employee_count?: number
          employee_total?: number
          employer_total?: number
          generated_at?: string | null
          generated_by?: string | null
          id?: string
          notes?: string | null
          period_code: string
          period_end: string
          period_start: string
          reference?: string | null
          rule_type: string
          run_id?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          authority_reference?: string | null
          company_id?: string
          created_at?: string
          currency_code?: string
          employee_count?: number
          employee_total?: number
          employer_total?: number
          generated_at?: string | null
          generated_by?: string | null
          id?: string
          notes?: string | null
          period_code?: string
          period_end?: string
          period_start?: string
          reference?: string | null
          rule_type?: string
          run_id?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "statutory_returns_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statutory_returns_rule_type_fkey"
            columns: ["rule_type"]
            isOneToOne: false
            referencedRelation: "statutory_rule_types"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "statutory_returns_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      statutory_rule_assignments: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          id: string
          rule_set_id: string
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
          rule_set_id: string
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
          rule_set_id?: string
          scope_ref?: string | null
          scope_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "statutory_rule_assignments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statutory_rule_assignments_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "statutory_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      statutory_rule_credits: {
        Row: {
          amount: number | null
          created_at: string
          credit_type_id: string
          id: string
          percentage: number | null
          period_basis: string
          rule_set_id: string
        }
        Insert: {
          amount?: number | null
          created_at?: string
          credit_type_id: string
          id?: string
          percentage?: number | null
          period_basis?: string
          rule_set_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          credit_type_id?: string
          id?: string
          percentage?: number | null
          period_basis?: string
          rule_set_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "statutory_rule_credits_credit_type_id_fkey"
            columns: ["credit_type_id"]
            isOneToOne: false
            referencedRelation: "statutory_credit_types"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "statutory_rule_credits_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "statutory_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      statutory_rule_sets: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          basis: string
          basis_rule_id: string | null
          calculation: string
          calculation_base: string
          ceiling_amount: number | null
          checksum: string | null
          code: string
          company_id: string | null
          created_at: string
          created_by: string | null
          currency_code: string
          deduction_type_id: string | null
          effective_from: string
          effective_to: string | null
          employee_rate: number | null
          employer_rate: number | null
          entered_by: string | null
          environment_scope: string
          fixed_amount: number | null
          floor_amount: number | null
          id: string
          is_active: boolean
          is_placeholder: boolean
          is_test: boolean
          jurisdiction: string
          kind: string
          name: string
          pay_frequency: string | null
          period_basis: string
          rule_type: string
          source_document: string | null
          source_document_id: string | null
          source_published_date: string | null
          source_reference: string | null
          status: string
          superseded_by: string | null
          verified_at: string | null
          verified_by: string | null
          version: number
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          basis?: string
          basis_rule_id?: string | null
          calculation: string
          calculation_base: string
          ceiling_amount?: number | null
          checksum?: string | null
          code: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deduction_type_id?: string | null
          effective_from: string
          effective_to?: string | null
          employee_rate?: number | null
          employer_rate?: number | null
          entered_by?: string | null
          environment_scope?: string
          fixed_amount?: number | null
          floor_amount?: number | null
          id?: string
          is_active?: boolean
          is_placeholder?: boolean
          is_test?: boolean
          jurisdiction?: string
          kind: string
          name: string
          pay_frequency?: string | null
          period_basis?: string
          rule_type: string
          source_document?: string | null
          source_document_id?: string | null
          source_published_date?: string | null
          source_reference?: string | null
          status?: string
          superseded_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
          version?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          basis?: string
          basis_rule_id?: string | null
          calculation?: string
          calculation_base?: string
          ceiling_amount?: number | null
          checksum?: string | null
          code?: string
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deduction_type_id?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_rate?: number | null
          employer_rate?: number | null
          entered_by?: string | null
          environment_scope?: string
          fixed_amount?: number | null
          floor_amount?: number | null
          id?: string
          is_active?: boolean
          is_placeholder?: boolean
          is_test?: boolean
          jurisdiction?: string
          kind?: string
          name?: string
          pay_frequency?: string | null
          period_basis?: string
          rule_type?: string
          source_document?: string | null
          source_document_id?: string | null
          source_published_date?: string | null
          source_reference?: string | null
          status?: string
          superseded_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "statutory_rule_sets_basis_rule_id_fkey"
            columns: ["basis_rule_id"]
            isOneToOne: false
            referencedRelation: "statutory_rule_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statutory_rule_sets_calculation_base_fkey"
            columns: ["calculation_base"]
            isOneToOne: false
            referencedRelation: "statutory_calculation_bases"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "statutory_rule_sets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statutory_rule_sets_deduction_type_id_fkey"
            columns: ["deduction_type_id"]
            isOneToOne: false
            referencedRelation: "deduction_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statutory_rule_sets_rule_type_fkey"
            columns: ["rule_type"]
            isOneToOne: false
            referencedRelation: "statutory_rule_types"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "statutory_rule_sets_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "commissioning_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statutory_rule_sets_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "statutory_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      statutory_rule_types: {
        Row: {
          calculation_sequence: number
          code: string
          created_at: string
          default_calculation_base: string
          description: string
          has_employee_component: boolean
          has_employer_component: boolean
          is_active: boolean
          is_company_specific: boolean
          jurisdiction: string
          name: string
          payslip_label: string
          requires_bands: boolean
          requires_ceiling: boolean
          scope: string
        }
        Insert: {
          calculation_sequence: number
          code: string
          created_at?: string
          default_calculation_base: string
          description: string
          has_employee_component?: boolean
          has_employer_component?: boolean
          is_active?: boolean
          is_company_specific?: boolean
          jurisdiction?: string
          name: string
          payslip_label: string
          requires_bands?: boolean
          requires_ceiling?: boolean
          scope?: string
        }
        Update: {
          calculation_sequence?: number
          code?: string
          created_at?: string
          default_calculation_base?: string
          description?: string
          has_employee_component?: boolean
          has_employer_component?: boolean
          is_active?: boolean
          is_company_specific?: boolean
          jurisdiction?: string
          name?: string
          payslip_label?: string
          requires_bands?: boolean
          requires_ceiling?: boolean
          scope?: string
        }
        Relationships: [
          {
            foreignKeyName: "statutory_rule_types_base_fkey"
            columns: ["default_calculation_base"]
            isOneToOne: false
            referencedRelation: "statutory_calculation_bases"
            referencedColumns: ["code"]
          },
        ]
      }
      succession_candidates: {
        Row: {
          created_at: string
          critical_role_id: string
          development_needs: string | null
          employee_id: string
          id: string
          last_reviewed_on: string | null
          nominated_at: string
          nominated_by: string | null
          readiness: string
          readiness_note: string | null
          status: string
          strengths: string | null
          supporting_review_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          critical_role_id: string
          development_needs?: string | null
          employee_id: string
          id?: string
          last_reviewed_on?: string | null
          nominated_at?: string
          nominated_by?: string | null
          readiness?: string
          readiness_note?: string | null
          status?: string
          strengths?: string | null
          supporting_review_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          critical_role_id?: string
          development_needs?: string | null
          employee_id?: string
          id?: string
          last_reviewed_on?: string | null
          nominated_at?: string
          nominated_by?: string | null
          readiness?: string
          readiness_note?: string | null
          status?: string
          strengths?: string | null
          supporting_review_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "succession_candidates_critical_role_id_fkey"
            columns: ["critical_role_id"]
            isOneToOne: false
            referencedRelation: "critical_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "succession_candidates_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "succession_candidates_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "succession_candidates_supporting_review_id_fkey"
            columns: ["supporting_review_id"]
            isOneToOne: false
            referencedRelation: "performance_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestions: {
        Row: {
          category: string | null
          company_id: string
          created_at: string
          decided_at: string | null
          detail: string
          estimated_benefit: string | null
          id: string
          implemented_on: string | null
          is_anonymous: boolean
          reference: string | null
          response: string | null
          reviewer_employee_id: string | null
          status: string
          submitted_by_employee_id: string | null
          submitted_on: string
          title: string
          updated_at: string
        }
        Insert: {
          category?: string | null
          company_id: string
          created_at?: string
          decided_at?: string | null
          detail: string
          estimated_benefit?: string | null
          id?: string
          implemented_on?: string | null
          is_anonymous?: boolean
          reference?: string | null
          response?: string | null
          reviewer_employee_id?: string | null
          status?: string
          submitted_by_employee_id?: string | null
          submitted_on?: string
          title: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          company_id?: string
          created_at?: string
          decided_at?: string | null
          detail?: string
          estimated_benefit?: string | null
          id?: string
          implemented_on?: string | null
          is_anonymous?: boolean
          reference?: string | null
          response?: string | null
          reviewer_employee_id?: string | null
          status?: string
          submitted_by_employee_id?: string | null
          submitted_on?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suggestions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestions_reviewer_employee_id_fkey"
            columns: ["reviewer_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "suggestions_reviewer_employee_id_fkey"
            columns: ["reviewer_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestions_submitted_by_employee_id_fkey"
            columns: ["submitted_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "suggestions_submitted_by_employee_id_fkey"
            columns: ["submitted_by_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_answers: {
        Row: {
          choice_answer: Json | null
          created_at: string
          id: string
          numeric_answer: number | null
          question_id: string
          response_id: string
          text_answer: string | null
        }
        Insert: {
          choice_answer?: Json | null
          created_at?: string
          id?: string
          numeric_answer?: number | null
          question_id: string
          response_id: string
          text_answer?: string | null
        }
        Update: {
          choice_answer?: Json | null
          created_at?: string
          id?: string
          numeric_answer?: number | null
          question_id?: string
          response_id?: string
          text_answer?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "survey_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "survey_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_answers_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "survey_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_participation: {
        Row: {
          employee_id: string
          id: string
          invited_at: string
          responded_at: string | null
          survey_id: string
        }
        Insert: {
          employee_id: string
          id?: string
          invited_at?: string
          responded_at?: string | null
          survey_id: string
        }
        Update: {
          employee_id?: string
          id?: string
          invited_at?: string
          responded_at?: string | null
          survey_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_participation_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "survey_participation_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_participation_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_questions: {
        Row: {
          choices: Json | null
          created_at: string
          id: string
          is_required: boolean
          may_identify_respondent: boolean
          question: string
          question_order: number
          question_type: string
          scale_max: number | null
          scale_max_label: string | null
          scale_min: number | null
          scale_min_label: string | null
          survey_id: string
        }
        Insert: {
          choices?: Json | null
          created_at?: string
          id?: string
          is_required?: boolean
          may_identify_respondent?: boolean
          question: string
          question_order: number
          question_type?: string
          scale_max?: number | null
          scale_max_label?: string | null
          scale_min?: number | null
          scale_min_label?: string | null
          survey_id: string
        }
        Update: {
          choices?: Json | null
          created_at?: string
          id?: string
          is_required?: boolean
          may_identify_respondent?: boolean
          question?: string
          question_order?: number
          question_type?: string
          scale_max?: number | null
          scale_max_label?: string | null
          scale_min?: number | null
          scale_min_label?: string | null
          survey_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_questions_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_responses: {
        Row: {
          branch_id: string | null
          created_at: string
          department_id: string | null
          employee_id: string | null
          grade_id: string | null
          id: string
          submitted_at: string
          survey_id: string
          tenure_band: string | null
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          department_id?: string | null
          employee_id?: string | null
          grade_id?: string | null
          id?: string
          submitted_at?: string
          survey_id: string
          tenure_band?: string | null
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          department_id?: string | null
          employee_id?: string | null
          grade_id?: string | null
          id?: string
          submitted_at?: string
          survey_id?: string
          tenure_band?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "survey_responses_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_responses_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_responses_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "survey_responses_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_responses_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_responses_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      surveys: {
        Row: {
          closes_on: string | null
          code: string
          company_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_anonymous: boolean
          minimum_responses_to_report: number
          opens_on: string | null
          published_at: string | null
          purpose: string | null
          report_by_branch: boolean
          report_by_department: boolean
          report_by_grade: boolean
          report_by_tenure: boolean
          status: string
          survey_type: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          closes_on?: string | null
          code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_anonymous?: boolean
          minimum_responses_to_report?: number
          opens_on?: string | null
          published_at?: string | null
          purpose?: string | null
          report_by_branch?: boolean
          report_by_department?: boolean
          report_by_grade?: boolean
          report_by_tenure?: boolean
          status?: string
          survey_type?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          closes_on?: string | null
          code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_anonymous?: boolean
          minimum_responses_to_report?: number
          opens_on?: string | null
          published_at?: string | null
          purpose?: string | null
          report_by_branch?: boolean
          report_by_department?: boolean
          report_by_grade?: boolean
          report_by_tenure?: boolean
          status?: string
          survey_type?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "surveys_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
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
      talent_pool_members: {
        Row: {
          added_at: string
          added_by: string | null
          candidate_id: string
          id: string
          note: string | null
          pool_id: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          candidate_id: string
          id?: string
          note?: string | null
          pool_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          candidate_id?: string
          id?: string
          note?: string | null
          pool_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "talent_pool_members_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "talent_pool_members_pool_id_fkey"
            columns: ["pool_id"]
            isOneToOne: false
            referencedRelation: "talent_pools"
            referencedColumns: ["id"]
          },
        ]
      }
      talent_pools: {
        Row: {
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
            foreignKeyName: "talent_pools_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_bands: {
        Row: {
          band_order: number
          cumulative_at_lower: number | null
          id: string
          lower_bound: number
          rate_percent: number
          rule_set_id: string
          upper_bound: number | null
        }
        Insert: {
          band_order: number
          cumulative_at_lower?: number | null
          id?: string
          lower_bound?: number
          rate_percent: number
          rule_set_id: string
          upper_bound?: number | null
        }
        Update: {
          band_order?: number
          cumulative_at_lower?: number | null
          id?: string
          lower_bound?: number
          rate_percent?: number
          rule_set_id?: string
          upper_bound?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tax_bands_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "statutory_rule_sets"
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
      training_budgets: {
        Row: {
          budget_amount: number
          committed_amount: number
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          department_id: string | null
          financial_year: number
          id: string
          notes: string | null
          spent_amount: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          budget_amount: number
          committed_amount?: number
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code: string
          department_id?: string | null
          financial_year: number
          id?: string
          notes?: string | null
          spent_amount?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          budget_amount?: number
          committed_amount?: number
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          department_id?: string | null
          financial_year?: number
          id?: string
          notes?: string | null
          spent_amount?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_budgets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_budgets_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      training_course_skills: {
        Row: {
          course_id: string
          id: string
          skill_id: string
          target_level: number | null
        }
        Insert: {
          course_id: string
          id?: string
          skill_id: string
          target_level?: number | null
        }
        Update: {
          course_id?: string
          id?: string
          skill_id?: string
          target_level?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "training_course_skills_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "training_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_course_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      training_courses: {
        Row: {
          certificate_valid_months: number | null
          code: string
          company_id: string | null
          cost_per_participant: number | null
          created_at: string
          currency_code: string | null
          delivery_mode: string
          description: string | null
          duration_hours: number | null
          id: string
          is_archived: boolean
          is_certifiable: boolean
          is_mandatory: boolean
          provider_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          certificate_valid_months?: number | null
          code: string
          company_id?: string | null
          cost_per_participant?: number | null
          created_at?: string
          currency_code?: string | null
          delivery_mode?: string
          description?: string | null
          duration_hours?: number | null
          id?: string
          is_archived?: boolean
          is_certifiable?: boolean
          is_mandatory?: boolean
          provider_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          certificate_valid_months?: number | null
          code?: string
          company_id?: string | null
          cost_per_participant?: number | null
          created_at?: string
          currency_code?: string | null
          delivery_mode?: string
          description?: string | null
          duration_hours?: number | null
          id?: string
          is_archived?: boolean
          is_certifiable?: boolean
          is_mandatory?: boolean
          provider_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_courses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_courses_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "training_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      training_enrolments: {
        Row: {
          attendance_note: string | null
          certificate_document_id: string | null
          certificate_expires_on: string | null
          certificate_number: string | null
          completed_on: string | null
          confirmed_at: string | null
          cost_charged: number | null
          created_at: string
          effectiveness_assessed_on: string | null
          effectiveness_note: string | null
          effectiveness_rating: number | null
          employee_id: string
          id: string
          nominated_at: string
          nominated_by: string | null
          plan_item_id: string | null
          result: string | null
          score: number | null
          session_id: string
          status: string
          updated_at: string
        }
        Insert: {
          attendance_note?: string | null
          certificate_document_id?: string | null
          certificate_expires_on?: string | null
          certificate_number?: string | null
          completed_on?: string | null
          confirmed_at?: string | null
          cost_charged?: number | null
          created_at?: string
          effectiveness_assessed_on?: string | null
          effectiveness_note?: string | null
          effectiveness_rating?: number | null
          employee_id: string
          id?: string
          nominated_at?: string
          nominated_by?: string | null
          plan_item_id?: string | null
          result?: string | null
          score?: number | null
          session_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          attendance_note?: string | null
          certificate_document_id?: string | null
          certificate_expires_on?: string | null
          certificate_number?: string | null
          completed_on?: string | null
          confirmed_at?: string | null
          cost_charged?: number | null
          created_at?: string
          effectiveness_assessed_on?: string | null
          effectiveness_note?: string | null
          effectiveness_rating?: number | null
          employee_id?: string
          id?: string
          nominated_at?: string
          nominated_by?: string | null
          plan_item_id?: string | null
          result?: string | null
          score?: number | null
          session_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_enrolments_certificate_document_id_fkey"
            columns: ["certificate_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_enrolments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "training_enrolments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_enrolments_plan_item_id_fkey"
            columns: ["plan_item_id"]
            isOneToOne: false
            referencedRelation: "training_plan_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_enrolments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "training_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      training_plan_items: {
        Row: {
          course_id: string | null
          created_at: string
          description: string | null
          estimated_cost: number | null
          id: string
          plan_id: string
          priority: string
          skill_id: string | null
          status: string
          target_quarter: string | null
        }
        Insert: {
          course_id?: string | null
          created_at?: string
          description?: string | null
          estimated_cost?: number | null
          id?: string
          plan_id: string
          priority?: string
          skill_id?: string | null
          status?: string
          target_quarter?: string | null
        }
        Update: {
          course_id?: string | null
          created_at?: string
          description?: string | null
          estimated_cost?: number | null
          id?: string
          plan_id?: string
          priority?: string
          skill_id?: string | null
          status?: string
          target_quarter?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_plan_items_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "training_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_plan_items_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "training_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_plan_items_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      training_plans: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string | null
          decision_note: string | null
          department_id: string | null
          employee_id: string | null
          estimated_cost: number | null
          financial_year: number
          id: string
          rationale: string | null
          source: string
          source_review_id: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decision_note?: string | null
          department_id?: string | null
          employee_id?: string | null
          estimated_cost?: number | null
          financial_year: number
          id?: string
          rationale?: string | null
          source?: string
          source_review_id?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decision_note?: string | null
          department_id?: string | null
          employee_id?: string | null
          estimated_cost?: number | null
          financial_year?: number
          id?: string
          rationale?: string | null
          source?: string
          source_review_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_plans_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_plans_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_plans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "training_plans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_plans_source_review_id_fkey"
            columns: ["source_review_id"]
            isOneToOne: false
            referencedRelation: "performance_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      training_providers: {
        Row: {
          accreditation_body: string | null
          company_id: string | null
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          id: string
          is_accredited: boolean
          is_archived: boolean
          name: string
          notes: string | null
          updated_at: string
        }
        Insert: {
          accreditation_body?: string | null
          company_id?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          is_accredited?: boolean
          is_archived?: boolean
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          accreditation_body?: string | null
          company_id?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          is_accredited?: boolean
          is_archived?: boolean
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_providers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      training_sessions: {
        Row: {
          budget_id: string | null
          cancellation_reason: string | null
          company_id: string
          cost_total: number | null
          course_id: string
          created_at: string
          created_by: string | null
          currency_code: string | null
          ends_at: string | null
          id: string
          location: string | null
          max_participants: number | null
          provider_id: string | null
          reference: string | null
          starts_at: string
          status: string
          trainer_name: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          budget_id?: string | null
          cancellation_reason?: string | null
          company_id: string
          cost_total?: number | null
          course_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          ends_at?: string | null
          id?: string
          location?: string | null
          max_participants?: number | null
          provider_id?: string | null
          reference?: string | null
          starts_at: string
          status?: string
          trainer_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          budget_id?: string | null
          cancellation_reason?: string | null
          company_id?: string
          cost_total?: number | null
          course_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          ends_at?: string | null
          id?: string
          location?: string | null
          max_participants?: number | null
          provider_id?: string | null
          reference?: string | null
          starts_at?: string
          status?: string
          trainer_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_sessions_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "training_budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_sessions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "training_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_sessions_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "training_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_advances: {
        Row: {
          acquitted_amount: number
          amount: number
          approved_at: string | null
          approved_by: string | null
          company_id: string
          created_at: string
          currency_code: string
          employee_id: string
          id: string
          paid_on: string | null
          payment_reference: string | null
          refunded_amount: number
          requested_on: string
          status: string
          travel_request_id: string
          updated_at: string
        }
        Insert: {
          acquitted_amount?: number
          amount: number
          approved_at?: string | null
          approved_by?: string | null
          company_id: string
          created_at?: string
          currency_code: string
          employee_id: string
          id?: string
          paid_on?: string | null
          payment_reference?: string | null
          refunded_amount?: number
          requested_on?: string
          status?: string
          travel_request_id: string
          updated_at?: string
        }
        Update: {
          acquitted_amount?: number
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          company_id?: string
          created_at?: string
          currency_code?: string
          employee_id?: string
          id?: string
          paid_on?: string | null
          payment_reference?: string | null
          refunded_amount?: number
          requested_on?: string
          status?: string
          travel_request_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_advances_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_advances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "travel_advances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_advances_travel_request_id_fkey"
            columns: ["travel_request_id"]
            isOneToOne: false
            referencedRelation: "travel_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_requests: {
        Row: {
          accommodation_provided: boolean
          accommodation_required: boolean
          approved_at: string | null
          approved_by: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string | null
          decision_note: string | null
          depart_on: string
          destination: string
          destination_type: string
          employee_id: string
          estimated_cost: number | null
          id: string
          meals_provided: boolean
          purpose: string
          reference: string | null
          return_on: string
          status: string
          submitted_at: string | null
          transport_mode: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          accommodation_provided?: boolean
          accommodation_required?: boolean
          approved_at?: string | null
          approved_by?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decision_note?: string | null
          depart_on: string
          destination: string
          destination_type?: string
          employee_id: string
          estimated_cost?: number | null
          id?: string
          meals_provided?: boolean
          purpose: string
          reference?: string | null
          return_on: string
          status?: string
          submitted_at?: string | null
          transport_mode?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          accommodation_provided?: boolean
          accommodation_required?: boolean
          approved_at?: string | null
          approved_by?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decision_note?: string | null
          depart_on?: string
          destination?: string
          destination_type?: string
          employee_id?: string
          estimated_cost?: number | null
          id?: string
          meals_provided?: boolean
          purpose?: string
          reference?: string | null
          return_on?: string
          status?: string
          submitted_at?: string | null
          transport_mode?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "travel_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "travel_requests_employee_id_fkey"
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
      vacancies: {
        Row: {
          branch_id: string | null
          close_reason: string | null
          closed_on: string | null
          company_id: string
          created_at: string
          created_by: string | null
          department_id: string | null
          employment_type: string
          filled_count: number
          grade_id: string | null
          headcount: number
          hiring_manager_id: string | null
          id: string
          max_salary: number | null
          min_salary: number | null
          opened_on: string | null
          position_id: string | null
          recruiter_id: string | null
          reference: string | null
          requirements: string | null
          responsibilities: string | null
          salary_currency: string | null
          salary_visible: boolean
          status: string
          summary: string | null
          target_start_date: string | null
          title: string
          updated_at: string
          updated_by: string | null
          workforce_request_id: string | null
        }
        Insert: {
          branch_id?: string | null
          close_reason?: string | null
          closed_on?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          employment_type?: string
          filled_count?: number
          grade_id?: string | null
          headcount?: number
          hiring_manager_id?: string | null
          id?: string
          max_salary?: number | null
          min_salary?: number | null
          opened_on?: string | null
          position_id?: string | null
          recruiter_id?: string | null
          reference?: string | null
          requirements?: string | null
          responsibilities?: string | null
          salary_currency?: string | null
          salary_visible?: boolean
          status?: string
          summary?: string | null
          target_start_date?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
          workforce_request_id?: string | null
        }
        Update: {
          branch_id?: string | null
          close_reason?: string | null
          closed_on?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          employment_type?: string
          filled_count?: number
          grade_id?: string | null
          headcount?: number
          hiring_manager_id?: string | null
          id?: string
          max_salary?: number | null
          min_salary?: number | null
          opened_on?: string | null
          position_id?: string | null
          recruiter_id?: string | null
          reference?: string | null
          requirements?: string | null
          responsibilities?: string | null
          salary_currency?: string | null
          salary_visible?: boolean
          status?: string
          summary?: string | null
          target_start_date?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
          workforce_request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vacancies_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacancies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacancies_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacancies_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacancies_hiring_manager_id_fkey"
            columns: ["hiring_manager_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "vacancies_hiring_manager_id_fkey"
            columns: ["hiring_manager_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacancies_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacancies_recruiter_id_fkey"
            columns: ["recruiter_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "vacancies_recruiter_id_fkey"
            columns: ["recruiter_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacancies_workforce_request_id_fkey"
            columns: ["workforce_request_id"]
            isOneToOne: false
            referencedRelation: "workforce_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      variance_thresholds: {
        Row: {
          absolute_tolerance: number
          created_at: string
          measure: string
          percentage_tolerance: number
          rationale: string
        }
        Insert: {
          absolute_tolerance?: number
          created_at?: string
          measure: string
          percentage_tolerance?: number
          rationale: string
        }
        Update: {
          absolute_tolerance?: number
          created_at?: string
          measure?: string
          percentage_tolerance?: number
          rationale?: string
        }
        Relationships: []
      }
      whistleblowing_investigations: {
        Row: {
          completed_on: string | null
          created_at: string
          created_by: string | null
          external_firm: string | null
          findings: string | null
          id: string
          investigator_employee_id: string | null
          is_external: boolean
          recommendation: string | null
          report_document_id: string | null
          report_id: string
          started_on: string
          terms_of_reference: string | null
          updated_at: string
        }
        Insert: {
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          external_firm?: string | null
          findings?: string | null
          id?: string
          investigator_employee_id?: string | null
          is_external?: boolean
          recommendation?: string | null
          report_document_id?: string | null
          report_id: string
          started_on?: string
          terms_of_reference?: string | null
          updated_at?: string
        }
        Update: {
          completed_on?: string | null
          created_at?: string
          created_by?: string | null
          external_firm?: string | null
          findings?: string | null
          id?: string
          investigator_employee_id?: string | null
          is_external?: boolean
          recommendation?: string | null
          report_document_id?: string | null
          report_id?: string
          started_on?: string
          terms_of_reference?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whistleblowing_investigations_investigator_employee_id_fkey"
            columns: ["investigator_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "whistleblowing_investigations_investigator_employee_id_fkey"
            columns: ["investigator_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whistleblowing_investigations_report_document_id_fkey"
            columns: ["report_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whistleblowing_investigations_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "whistleblowing_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      whistleblowing_messages: {
        Row: {
          author_user_id: string | null
          body: string
          created_at: string
          direction: string
          id: string
          report_id: string
        }
        Insert: {
          author_user_id?: string | null
          body: string
          created_at?: string
          direction: string
          id?: string
          report_id: string
        }
        Update: {
          author_user_id?: string | null
          body?: string
          created_at?: string
          direction?: string
          id?: string
          report_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whistleblowing_messages_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "whistleblowing_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      whistleblowing_reports: {
        Row: {
          access_code_hash: string | null
          assigned_to_employee_id: string | null
          category: string
          channel: string
          closed_at: string | null
          closed_by: string | null
          company_id: string | null
          concerns_department_id: string | null
          concerns_employee_id: string | null
          created_at: string
          detail: string | null
          id: string
          is_anonymous: boolean
          outcome: string | null
          outcome_summary: string | null
          received_on: string
          reference: string
          reporter_contact: string | null
          reporter_employee_id: string | null
          retaliation_check_due: string | null
          retaliation_note: string | null
          retaliation_reported: boolean
          status: string
          summary: string
          triage_note: string | null
          updated_at: string
        }
        Insert: {
          access_code_hash?: string | null
          assigned_to_employee_id?: string | null
          category?: string
          channel?: string
          closed_at?: string | null
          closed_by?: string | null
          company_id?: string | null
          concerns_department_id?: string | null
          concerns_employee_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          is_anonymous?: boolean
          outcome?: string | null
          outcome_summary?: string | null
          received_on?: string
          reference: string
          reporter_contact?: string | null
          reporter_employee_id?: string | null
          retaliation_check_due?: string | null
          retaliation_note?: string | null
          retaliation_reported?: boolean
          status?: string
          summary: string
          triage_note?: string | null
          updated_at?: string
        }
        Update: {
          access_code_hash?: string | null
          assigned_to_employee_id?: string | null
          category?: string
          channel?: string
          closed_at?: string | null
          closed_by?: string | null
          company_id?: string | null
          concerns_department_id?: string | null
          concerns_employee_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          is_anonymous?: boolean
          outcome?: string | null
          outcome_summary?: string | null
          received_on?: string
          reference?: string
          reporter_contact?: string | null
          reporter_employee_id?: string | null
          retaliation_check_due?: string | null
          retaliation_note?: string | null
          retaliation_reported?: boolean
          status?: string
          summary?: string
          triage_note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whistleblowing_reports_assigned_to_employee_id_fkey"
            columns: ["assigned_to_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "whistleblowing_reports_assigned_to_employee_id_fkey"
            columns: ["assigned_to_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whistleblowing_reports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whistleblowing_reports_concerns_department_id_fkey"
            columns: ["concerns_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whistleblowing_reports_concerns_employee_id_fkey"
            columns: ["concerns_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "whistleblowing_reports_concerns_employee_id_fkey"
            columns: ["concerns_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whistleblowing_reports_reporter_employee_id_fkey"
            columns: ["reporter_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "whistleblowing_reports_reporter_employee_id_fkey"
            columns: ["reporter_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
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
      workforce_requests: {
        Row: {
          branch_id: string | null
          budget_amount: number | null
          budget_reference: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          department_id: string | null
          employment_type: string
          grade_id: string | null
          headcount: number
          id: string
          is_budgeted: boolean
          job_title: string
          justification: string
          position_id: string | null
          reference: string | null
          replacing_employee_id: string | null
          request_type: string
          requested_by: string | null
          required_by: string | null
          status: string
          submitted_at: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          budget_amount?: number | null
          budget_reference?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          department_id?: string | null
          employment_type?: string
          grade_id?: string | null
          headcount?: number
          id?: string
          is_budgeted?: boolean
          job_title: string
          justification: string
          position_id?: string | null
          reference?: string | null
          replacing_employee_id?: string | null
          request_type?: string
          requested_by?: string | null
          required_by?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          budget_amount?: number | null
          budget_reference?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          department_id?: string | null
          employment_type?: string
          grade_id?: string | null
          headcount?: number
          id?: string
          is_budgeted?: boolean
          job_title?: string
          justification?: string
          position_id?: string | null
          reference?: string | null
          replacing_employee_id?: string | null
          request_type?: string
          requested_by?: string | null
          required_by?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workforce_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workforce_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workforce_requests_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workforce_requests_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "job_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workforce_requests_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workforce_requests_replacing_employee_id_fkey"
            columns: ["replacing_employee_id"]
            isOneToOne: false
            referencedRelation: "employee_profile_completion"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "workforce_requests_replacing_employee_id_fkey"
            columns: ["replacing_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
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
      acknowledge_asset_assignment: {
        Args: { p_assignment: string; p_note?: string }
        Returns: string
      }
      acknowledge_ppe_issue: { Args: { p_issue: string }; Returns: string }
      ai_available_tools: {
        Args: never
        Returns: {
          code: string
          data_category: string
          description: string
          name: string
          parameters: Json
        }[]
      }
      ai_check_request: {
        Args: { p_question: string }
        Returns: {
          allowed: boolean
          guidance: string
          refusal_category: string
        }[]
      }
      ai_headcount: {
        Args: { p_as_of?: string; p_company: string }
        Returns: {
          as_of: string
          definition: string
          measure: string
          scope: string
          value: number
        }[]
      }
      ai_leave_summary: {
        Args: { p_company: string; p_from: string; p_to: string }
        Returns: {
          definition: string
          measure: string
          period: string
          scope: string
          value: number
        }[]
      }
      ai_my_summary: {
        Args: never
        Returns: {
          definition: string
          measure: string
          value: string
        }[]
      }
      ai_safety_summary: {
        Args: { p_company: string; p_from: string; p_to: string }
        Returns: {
          definition: string
          measure: string
          period: string
          scope: string
          value: number
        }[]
      }
      ai_training_summary: {
        Args: { p_company: string }
        Returns: {
          definition: string
          measure: string
          scope: string
          value: number
        }[]
      }
      allocate_number: {
        Args: { p_company_id: string; p_entity: string }
        Returns: string
      }
      analyse_skill_gaps: {
        Args: { p_employee: string }
        Returns: {
          certificate_expires_on: string
          current_level: number
          gap: number
          is_mandatory: boolean
          required_level: number
          skill_id: string
          skill_name: string
          status: string
        }[]
      }
      apply_calibration: {
        Args: {
          p_reason: string
          p_review: string
          p_score: number
          p_session: string
        }
        Returns: number
      }
      apply_change_request: {
        Args: { p_decision_note?: string; p_request_id: string }
        Returns: string
      }
      approve_final_settlement: {
        Args: { p_note?: string; p_settlement: string }
        Returns: string
      }
      approve_retention_run: {
        Args: { p_note?: string; p_run: string }
        Returns: undefined
      }
      attest_go_live_gate: {
        Args: {
          p_environment?: string
          p_evidence: string
          p_gate: string
          p_name: string
          p_notes?: string
          p_role: string
        }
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
      calculate_payroll_run: { Args: { p_run: string }; Returns: Json }
      calculate_review_score: { Args: { p_review: string }; Returns: number }
      candidate_retention_status: {
        Args: { p_as_of?: string; p_candidate: string }
        Returns: {
          eligible: boolean
          reason: string
        }[]
      }
      claim_export_jobs: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          byte_size: number | null
          company_id: string | null
          download_count: number
          downloaded_at: string | null
          error: string | null
          expires_at: string | null
          export_id: string | null
          finished_at: string | null
          format: string
          id: string
          idempotency_key: string | null
          max_attempts: number
          parameters: Json
          report_code: string
          report_id: string | null
          requested_at: string
          requested_by: string
          row_count: number | null
          schedule_id: string | null
          started_at: string | null
          status: string
          storage_path: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "report_export_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      close_improvement_plan: {
        Args: {
          p_action: string
          p_new_end?: string
          p_note: string
          p_plan: string
        }
        Returns: string
      }
      complete_export_job: {
        Args: {
          p_byte_size: number
          p_job: string
          p_row_count: number
          p_storage_path: string
          p_ttl_seconds?: number
        }
        Returns: string
      }
      complete_offboarding: {
        Args: { p_case: string; p_note?: string }
        Returns: string
      }
      convert_candidate_to_employee: {
        Args: { p_application: string }
        Returns: string
      }
      create_onboarding_plan: {
        Args: {
          p_application?: string
          p_employee: string
          p_start_date?: string
          p_template: string
        }
        Returns: string
      }
      current_assignment: {
        Args: { p_employee: string }
        Returns: {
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
        SetofOptions: {
          from: "*"
          to: "employee_assignments"
          isOneToOne: true
          isSetofReturn: false
        }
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
      decide_disciplinary_appeal: {
        Args: { p_appeal: string; p_outcome: string; p_reason: string }
        Returns: string
      }
      decide_employee_loan: {
        Args: { p_action: string; p_loan: string; p_note?: string }
        Returns: string
      }
      decide_expense_claim: {
        Args: { p_action: string; p_claim: string; p_note?: string }
        Returns: string
      }
      decide_job_offer: {
        Args: { p_action: string; p_note?: string; p_offer: string }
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
      decide_probation: {
        Args: {
          p_action: string
          p_new_end?: string
          p_note?: string
          p_probation: string
        }
        Returns: string
      }
      decide_shift_swap: {
        Args: { p_action: string; p_note?: string; p_swap: string }
        Returns: string
      }
      decide_workforce_request: {
        Args: { p_action: string; p_note?: string; p_request: string }
        Returns: string
      }
      describe_metric: {
        Args: { p_code: string }
        Returns: {
          caller_may_see: boolean
          caveat: string
          code: string
          data_category: string
          definition: string
          method: string
          minimum_population: number
          name: string
          sensitivity: string
          unit: string
        }[]
      }
      detect_absences: {
        Args: { p_company?: string; p_date?: string }
        Returns: Json
      }
      execute_retention_run: {
        Args: { p_run: string }
        Returns: {
          anonymised: number
          purged: number
          skipped: number
        }[]
      }
      expire_disciplinary_sanctions: { Args: never; Returns: Json }
      expire_export_artefacts: {
        Args: { p_limit?: number }
        Returns: {
          id: string
          storage_path: string
        }[]
      }
      explain_performance_review: {
        Args: { p_review: string }
        Returns: {
          component_name: string
          component_type: string
          contribution: number
          evidence_count: number
          normalised_percent: number
          note: string
          raw_score: number
          scale_max: number
          weight: number
          weight_share: number
        }[]
      }
      fail_export_job: {
        Args: { p_error: string; p_job: string }
        Returns: string
      }
      finalise_attendance: {
        Args: { p_company?: string; p_date: string }
        Returns: Json
      }
      finalise_performance_review: {
        Args: { p_note?: string; p_review: string }
        Returns: string
      }
      finalize_employee: {
        Args: {
          p_effective_date?: string
          p_employee_id: string
          p_reason?: string
        }
        Returns: string
      }
      generate_bank_batch: { Args: { p_run: string }; Returns: string }
      generate_clearance_list: { Args: { p_case: string }; Returns: number }
      generate_letter: {
        Args: {
          p_addressed_to?: string
          p_employee: string
          p_extra?: Json
          p_purpose?: string
          p_template_version: string
        }
        Returns: string
      }
      generate_payroll_journal: { Args: { p_run: string }; Returns: string }
      generate_payslips: { Args: { p_run: string }; Returns: number }
      get_effective_setting: {
        Args: {
          p_category: string
          p_company_id?: string
          p_key: string
          p_on_date?: string
        }
        Returns: Json
      }
      global_search: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          context: string
          entity_id: string
          entity_type: string
          href: string
          relevance: number
          subtitle: string
          title: string
        }[]
      }
      go_live_register: {
        Args: never
        Returns: {
          area: string
          attested_at: string
          attested_by: string
          code: string
          detail: string
          evidence: string
          is_blocking: boolean
          owner: string
          status: string
          title: string
          verification: string
        }[]
      }
      go_live_verdict: {
        Args: never
        Returns: {
          blocking_failed: number
          blocking_passed: number
          blocking_total: number
          blocking_unevidenced: number
          engineering_outstanding: number
          external_outstanding: number
          summary: string
          verdict: string
        }[]
      }
      helpdesk_sla_performance: {
        Args: { p_company: string; p_from: string; p_to: string }
        Returns: {
          measure: string
          note: string
          value: number
        }[]
      }
      hse_statistics: {
        Args: { p_company: string; p_from: string; p_to: string }
        Returns: {
          measure: string
          note: string
          value: number
        }[]
      }
      issue_letter: { Args: { p_letter: string }; Returns: string }
      live_sanctions: {
        Args: { p_employee: string }
        Returns: {
          days_remaining: number
          expires_on: string
          issued_on: string
          sanction_id: string
          sanction_name: string
          severity_rank: number
        }[]
      }
      notify_export_ready: {
        Args: { p_failed?: boolean; p_job: string }
        Returns: string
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
      open_anonymous_report: {
        Args: { p_code: string; p_reference: string }
        Returns: Json
      }
      outstanding_assets: {
        Args: { p_employee: string }
        Returns: {
          acknowledged: boolean
          asset_name: string
          asset_tag: string
          assignment_id: string
          category: string
          expected_return_date: string
          is_overdue: boolean
          issued_on: string
        }[]
      }
      outstanding_policy_acknowledgements: {
        Args: { p_employee: string }
        Returns: {
          due_on: string
          effective_from: string
          is_overdue: boolean
          policy_code: string
          policy_title: string
          version_id: string
          version_number: number
        }[]
      }
      payroll_run_disclaimer: { Args: { p_run: string }; Returns: string }
      place_retention_hold: {
        Args: {
          p_candidate: string
          p_expires?: string
          p_reason: string
          p_type: string
        }
        Returns: string
      }
      preview_candidate_retention: {
        Args: { p_as_of?: string; p_company: string }
        Returns: {
          candidate: string
          candidate_id: string
          eligible: boolean
          last_activity: string
          reason: string
        }[]
      }
      publish_payslips: { Args: { p_run: string }; Returns: number }
      publish_policy_version: { Args: { p_version: string }; Returns: number }
      publish_roster: { Args: { p_roster: string }; Returns: Json }
      rate_helpdesk_ticket: {
        Args: { p_comment?: string; p_rating: number; p_ticket: string }
        Returns: number
      }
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
      reconcile_payroll_run: {
        Args: { p_run: string }
        Returns: {
          actual: number
          check_name: string
          difference: number
          expected: number
          ok: boolean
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
      record_export_download: { Args: { p_job: string }; Returns: undefined }
      record_login_event: {
        Args: { p_event: string; p_ip_address?: string; p_user_agent?: string }
        Returns: undefined
      }
      record_report_export: {
        Args: {
          p_company: string
          p_delivery?: string
          p_format: string
          p_parameters?: Json
          p_report_code: string
          p_row_count: number
        }
        Returns: string
      }
      report_asset_register: {
        Args: { p_company?: string }
        Returns: {
          acknowledged: boolean
          asset_name: string
          asset_tag: string
          company: string
          condition: string
          held_by: string
          issued_on: string
          status: string
        }[]
      }
      report_contract_expiry: {
        Args: { p_company?: string; p_within_days?: number }
        Returns: {
          company: string
          contract_type: string
          days_remaining: number
          employee_name: string
          employee_number: string
          ends_on: string
        }[]
      }
      report_headcount: {
        Args: { p_as_of?: string; p_company?: string }
        Returns: {
          company: string
          department: string
          employment_type: string
          headcount: number
          men: number
          women: number
        }[]
      }
      report_joiners_leavers: {
        Args: { p_company?: string; p_from?: string; p_to?: string }
        Returns: {
          company: string
          employee_name: string
          employee_number: string
          movement: string
          movement_date: string
          reason: string
        }[]
      }
      report_leave_balances: {
        Args: { p_company?: string }
        Returns: {
          accrued: number
          available: number
          company: string
          employee_name: string
          employee_number: string
          leave_type: string
          pending: number
          taken: number
        }[]
      }
      report_payroll_summary: {
        Args: { p_company?: string }
        Returns: {
          approved_at: string
          company: string
          currency: string
          employee_count: number
          reference: string
          status: string
          total_deductions: number
          total_gross: number
          total_net: number
        }[]
      }
      report_safety_incidents: {
        Args: { p_company?: string; p_from?: string; p_to?: string }
        Returns: {
          company: string
          department: string
          incident_type: string
          occurred_on: string
          reference: string
          reportable: boolean
          severity: string
          status: string
        }[]
      }
      report_training_expiry: {
        Args: { p_company?: string; p_within_days?: number }
        Returns: {
          company: string
          completed_on: string
          course: string
          days_remaining: number
          employee_name: string
          employee_number: string
          expires_on: string
        }[]
      }
      request_leave_cancellation: {
        Args: { p_reason: string; p_request: string }
        Returns: string
      }
      request_report_export: {
        Args: {
          p_company: string
          p_format: string
          p_parameters?: Json
          p_report_code: string
        }
        Returns: string
      }
      request_retention_run: {
        Args: { p_as_of?: string; p_company: string }
        Returns: string
      }
      run_carry_forward_expiry: { Args: { p_as_of?: string }; Returns: Json }
      run_certificate_expiry_notices: {
        Args: { p_days_ahead?: number }
        Returns: Json
      }
      run_helpdesk_escalation: { Args: never; Returns: Json }
      run_hse_reminders: { Args: never; Returns: Json }
      run_leave_accrual: {
        Args: { p_company?: string; p_dry_run?: boolean; p_period: string }
        Returns: Json
      }
      run_leave_carry_forward: {
        Args: { p_dry_run?: boolean; p_from_year: string }
        Returns: Json
      }
      run_onboarding_reminders: { Args: never; Returns: Json }
      run_performance_reminders: { Args: never; Returns: Json }
      run_probation_reminders: {
        Args: { p_days_ahead?: number }
        Returns: Json
      }
      run_relations_reminders: { Args: never; Returns: Json }
      run_report_as: {
        Args: {
          p_company: string
          p_parameters?: Json
          p_report_code: string
          p_user: string
        }
        Returns: Json
      }
      run_report_schedules: { Args: { p_on?: string }; Returns: number }
      run_retention_sweep: { Args: never; Returns: Json }
      set_employee_compensation: {
        Args: {
          p_basic: number
          p_currency?: string
          p_effective_from: string
          p_employee: string
          p_hourly_divisor?: number
          p_reason?: string
        }
        Returns: string
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      submit_anonymous_report: {
        Args: {
          p_category: string
          p_channel?: string
          p_company: string
          p_detail?: string
          p_summary: string
        }
        Returns: Json
      }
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
      submit_named_report: {
        Args: {
          p_category: string
          p_channel?: string
          p_contact?: string
          p_detail?: string
          p_summary: string
        }
        Returns: Json
      }
      survey_results: {
        Args: { p_group_by?: string; p_survey: string }
        Returns: {
          average_score: number
          group_label: string
          is_suppressed: boolean
          note: string
          question: string
          question_type: string
          response_count: number
        }[]
      }
      toil_balance: { Args: { p_employee: string }; Returns: number }
      transition_payroll_run: {
        Args: { p_action: string; p_note?: string; p_run: string }
        Returns: string
      }
      uncommissioned_rules_for_run: {
        Args: { p_run: string }
        Returns: {
          code: string
          reason: string
          rule_type: string
        }[]
      }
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
