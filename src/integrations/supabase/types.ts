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
    PostgrestVersion: "13.0.4"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          business_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          action: string
          business_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          action?: string
          business_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ai_agent_runs: {
        Row: {
          business_id: string
          completed_at: string | null
          conversation_id: string
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          model: string | null
          prompt_summary: string | null
          provider: string | null
          status: string
          tool_call_count: number
          user_id: string
        }
        Insert: {
          business_id: string
          completed_at?: string | null
          conversation_id: string
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          model?: string | null
          prompt_summary?: string | null
          provider?: string | null
          status?: string
          tool_call_count?: number
          user_id: string
        }
        Update: {
          business_id?: string
          completed_at?: string | null
          conversation_id?: string
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          model?: string | null
          prompt_summary?: string | null
          provider?: string | null
          status?: string
          tool_call_count?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_runs_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_runs_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          branch_id: string | null
          business_id: string
          context_route: string | null
          created_at: string
          id: string
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          branch_id?: string | null
          business_id: string
          context_route?: string | null
          created_at?: string
          id?: string
          status?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          context_route?: string | null
          created_at?: string
          id?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_conversations_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          business_id: string
          content: string
          conversation_id: string
          created_at: string
          id: string
          metadata: Json
          role: string
          user_id: string
        }
        Insert: {
          business_id: string
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          metadata?: Json
          role: string
          user_id: string
        }
        Update: {
          business_id?: string
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          metadata?: Json
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_tool_calls: {
        Row: {
          arguments: Json
          business_id: string
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          result_summary: Json
          run_id: string
          status: string
          tool_name: string
          user_id: string
        }
        Insert: {
          arguments?: Json
          business_id: string
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          result_summary?: Json
          run_id: string
          status?: string
          tool_name: string
          user_id: string
        }
        Update: {
          arguments?: Json
          business_id?: string
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          result_summary?: Json
          run_id?: string
          status?: string
          tool_name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_tool_calls_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tool_calls_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "ai_agent_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage_logs: {
        Row: {
          business_id: string
          created_at: string
          estimated_cost_usd: number
          id: string
          input_tokens: number
          latency_ms: number | null
          model: string
          output_tokens: number
          provider: string
          run_id: string | null
          total_tokens: number
          user_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          estimated_cost_usd?: number
          id?: string
          input_tokens?: number
          latency_ms?: number | null
          model: string
          output_tokens?: number
          provider: string
          run_id?: string | null
          total_tokens?: number
          user_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          estimated_cost_usd?: number
          id?: string
          input_tokens?: number
          latency_ms?: number | null
          model?: string
          output_tokens?: number
          provider?: string
          run_id?: string | null
          total_tokens?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_logs_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_usage_logs_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "ai_agent_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      app_versions: {
        Row: {
          android_package_id: string | null
          created_at: string
          id: string
          ios_app_id: string | null
          latest_version: string
          min_version: string
          platform: string
          release_notes: string | null
          updated_at: string
        }
        Insert: {
          android_package_id?: string | null
          created_at?: string
          id?: string
          ios_app_id?: string | null
          latest_version: string
          min_version: string
          platform: string
          release_notes?: string | null
          updated_at?: string
        }
        Update: {
          android_package_id?: string | null
          created_at?: string
          id?: string
          ios_app_id?: string | null
          latest_version?: string
          min_version?: string
          platform?: string
          release_notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      branches: {
        Row: {
          address: string | null
          branch_code: string | null
          branch_name: string
          business_id: string
          created_at: string
          email: string | null
          id: string
          is_active: boolean | null
          is_headquarters: boolean | null
          phone: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          branch_code?: string | null
          branch_name: string
          business_id: string
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean | null
          is_headquarters?: boolean | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          branch_code?: string | null
          branch_name?: string
          business_id?: string
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean | null
          is_headquarters?: boolean | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_documents: {
        Row: {
          business_id: string
          document_type: string
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          uploaded_at: string
          user_id: string
        }
        Insert: {
          business_id: string
          document_type: string
          file_name: string
          file_path: string
          file_size?: number | null
          id?: string
          uploaded_at?: string
          user_id: string
        }
        Update: {
          business_id?: string
          document_type?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          uploaded_at?: string
          user_id?: string
        }
        Relationships: []
      }
      businesses: {
        Row: {
          address: string | null
          agri_activities: string[]
          branches_enabled: boolean
          business_name: string
          business_type: string | null
          created_at: string
          currency: string | null
          email: string | null
          enabled_modules: Json
          id: string
          latitude: number | null
          longitude: number | null
          ngo_id: string | null
          owner_id: string
          phone: string | null
          referred_by_marketer_id: string | null
          tax_rate: number | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          agri_activities?: string[]
          branches_enabled?: boolean
          business_name: string
          business_type?: string | null
          created_at?: string
          currency?: string | null
          email?: string | null
          enabled_modules?: Json
          id?: string
          latitude?: number | null
          longitude?: number | null
          ngo_id?: string | null
          owner_id: string
          phone?: string | null
          referred_by_marketer_id?: string | null
          tax_rate?: number | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          agri_activities?: string[]
          branches_enabled?: boolean
          business_name?: string
          business_type?: string | null
          created_at?: string
          currency?: string | null
          email?: string | null
          enabled_modules?: Json
          id?: string
          latitude?: number | null
          longitude?: number | null
          ngo_id?: string | null
          owner_id?: string
          phone?: string | null
          referred_by_marketer_id?: string | null
          tax_rate?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "businesses_ngo_id_fkey"
            columns: ["ngo_id"]
            isOneToOne: false
            referencedRelation: "ngos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "businesses_referred_by_marketer_id_fkey"
            columns: ["referred_by_marketer_id"]
            isOneToOne: false
            referencedRelation: "marketers"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_transactions: {
        Row: {
          amount: number
          branch_id: string | null
          business_id: string
          created_at: string
          customer_id: string
          description: string | null
          id: string
          reference_number: string | null
          transaction_date: string
          transaction_type: string
          user_id: string
        }
        Insert: {
          amount: number
          branch_id?: string | null
          business_id: string
          created_at?: string
          customer_id: string
          description?: string | null
          id?: string
          reference_number?: string | null
          transaction_date?: string
          transaction_type: string
          user_id: string
        }
        Update: {
          amount?: number
          branch_id?: string | null
          business_id?: string
          created_at?: string
          customer_id?: string
          description?: string | null
          id?: string
          reference_number?: string | null
          transaction_date?: string
          transaction_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_transactions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_transactions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          birthday: string | null
          branch_id: string | null
          business_id: string
          business_type: string | null
          created_at: string
          credit_limit: number | null
          current_balance: number | null
          email: string | null
          id: string
          name: string
          phone: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          address?: string | null
          birthday?: string | null
          branch_id?: string | null
          business_id: string
          business_type?: string | null
          created_at?: string
          credit_limit?: number | null
          current_balance?: number | null
          email?: string | null
          id?: string
          name: string
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          birthday?: string | null
          branch_id?: string | null
          business_id?: string
          business_type?: string | null
          created_at?: string
          credit_limit?: number | null
          current_balance?: number | null
          email?: string | null
          id?: string
          name?: string
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          branch_id: string | null
          business_id: string
          category: string | null
          created_at: string
          description: string
          expense_date: string
          id: string
          notes: string | null
          payment_method: string | null
          supplier_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          amount?: number
          branch_id?: string | null
          business_id: string
          category?: string | null
          created_at?: string
          description: string
          expense_date?: string
          id?: string
          notes?: string | null
          payment_method?: string | null
          supplier_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          branch_id?: string | null
          business_id?: string
          category?: string | null
          created_at?: string
          description?: string
          expense_date?: string
          id?: string
          notes?: string | null
          payment_method?: string | null
          supplier_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      fund_disbursements: {
        Row: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          business_id: string
          created_at: string
          created_by: string
          disbursed_at: string | null
          disbursed_by: string | null
          disbursement_date: string
          disbursement_type: string
          id: string
          interest_rate: number | null
          ngo_id: string
          notes: string | null
          purpose: string
          repayment_end_date: string | null
          repayment_frequency: string | null
          repayment_start_date: string | null
          status: string
          updated_at: string
        }
        Insert: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          business_id: string
          created_at?: string
          created_by: string
          disbursed_at?: string | null
          disbursed_by?: string | null
          disbursement_date?: string
          disbursement_type?: string
          id?: string
          interest_rate?: number | null
          ngo_id: string
          notes?: string | null
          purpose: string
          repayment_end_date?: string | null
          repayment_frequency?: string | null
          repayment_start_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          business_id?: string
          created_at?: string
          created_by?: string
          disbursed_at?: string | null
          disbursed_by?: string | null
          disbursement_date?: string
          disbursement_type?: string
          id?: string
          interest_rate?: number | null
          ngo_id?: string
          notes?: string | null
          purpose?: string
          repayment_end_date?: string | null
          repayment_frequency?: string | null
          repayment_start_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fund_disbursements_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fund_disbursements_ngo_id_fkey"
            columns: ["ngo_id"]
            isOneToOne: false
            referencedRelation: "ngos"
            referencedColumns: ["id"]
          },
        ]
      }
      fund_repayments: {
        Row: {
          amount_due: number
          amount_paid: number
          business_id: string
          created_at: string
          disbursement_id: string
          due_date: string
          id: string
          notes: string | null
          payment_date: string | null
          payment_method: string | null
          reference_number: string | null
          status: string
          updated_at: string
        }
        Insert: {
          amount_due?: number
          amount_paid?: number
          business_id: string
          created_at?: string
          disbursement_id: string
          due_date: string
          id?: string
          notes?: string | null
          payment_date?: string | null
          payment_method?: string | null
          reference_number?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_due?: number
          amount_paid?: number
          business_id?: string
          created_at?: string
          disbursement_id?: string
          due_date?: string
          id?: string
          notes?: string | null
          payment_date?: string | null
          payment_method?: string | null
          reference_number?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fund_repayments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fund_repayments_disbursement_id_fkey"
            columns: ["disbursement_id"]
            isOneToOne: false
            referencedRelation: "fund_disbursements"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory: {
        Row: {
          barcode: string | null
          base_unit: string
          branch_id: string | null
          business_id: string
          category: string | null
          cost_price: number | null
          created_at: string
          default_grade: string | null
          description: string | null
          id: string
          is_active: boolean | null
          item_type: string
          location: string | null
          min_stock_level: number | null
          name: string
          sku: string | null
          stock_quantity: number
          supplier: string | null
          unit_price: number
          updated_at: string
          user_id: string
        }
        Insert: {
          barcode?: string | null
          base_unit?: string
          branch_id?: string | null
          business_id: string
          category?: string | null
          cost_price?: number | null
          created_at?: string
          default_grade?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          item_type?: string
          location?: string | null
          min_stock_level?: number | null
          name: string
          sku?: string | null
          stock_quantity?: number
          supplier?: string | null
          unit_price?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          barcode?: string | null
          base_unit?: string
          branch_id?: string | null
          business_id?: string
          category?: string | null
          cost_price?: number | null
          created_at?: string
          default_grade?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          item_type?: string
          location?: string | null
          min_stock_level?: number | null
          name?: string
          sku?: string | null
          stock_quantity?: number
          supplier?: string | null
          unit_price?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          branch_id: string | null
          created_at: string
          id: string
          invoice_id: string
          product_id: string | null
          product_name: string
          quantity: number
          total_price: number
          unit_price: number
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          id?: string
          invoice_id: string
          product_id?: string | null
          product_name: string
          quantity?: number
          total_price?: number
          unit_price?: number
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          id?: string
          invoice_id?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          total_price?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          branch_id: string | null
          business_id: string
          created_at: string
          customer_id: string | null
          due_date: string | null
          id: string
          invoice_date: string
          invoice_number: string
          notes: string | null
          paid_amount: number | null
          status: string | null
          subtotal: number | null
          tax_amount: number | null
          total_amount: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          branch_id?: string | null
          business_id: string
          created_at?: string
          customer_id?: string | null
          due_date?: string | null
          id?: string
          invoice_date?: string
          invoice_number: string
          notes?: string | null
          paid_amount?: number | null
          status?: string | null
          subtotal?: number | null
          tax_amount?: number | null
          total_amount?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          created_at?: string
          customer_id?: string | null
          due_date?: string | null
          id?: string
          invoice_date?: string
          invoice_number?: string
          notes?: string | null
          paid_amount?: number | null
          status?: string | null
          subtotal?: number | null
          tax_amount?: number | null
          total_amount?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_applications: {
        Row: {
          application_data: Json | null
          application_number: string
          approval_date: string | null
          approved_amount: number | null
          business_id: string
          created_at: string
          credit_score: number | null
          disbursement_date: string | null
          id: string
          interest_rate: number | null
          items_to_restock: Json | null
          loan_product_id: string
          repayment_start_date: string | null
          requested_amount: number
          risk_assessment: Json | null
          status: string
          supplier_id: string | null
          term_months: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          application_data?: Json | null
          application_number: string
          approval_date?: string | null
          approved_amount?: number | null
          business_id: string
          created_at?: string
          credit_score?: number | null
          disbursement_date?: string | null
          id?: string
          interest_rate?: number | null
          items_to_restock?: Json | null
          loan_product_id: string
          repayment_start_date?: string | null
          requested_amount: number
          risk_assessment?: Json | null
          status?: string
          supplier_id?: string | null
          term_months?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          application_data?: Json | null
          application_number?: string
          approval_date?: string | null
          approved_amount?: number | null
          business_id?: string
          created_at?: string
          credit_score?: number | null
          disbursement_date?: string | null
          id?: string
          interest_rate?: number | null
          items_to_restock?: Json | null
          loan_product_id?: string
          repayment_start_date?: string | null
          requested_amount?: number
          risk_assessment?: Json | null
          status?: string
          supplier_id?: string | null
          term_months?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loan_applications_loan_product_id_fkey"
            columns: ["loan_product_id"]
            isOneToOne: false
            referencedRelation: "loan_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_applications_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_disbursements: {
        Row: {
          amount: number
          business_id: string
          created_at: string
          disbursement_date: string | null
          disbursement_method: string
          id: string
          loan_application_id: string
          reference_number: string | null
          status: string
          supplier_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          business_id: string
          created_at?: string
          disbursement_date?: string | null
          disbursement_method?: string
          id?: string
          loan_application_id: string
          reference_number?: string | null
          status?: string
          supplier_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          business_id?: string
          created_at?: string
          disbursement_date?: string | null
          disbursement_method?: string
          id?: string
          loan_application_id?: string
          reference_number?: string | null
          status?: string
          supplier_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loan_disbursements_loan_application_id_fkey"
            columns: ["loan_application_id"]
            isOneToOne: false
            referencedRelation: "loan_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_disbursements_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_products: {
        Row: {
          created_at: string
          description: string | null
          id: string
          interest_rate: number
          is_active: boolean | null
          max_amount: number
          min_amount: number
          min_credit_score: number | null
          name: string
          product_type: string
          term_months: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          interest_rate?: number
          is_active?: boolean | null
          max_amount?: number
          min_amount?: number
          min_credit_score?: number | null
          name: string
          product_type?: string
          term_months?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          interest_rate?: number
          is_active?: boolean | null
          max_amount?: number
          min_amount?: number
          min_credit_score?: number | null
          name?: string
          product_type?: string
          term_months?: number
          updated_at?: string
        }
        Relationships: []
      }
      loan_repayments: {
        Row: {
          amount: number
          business_id: string
          created_at: string
          due_date: string
          id: string
          interest_amount: number
          loan_application_id: string
          payment_date: string | null
          payment_method: string | null
          principal_amount: number
          reference_number: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          business_id: string
          created_at?: string
          due_date: string
          id?: string
          interest_amount: number
          loan_application_id: string
          payment_date?: string | null
          payment_method?: string | null
          principal_amount: number
          reference_number?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          business_id?: string
          created_at?: string
          due_date?: string
          id?: string
          interest_amount?: number
          loan_application_id?: string
          payment_date?: string | null
          payment_method?: string | null
          principal_amount?: number
          reference_number?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loan_repayments_loan_application_id_fkey"
            columns: ["loan_application_id"]
            isOneToOne: false
            referencedRelation: "loan_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      marketer_referrals: {
        Row: {
          business_id: string
          commission_amount: number | null
          commission_paid_at: string | null
          commission_status: string | null
          created_at: string | null
          id: string
          marketer_id: string
          notes: string | null
          updated_at: string | null
        }
        Insert: {
          business_id: string
          commission_amount?: number | null
          commission_paid_at?: string | null
          commission_status?: string | null
          created_at?: string | null
          id?: string
          marketer_id: string
          notes?: string | null
          updated_at?: string | null
        }
        Update: {
          business_id?: string
          commission_amount?: number | null
          commission_paid_at?: string | null
          commission_status?: string | null
          created_at?: string | null
          id?: string
          marketer_id?: string
          notes?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketer_referrals_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketer_referrals_marketer_id_fkey"
            columns: ["marketer_id"]
            isOneToOne: false
            referencedRelation: "marketers"
            referencedColumns: ["id"]
          },
        ]
      }
      marketers: {
        Row: {
          commission_rate: number | null
          created_at: string | null
          email: string | null
          id: string
          is_active: boolean | null
          name: string
          notes: string | null
          phone: string | null
          referral_code: string
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          commission_rate?: number | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          notes?: string | null
          phone?: string | null
          referral_code: string
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          commission_rate?: number | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          notes?: string | null
          phone?: string | null
          referral_code?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      ngo_members: {
        Row: {
          created_at: string
          id: string
          is_active: boolean | null
          ngo_id: string
          role: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean | null
          ngo_id: string
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean | null
          ngo_id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ngo_members_ngo_id_fkey"
            columns: ["ngo_id"]
            isOneToOne: false
            referencedRelation: "ngos"
            referencedColumns: ["id"]
          },
        ]
      }
      ngos: {
        Row: {
          address: string | null
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          name: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      organization_invitations: {
        Row: {
          accessible_pages: string[]
          branch_id: string | null
          business_id: string
          created_at: string
          email: string
          expires_at: string
          id: string
          invitation_token: string
          invited_by: string
          status: string
        }
        Insert: {
          accessible_pages?: string[]
          branch_id?: string | null
          business_id: string
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invitation_token?: string
          invited_by: string
          status?: string
        }
        Update: {
          accessible_pages?: string[]
          branch_id?: string | null
          business_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invitation_token?: string
          invited_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          accessible_pages: string[]
          branch_id: string | null
          business_id: string
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          invited_at: string | null
          invited_by: string | null
          is_active: boolean | null
          joined_at: string | null
          role: string
          updated_at: string
          user_id: string
        }
        Insert: {
          accessible_pages?: string[]
          branch_id?: string | null
          business_id: string
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          is_active?: boolean | null
          joined_at?: string | null
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          accessible_pages?: string[]
          branch_id?: string | null
          business_id?: string
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          is_active?: boolean | null
          joined_at?: string | null
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_members_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          barcode: string | null
          business_id: string
          category: string | null
          cost_price: number | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          min_stock_level: number | null
          name: string
          sku: string | null
          stock_quantity: number | null
          unit_price: number
          updated_at: string
          user_id: string
        }
        Insert: {
          barcode?: string | null
          business_id: string
          category?: string | null
          cost_price?: number | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          min_stock_level?: number | null
          name: string
          sku?: string | null
          stock_quantity?: number | null
          unit_price?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          barcode?: string | null
          business_id?: string
          category?: string | null
          cost_price?: number | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          min_stock_level?: number | null
          name?: string
          sku?: string | null
          stock_quantity?: number | null
          unit_price?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_documents: {
        Row: {
          document_type: string
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          uploaded_at: string
          user_id: string
        }
        Insert: {
          document_type: string
          file_name: string
          file_path: string
          file_size?: number | null
          id?: string
          uploaded_at?: string
          user_id: string
        }
        Update: {
          document_type?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          uploaded_at?: string
          user_id?: string
        }
        Relationships: []
      }
      produce_purchases: {
        Row: {
          advance_deducted: number
          amount_paid: number
          balance_due: number
          branch_id: string | null
          business_id: string
          conversion_factor: number
          created_at: string
          created_by: string | null
          deduction_pct: number
          expense_id: string | null
          grade: string | null
          gross_amount: number
          id: string
          inventory_item_id: string
          net_payable: number
          notes: string | null
          payment_method: string | null
          payment_status: string
          purchase_date: string
          purchase_number: string
          quantity: number
          base_quantity: number
          supplier_id: string
          unit_name: string
          unit_price: number
          updated_at: string
        }
        Insert: {
          advance_deducted?: number
          amount_paid?: number
          balance_due: number
          branch_id?: string | null
          business_id: string
          conversion_factor?: number
          created_at?: string
          created_by?: string | null
          deduction_pct?: number
          expense_id?: string | null
          grade?: string | null
          gross_amount: number
          id?: string
          inventory_item_id: string
          net_payable: number
          notes?: string | null
          payment_method?: string | null
          payment_status?: string
          purchase_date?: string
          purchase_number: string
          quantity: number
          base_quantity: number
          supplier_id: string
          unit_name: string
          unit_price: number
          updated_at?: string
        }
        Update: {
          advance_deducted?: number
          amount_paid?: number
          balance_due?: number
          branch_id?: string | null
          business_id?: string
          conversion_factor?: number
          created_at?: string
          created_by?: string | null
          deduction_pct?: number
          expense_id?: string | null
          grade?: string | null
          gross_amount?: number
          id?: string
          inventory_item_id?: string
          net_payable?: number
          notes?: string | null
          payment_method?: string | null
          payment_status?: string
          purchase_date?: string
          purchase_number?: string
          quantity?: number
          base_quantity?: number
          supplier_id?: string
          unit_name?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "produce_purchases_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produce_purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      farmer_advances: {
        Row: {
          advance_date: string
          advance_number: string
          amount: number
          amount_recovered: number
          branch_id: string | null
          business_id: string
          created_at: string
          created_by: string | null
          disbursement_method: string
          id: string
          notes: string | null
          purpose: string | null
          reference_number: string | null
          remaining_balance: number
          status: string
          supplier_id: string
          updated_at: string
          wallet_transaction_id: string | null
        }
        Insert: {
          advance_date?: string
          advance_number: string
          amount: number
          amount_recovered?: number
          branch_id?: string | null
          business_id: string
          created_at?: string
          created_by?: string | null
          disbursement_method?: string
          id?: string
          notes?: string | null
          purpose?: string | null
          reference_number?: string | null
          remaining_balance: number
          status?: string
          supplier_id: string
          updated_at?: string
          wallet_transaction_id?: string | null
        }
        Update: {
          advance_date?: string
          advance_number?: string
          amount?: number
          amount_recovered?: number
          branch_id?: string | null
          business_id?: string
          created_at?: string
          created_by?: string | null
          disbursement_method?: string
          id?: string
          notes?: string | null
          purpose?: string | null
          reference_number?: string | null
          remaining_balance?: number
          status?: string
          supplier_id?: string
          updated_at?: string
          wallet_transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "farmer_advances_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_payment_allocations: {
        Row: {
          allocation_type: string
          amount: number
          business_id: string
          created_at: string
          created_by: string | null
          farmer_advance_id: string | null
          id: string
          notes: string | null
          produce_purchase_id: string
          supplier_id: string
          supplier_payment_id: string | null
        }
        Insert: {
          allocation_type: string
          amount: number
          business_id: string
          created_at?: string
          created_by?: string | null
          farmer_advance_id?: string | null
          id?: string
          notes?: string | null
          produce_purchase_id: string
          supplier_id: string
          supplier_payment_id?: string | null
        }
        Update: {
          allocation_type?: string
          amount?: number
          business_id?: string
          created_at?: string
          created_by?: string | null
          farmer_advance_id?: string | null
          id?: string
          notes?: string | null
          produce_purchase_id?: string
          supplier_id?: string
          supplier_payment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_payment_allocations_farmer_advance_id_fkey"
            columns: ["farmer_advance_id"]
            isOneToOne: false
            referencedRelation: "farmer_advances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_payment_allocations_produce_purchase_id_fkey"
            columns: ["produce_purchase_id"]
            isOneToOne: false
            referencedRelation: "produce_purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_payment_allocations_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_payment_allocations_supplier_payment_id_fkey"
            columns: ["supplier_payment_id"]
            isOneToOne: false
            referencedRelation: "supplier_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      business_wallets: {
        Row: {
          available_balance: number
          business_id: string
          created_at: string
          currency: string
          default_provider: string
          id: string
          is_active: boolean
          pending_balance: number
          total_funded: number
          total_paid_out: number
          updated_at: string
        }
        Insert: {
          available_balance?: number
          business_id: string
          created_at?: string
          currency?: string
          default_provider?: string
          id?: string
          is_active?: boolean
          pending_balance?: number
          total_funded?: number
          total_paid_out?: number
          updated_at?: string
        }
        Update: {
          available_balance?: number
          business_id?: string
          created_at?: string
          currency?: string
          default_provider?: string
          id?: string
          is_active?: boolean
          pending_balance?: number
          total_funded?: number
          total_paid_out?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_wallets_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_transactions: {
        Row: {
          allocation_payload: Json | null
          amount: number
          branch_id: string | null
          business_id: string
          confirmed_at: string | null
          created_at: string
          currency: string
          description: string | null
          direction: string
          failure_reason: string | null
          farmer_advance_id: string | null
          fee_amount: number
          id: string
          idempotency_key: string
          initiated_by: string | null
          metadata: Json
          provider: string
          provider_reference: string | null
          recipient_account: string | null
          recipient_channel: string | null
          recipient_name: string | null
          recipient_network_or_bank: string | null
          status: string
          supplier_id: string | null
          supplier_payment_id: string | null
          transaction_type: string
          updated_at: string
          wallet_id: string
        }
        Insert: {
          allocation_payload?: Json | null
          amount: number
          branch_id?: string | null
          business_id: string
          confirmed_at?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          direction: string
          failure_reason?: string | null
          farmer_advance_id?: string | null
          fee_amount?: number
          id?: string
          idempotency_key: string
          initiated_by?: string | null
          metadata?: Json
          provider?: string
          provider_reference?: string | null
          recipient_account?: string | null
          recipient_channel?: string | null
          recipient_name?: string | null
          recipient_network_or_bank?: string | null
          status?: string
          supplier_id?: string | null
          supplier_payment_id?: string | null
          transaction_type: string
          updated_at?: string
          wallet_id: string
        }
        Update: {
          allocation_payload?: Json | null
          amount?: number
          branch_id?: string | null
          business_id?: string
          confirmed_at?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          direction?: string
          failure_reason?: string | null
          farmer_advance_id?: string | null
          fee_amount?: number
          id?: string
          idempotency_key?: string
          initiated_by?: string | null
          metadata?: Json
          provider?: string
          provider_reference?: string | null
          recipient_account?: string | null
          recipient_channel?: string | null
          recipient_name?: string | null
          recipient_network_or_bank?: string | null
          status?: string
          supplier_id?: string | null
          supplier_payment_id?: string | null
          transaction_type?: string
          updated_at?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "business_wallets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      production_batches: {
        Row: {
          batch_date: string
          batch_number: string
          branch_id: string | null
          business_id: string
          created_at: string
          created_by: string | null
          expense_id: string | null
          fuel_cost: number
          id: string
          labor_cost: number
          milling_cost: number
          notes: string | null
          other_cost: number
          packaging_cost: number
          processing_cost: number
          raw_input_cost: number
          status: string
          title: string
          total_batch_cost: number
          total_input_qty: number
          total_output_qty: number
          updated_at: string
          yield_pct: number
        }
        Insert: {
          batch_date?: string
          batch_number: string
          branch_id?: string | null
          business_id: string
          created_at?: string
          created_by?: string | null
          expense_id?: string | null
          fuel_cost?: number
          id?: string
          labor_cost?: number
          milling_cost?: number
          notes?: string | null
          other_cost?: number
          packaging_cost?: number
          processing_cost?: number
          raw_input_cost?: number
          status?: string
          title: string
          total_batch_cost?: number
          total_input_qty?: number
          total_output_qty?: number
          updated_at?: string
          yield_pct?: number
        }
        Update: {
          batch_date?: string
          batch_number?: string
          branch_id?: string | null
          business_id?: string
          created_at?: string
          created_by?: string | null
          expense_id?: string | null
          fuel_cost?: number
          id?: string
          labor_cost?: number
          milling_cost?: number
          notes?: string | null
          other_cost?: number
          packaging_cost?: number
          processing_cost?: number
          raw_input_cost?: number
          status?: string
          title?: string
          total_batch_cost?: number
          total_input_qty?: number
          total_output_qty?: number
          updated_at?: string
          yield_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "production_batches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_batches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_batches_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      production_inputs: {
        Row: {
          batch_id: string
          business_id: string
          created_at: string
          id: string
          inventory_item_id: string
          quantity: number
          total_cost: number
          unit_cost: number
          unit_name: string
        }
        Insert: {
          batch_id: string
          business_id: string
          created_at?: string
          id?: string
          inventory_item_id: string
          quantity: number
          total_cost?: number
          unit_cost?: number
          unit_name?: string
        }
        Update: {
          batch_id?: string
          business_id?: string
          created_at?: string
          id?: string
          inventory_item_id?: string
          quantity?: number
          total_cost?: number
          unit_cost?: number
          unit_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_inputs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_inputs_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
        ]
      }
      production_outputs: {
        Row: {
          allocated_cost: number
          batch_id: string
          business_id: string
          created_at: string
          id: string
          inventory_item_id: string
          quantity: number
          unit_cost: number
          unit_name: string
        }
        Insert: {
          allocated_cost?: number
          batch_id: string
          business_id: string
          created_at?: string
          id?: string
          inventory_item_id: string
          quantity: number
          unit_cost?: number
          unit_name?: string
        }
        Update: {
          allocated_cost?: number
          batch_id?: string
          business_id?: string
          created_at?: string
          id?: string
          inventory_item_id?: string
          quantity?: number
          unit_cost?: number
          unit_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_outputs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_outputs_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          biometric_enabled: boolean
          created_at: string
          email: string | null
          first_name: string | null
          id: string
          last_name: string | null
          phone: string | null
          pin_enabled: boolean
          pin_hash: string | null
          pin_idle_timeout: number
          pin_lock_mode: string
          updated_at: string
          user_id: string
        }
        Insert: {
          biometric_enabled?: boolean
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          phone?: string | null
          pin_enabled?: boolean
          pin_hash?: string | null
          pin_idle_timeout?: number
          pin_lock_mode?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          biometric_enabled?: boolean
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          phone?: string | null
          pin_enabled?: boolean
          pin_hash?: string | null
          pin_idle_timeout?: number
          pin_lock_mode?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      promo_code_redemptions: {
        Row: {
          access_granted_until: string
          id: string
          promo_code_id: string
          redeemed_at: string
          user_id: string
        }
        Insert: {
          access_granted_until: string
          id?: string
          promo_code_id: string
          redeemed_at?: string
          user_id: string
        }
        Update: {
          access_granted_until?: string
          id?: string
          promo_code_id?: string
          redeemed_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "promo_code_redemptions_promo_code_id_fkey"
            columns: ["promo_code_id"]
            isOneToOne: false
            referencedRelation: "promo_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      promo_codes: {
        Row: {
          code: string
          created_at: string
          created_by: string
          current_uses: number
          description: string | null
          duration_days: number
          expires_at: string | null
          id: string
          is_active: boolean
          max_uses: number | null
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          created_by: string
          current_uses?: number
          description?: string | null
          duration_days?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string
          current_uses?: number
          description?: string | null
          duration_days?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      sale_items: {
        Row: {
          branch_id: string | null
          business_id: string
          created_at: string
          id: string
          product_id: string | null
          product_name: string
          quantity: number
          sale_id: string
          total_price: number
          unit_price: number
          user_id: string
        }
        Insert: {
          branch_id?: string | null
          business_id: string
          created_at?: string
          id?: string
          product_id?: string | null
          product_name: string
          quantity?: number
          sale_id: string
          total_price?: number
          unit_price?: number
          user_id: string
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          created_at?: string
          id?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          sale_id?: string
          total_price?: number
          unit_price?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          branch_id: string | null
          business_id: string
          created_at: string
          customer_id: string | null
          id: string
          invoice_id: string | null
          notes: string | null
          payment_method: string | null
          sale_date: string
          total_amount: number
          user_id: string
        }
        Insert: {
          branch_id?: string | null
          business_id: string
          created_at?: string
          customer_id?: string | null
          id?: string
          invoice_id?: string | null
          notes?: string | null
          payment_method?: string | null
          sale_date?: string
          total_amount?: number
          user_id: string
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          created_at?: string
          customer_id?: string | null
          id?: string
          invoice_id?: string | null
          notes?: string | null
          payment_method?: string | null
          sale_date?: string
          total_amount?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          business_id: string | null
          cancelled_at: string | null
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          plan_type: string
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          trial_end_date: string
          trial_start_date: string
          updated_at: string
          user_id: string
        }
        Insert: {
          business_id?: string | null
          cancelled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          plan_type?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_end_date?: string
          trial_start_date?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          business_id?: string | null
          cancelled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          plan_type?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_end_date?: string
          trial_start_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_payments: {
        Row: {
          amount: number
          branch_id: string | null
          business_id: string
          created_at: string
          id: string
          notes: string | null
          payment_date: string
          payment_method: string | null
          produce_purchase_id: string | null
          reference_number: string | null
          supplier_id: string
          updated_at: string
          user_id: string
          wallet_transaction_id: string | null
        }
        Insert: {
          amount: number
          branch_id?: string | null
          business_id: string
          created_at?: string
          id?: string
          notes?: string | null
          payment_date?: string
          payment_method?: string | null
          produce_purchase_id?: string | null
          reference_number?: string | null
          supplier_id: string
          updated_at?: string
          user_id: string
          wallet_transaction_id?: string | null
        }
        Update: {
          amount?: number
          branch_id?: string | null
          business_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          payment_date?: string
          payment_method?: string | null
          produce_purchase_id?: string | null
          reference_number?: string | null
          supplier_id?: string
          updated_at?: string
          user_id?: string
          wallet_transaction_id?: string | null
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          account_name: string | null
          account_number: string | null
          advance_balance: number
          bank_name: string | null
          branch_id: string | null
          business_id: string
          created_at: string
          crops_or_products: string[]
          current_balance: number | null
          farm_location: string | null
          gps_coordinates: Json | null
          id: string
          location: string | null
          mobile_money_network: string | null
          mobile_money_number: string | null
          name: string
          notes: string | null
          payout_method: string | null
          phone: string | null
          product_category: string | null
          supplier_type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          account_name?: string | null
          account_number?: string | null
          advance_balance?: number
          bank_name?: string | null
          branch_id?: string | null
          business_id: string
          created_at?: string
          crops_or_products?: string[]
          current_balance?: number | null
          farm_location?: string | null
          gps_coordinates?: Json | null
          id?: string
          location?: string | null
          mobile_money_network?: string | null
          mobile_money_number?: string | null
          name: string
          notes?: string | null
          payout_method?: string | null
          phone?: string | null
          product_category?: string | null
          supplier_type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account_name?: string | null
          account_number?: string | null
          advance_balance?: number
          bank_name?: string | null
          branch_id?: string | null
          business_id?: string
          created_at?: string
          crops_or_products?: string[]
          current_balance?: number | null
          farm_location?: string | null
          gps_coordinates?: Json | null
          id?: string
          location?: string | null
          mobile_money_network?: string | null
          mobile_money_number?: string | null
          name?: string
          notes?: string | null
          payout_method?: string | null
          phone?: string | null
          product_category?: string | null
          supplier_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_conversions: {
        Row: {
          base_unit: string
          business_id: string
          conversion_to_base: number
          created_at: string
          id: string
          inventory_item_id: string | null
          is_active: boolean
          unit_name: string
          updated_at: string
        }
        Insert: {
          base_unit?: string
          business_id: string
          conversion_to_base: number
          created_at?: string
          id?: string
          inventory_item_id?: string | null
          is_active?: boolean
          unit_name: string
          updated_at?: string
        }
        Update: {
          base_unit?: string
          business_id?: string
          conversion_to_base?: number
          created_at?: string
          id?: string
          inventory_item_id?: string | null
          is_active?: boolean
          unit_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_conversions_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ai_get_expense_summary: {
        Args: {
          p_branch_id?: string | null
          p_business_id: string
          p_from?: string
          p_to?: string
        }
        Returns: Json
      }
      ai_get_low_stock_items: {
        Args: {
          p_branch_id?: string | null
          p_business_id: string
          p_limit?: number
        }
        Returns: Json
      }
      ai_get_profit_and_loss: {
        Args: {
          p_branch_id?: string | null
          p_business_id: string
          p_from?: string
          p_to?: string
        }
        Returns: Json
      }
      ai_get_sales_summary: {
        Args: {
          p_branch_id?: string | null
          p_business_id: string
          p_from?: string
          p_to?: string
        }
        Returns: Json
      }
      authenticated_user_email: { Args: never; Returns: string }
      generate_application_number: { Args: never; Returns: string }
      has_premium_access: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_business_member: {
        Args: { _business_id: string; _user_id: string }
        Returns: boolean
      }
      is_ngo_admin: {
        Args: { _ngo_id: string; _user_id: string }
        Returns: boolean
      }
      is_system_admin: { Args: { _user_id: string }; Returns: boolean }
      link_business_to_marketer: {
        Args: { _business_id: string; _referral_code: string }
        Returns: boolean
      }
      record_farmer_advance: {
        Args: {
          p_advance_date?: string
          p_advance_id?: string | null
          p_advance_number?: string | null
          p_amount: number
          p_branch_id?: string | null
          p_business_id: string
          p_disbursement_method?: string
          p_notes?: string | null
          p_purpose?: string | null
          p_reference_number?: string | null
          p_supplier_id: string
        }
        Returns: Database["public"]["Tables"]["farmer_advances"]["Row"]
      }
      record_produce_purchase: {
        Args: {
          p_advance_deducted?: number
          p_amount_paid?: number
          p_branch_id?: string | null
          p_business_id: string
          p_conversion_factor?: number
          p_deduction_pct?: number
          p_grade?: string | null
          p_inventory_item_id: string
          p_notes?: string | null
          p_payment_method?: string | null
          p_purchase_date?: string
          p_purchase_id?: string | null
          p_purchase_number?: string | null
          p_quantity: number
          p_record_expense?: boolean
          p_supplier_id: string
          p_unit_name: string
          p_unit_price?: number
        }
        Returns: Database["public"]["Tables"]["produce_purchases"]["Row"]
      }
      record_production_batch: {
        Args: {
          p_batch_date?: string
          p_batch_id?: string | null
          p_batch_number?: string | null
          p_branch_id?: string | null
          p_business_id: string
          p_expense_payment_method?: string
          p_fuel_cost?: number
          p_inputs: Json
          p_labor_cost?: number
          p_milling_cost?: number
          p_notes?: string | null
          p_other_cost?: number
          p_outputs: Json
          p_packaging_cost?: number
          p_record_expense?: boolean
          p_title: string
        }
        Returns: Database["public"]["Tables"]["production_batches"]["Row"]
      }
      settle_produce_purchases: {
        Args: {
          p_advance_amount?: number
          p_allocations?: Json | null
          p_branch_id?: string | null
          p_business_id: string
          p_notes?: string | null
          p_payment_amount?: number
          p_payment_date?: string
          p_payment_id?: string | null
          p_payment_method?: string
          p_reference_number?: string | null
          p_supplier_id: string
        }
        Returns: Json
      }
      user_branch_id: { Args: { _user_id: string }; Returns: string }
      user_has_branch_access: {
        Args: { _branch_id: string; _user_id: string }
        Returns: boolean
      }
      user_has_page_access: {
        Args: { _business_id: string; _page: string; _user_id: string }
        Returns: boolean
      }
      user_ngo_id: { Args: { _user_id: string }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "user" | "system_admin" | "ngo_admin"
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
  public: {
    Enums: {
      app_role: ["admin", "user", "system_admin", "ngo_admin"],
    },
  },
} as const
