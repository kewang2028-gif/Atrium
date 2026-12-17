
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "asset_classes": {
                  Row: {
                    "code": string,"description": string | null,"name": string,"sort_order": number,"space_type": Database["public"]['Enums']["space_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"description"?: string | null,"name": string,"sort_order"?: number,"space_type": Database["public"]['Enums']["space_type"]
                  }
                  Update: {
                    "code"?: string,"description"?: string | null,"name"?: string,"sort_order"?: number,"space_type"?: Database["public"]['Enums']["space_type"]
                  }
                  Relationships: [
                    
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"changed_at": string,"changed_fields": (string)[] | null,"id": number,"new_data": Json | null,"old_data": Json | null,"organization_id": string,"property_id": string | null,"record_id": string,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"changed_at"?: string,"changed_fields"?: (string)[] | null,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"organization_id": string,"property_id"?: string | null,"record_id": string,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"changed_at"?: string,"changed_fields"?: (string)[] | null,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"organization_id"?: string,"property_id"?: string | null,"record_id"?: string,"table_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"budget_lines": {
                  Row: {
                    "amount": number,"budget_id": string,"gl_account_id": string,"id": string,"notes": string | null,"organization_id": string,"period": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"budget_id": string,"gl_account_id": string,"id"?: string,"notes"?: string | null,"organization_id": string,"period": string
                  }
                  Update: {
                    "amount"?: number,"budget_id"?: string,"gl_account_id"?: string,"id"?: string,"notes"?: string | null,"organization_id"?: string,"period"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_lines_account_fk"
      columns: ["organization_id","gl_account_id"]
isOneToOne: false
      referencedRelation: "gl_accounts"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "budget_lines_budget_fk"
      columns: ["organization_id","budget_id"]
isOneToOne: false
      referencedRelation: "budgets"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "budget_lines_budget_fk"
      columns: ["organization_id","budget_id"]
isOneToOne: false
      referencedRelation: "v_budget_of_record"
      referencedColumns: ["organization_id","budget_id"]
    },{
      foreignKeyName: "budget_lines_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"budgets": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"created_at": string,"created_by": string | null,"fiscal_year": number,"id": string,"notes": string | null,"organization_id": string,"property_id": string,"status": Database["public"]['Enums']["budget_status"],"updated_at": string,"version_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"fiscal_year": number,"id"?: string,"notes"?: string | null,"organization_id": string,"property_id": string,"status"?: Database["public"]['Enums']["budget_status"],"updated_at"?: string,"version_name"?: string
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"fiscal_year"?: number,"id"?: string,"notes"?: string | null,"organization_id"?: string,"property_id"?: string,"status"?: Database["public"]['Enums']["budget_status"],"updated_at"?: string,"version_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budgets_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "budgets_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "budgets_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "budgets_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"capital_project_costs": {
                  Row: {
                    "amount": number,"cost_date": string,"created_at": string,"created_by": string | null,"description": string | null,"id": string,"invoice_number": string | null,"organization_id": string,"project_id": string,"updated_at": string,"vendor_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"cost_date": string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"invoice_number"?: string | null,"organization_id": string,"project_id": string,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Update: {
                    "amount"?: number,"cost_date"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"invoice_number"?: string | null,"organization_id"?: string,"project_id"?: string,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "capital_project_costs_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "capital_project_costs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "capital_project_costs_project_fk"
      columns: ["organization_id","project_id"]
isOneToOne: false
      referencedRelation: "capital_projects"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "capital_project_costs_project_fk"
      columns: ["organization_id","project_id"]
isOneToOne: false
      referencedRelation: "v_capital_project_summary"
      referencedColumns: ["organization_id","project_id"]
    },{
      foreignKeyName: "capital_project_costs_vendor_fk"
      columns: ["organization_id","vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"capital_projects": {
                  Row: {
                    "approved_budget": number,"category": string,"completed_date": string | null,"created_at": string,"created_by": string | null,"description": string | null,"id": string,"name": string,"organization_id": string,"project_number": string,"property_id": string,"start_date": string | null,"status": Database["public"]['Enums']["capital_project_status"],"target_completion_date": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_budget"?: number,"category"?: string,"completed_date"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"name": string,"organization_id": string,"project_number": string,"property_id": string,"start_date"?: string | null,"status"?: Database["public"]['Enums']["capital_project_status"],"target_completion_date"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "approved_budget"?: number,"category"?: string,"completed_date"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"name"?: string,"organization_id"?: string,"project_number"?: string,"property_id"?: string,"start_date"?: string | null,"status"?: Database["public"]['Enums']["capital_project_status"],"target_completion_date"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "capital_projects_category_fkey"
      columns: ["category"]
isOneToOne: false
      referencedRelation: "financial_categories"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "capital_projects_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "capital_projects_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "capital_projects_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "checksum_sha256": string | null,"created_at": string,"description": string | null,"document_type": Database["public"]['Enums']["document_type"],"file_name": string,"id": string,"lease_id": string | null,"maintenance_request_id": string | null,"mime_type": string,"organization_id": string,"property_id": string | null,"size_bytes": number,"storage_bucket": string,"storage_path": string,"tenant_id": string | null,"updated_at": string,"uploaded_by": string | null,"vendor_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "checksum_sha256"?: string | null,"created_at"?: string,"description"?: string | null,"document_type"?: Database["public"]['Enums']["document_type"],"file_name": string,"id"?: string,"lease_id"?: string | null,"maintenance_request_id"?: string | null,"mime_type": string,"organization_id": string,"property_id"?: string | null,"size_bytes": number,"storage_bucket"?: string,"storage_path": string,"tenant_id"?: string | null,"updated_at"?: string,"uploaded_by"?: string | null,"vendor_id"?: string | null
                  }
                  Update: {
                    "checksum_sha256"?: string | null,"created_at"?: string,"description"?: string | null,"document_type"?: Database["public"]['Enums']["document_type"],"file_name"?: string,"id"?: string,"lease_id"?: string | null,"maintenance_request_id"?: string | null,"mime_type"?: string,"organization_id"?: string,"property_id"?: string | null,"size_bytes"?: number,"storage_bucket"?: string,"storage_path"?: string,"tenant_id"?: string | null,"updated_at"?: string,"uploaded_by"?: string | null,"vendor_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "leases"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "documents_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "v_lease_details"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "documents_maintenance_fk"
      columns: ["organization_id","maintenance_request_id"]
isOneToOne: false
      referencedRelation: "maintenance_requests"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "documents_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "documents_tenant_fk"
      columns: ["organization_id","tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "documents_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_vendor_fk"
      columns: ["organization_id","vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"financial_categories": {
                  Row: {
                    "code": string,"is_contra": boolean,"name": string,"report_group": string,"section": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"is_contra"?: boolean,"name": string,"report_group": string,"section": string,"sort_order": number
                  }
                  Update: {
                    "code"?: string,"is_contra"?: boolean,"name"?: string,"report_group"?: string,"section"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"financial_records": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string | null,"description": string | null,"gl_account_id": string,"id": string,"operating_statement_id": string | null,"organization_id": string,"period": string,"property_id": string,"reference": string | null,"source": Database["public"]['Enums']["financial_record_source"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"gl_account_id": string,"id"?: string,"operating_statement_id"?: string | null,"organization_id": string,"period": string,"property_id": string,"reference"?: string | null,"source"?: Database["public"]['Enums']["financial_record_source"],"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"gl_account_id"?: string,"id"?: string,"operating_statement_id"?: string | null,"organization_id"?: string,"period"?: string,"property_id"?: string,"reference"?: string | null,"source"?: Database["public"]['Enums']["financial_record_source"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_records_account_fk"
      columns: ["organization_id","gl_account_id"]
isOneToOne: false
      referencedRelation: "gl_accounts"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "financial_records_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_records_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_records_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "financial_records_statement_fk"
      columns: ["organization_id","operating_statement_id"]
isOneToOne: false
      referencedRelation: "operating_statements"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"gl_accounts": {
                  Row: {
                    "account_number": string,"account_type": Database["public"]['Enums']["gl_account_type"],"asset_class": string | null,"category": string,"created_at": string,"id": string,"is_active": boolean,"is_noi": boolean,"name": string,"organization_id": string,"parent_id": string | null,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_number": string,"account_type": Database["public"]['Enums']["gl_account_type"],"asset_class"?: string | null,"category": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_noi"?: boolean,"name": string,"organization_id": string,"parent_id"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "account_number"?: string,"account_type"?: Database["public"]['Enums']["gl_account_type"],"asset_class"?: string | null,"category"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_noi"?: boolean,"name"?: string,"organization_id"?: string,"parent_id"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gl_accounts_asset_class_fkey"
      columns: ["asset_class"]
isOneToOne: false
      referencedRelation: "asset_classes"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "gl_accounts_category_fk"
      columns: ["category"]
isOneToOne: false
      referencedRelation: "financial_categories"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "gl_accounts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gl_accounts_parent_fk"
      columns: ["organization_id","parent_id"]
isOneToOne: false
      referencedRelation: "gl_accounts"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"lease_charges": {
                  Row: {
                    "amount": number,"charge_code": string,"created_at": string,"description": string | null,"end_date": string | null,"frequency": Database["public"]['Enums']["charge_frequency"],"id": string,"lease_id": string,"organization_id": string,"start_date": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"charge_code": string,"created_at"?: string,"description"?: string | null,"end_date"?: string | null,"frequency"?: Database["public"]['Enums']["charge_frequency"],"id"?: string,"lease_id": string,"organization_id": string,"start_date": string,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"charge_code"?: string,"created_at"?: string,"description"?: string | null,"end_date"?: string | null,"frequency"?: Database["public"]['Enums']["charge_frequency"],"id"?: string,"lease_id"?: string,"organization_id"?: string,"start_date"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lease_charges_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "leases"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "lease_charges_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "v_lease_details"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "lease_charges_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"lease_units": {
                  Row: {
                    "lease_id": string,"organization_id": string,"property_id": string,"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "lease_id": string,"organization_id": string,"property_id": string,"unit_id": string
                  }
                  Update: {
                    "lease_id"?: string,"organization_id"?: string,"property_id"?: string,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lease_units_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "leases"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "lease_units_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "v_lease_details"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "lease_units_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lease_units_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "lease_units_unit_fk"
      columns: ["property_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["property_id","id"]
    }
                  ]
                },"leases": {
                  Row: {
                    "annual_escalation_pct": number | null,"base_rent_monthly": number,"created_at": string,"end_date": string | null,"id": string,"is_renewal": boolean,"lease_number": string,"lease_type": Database["public"]['Enums']["lease_type"],"leasing_commission": number | null,"move_in_date": string | null,"move_out_date": string | null,"notes": string | null,"organization_id": string,"previous_lease_id": string | null,"property_id": string,"renewal_notice_months": number | null,"renewal_option_count": number | null,"renewal_option_term_months": number | null,"security_deposit": number,"start_date": string,"status": Database["public"]['Enums']["lease_status"],"tenant_id": string,"ti_allowance": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "annual_escalation_pct"?: number | null,"base_rent_monthly": number,"created_at"?: string,"end_date"?: string | null,"id"?: string,"is_renewal"?: boolean,"lease_number": string,"lease_type": Database["public"]['Enums']["lease_type"],"leasing_commission"?: number | null,"move_in_date"?: string | null,"move_out_date"?: string | null,"notes"?: string | null,"organization_id": string,"previous_lease_id"?: string | null,"property_id": string,"renewal_notice_months"?: number | null,"renewal_option_count"?: number | null,"renewal_option_term_months"?: number | null,"security_deposit"?: number,"start_date": string,"status"?: Database["public"]['Enums']["lease_status"],"tenant_id": string,"ti_allowance"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "annual_escalation_pct"?: number | null,"base_rent_monthly"?: number,"created_at"?: string,"end_date"?: string | null,"id"?: string,"is_renewal"?: boolean,"lease_number"?: string,"lease_type"?: Database["public"]['Enums']["lease_type"],"leasing_commission"?: number | null,"move_in_date"?: string | null,"move_out_date"?: string | null,"notes"?: string | null,"organization_id"?: string,"previous_lease_id"?: string | null,"property_id"?: string,"renewal_notice_months"?: number | null,"renewal_option_count"?: number | null,"renewal_option_term_months"?: number | null,"security_deposit"?: number,"start_date"?: string,"status"?: Database["public"]['Enums']["lease_status"],"tenant_id"?: string,"ti_allowance"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "leases_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leases_previous_fk"
      columns: ["organization_id","previous_lease_id"]
isOneToOne: false
      referencedRelation: "leases"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "leases_previous_fk"
      columns: ["organization_id","previous_lease_id"]
isOneToOne: false
      referencedRelation: "v_lease_details"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "leases_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "leases_tenant_fk"
      columns: ["organization_id","tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"maintenance_requests": {
                  Row: {
                    "actual_cost": number | null,"assigned_to": string | null,"category": string,"completed_at": string | null,"created_at": string,"created_by": string | null,"description": string | null,"estimated_cost": number | null,"id": string,"organization_id": string,"priority": Database["public"]['Enums']["maintenance_priority"],"property_id": string,"reported_at": string,"request_number": string,"scheduled_for": string | null,"status": Database["public"]['Enums']["maintenance_status"],"tenant_id": string | null,"title": string,"unit_id": string | null,"updated_at": string,"vendor_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_cost"?: number | null,"assigned_to"?: string | null,"category": string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"estimated_cost"?: number | null,"id"?: string,"organization_id": string,"priority"?: Database["public"]['Enums']["maintenance_priority"],"property_id": string,"reported_at"?: string,"request_number": string,"scheduled_for"?: string | null,"status"?: Database["public"]['Enums']["maintenance_status"],"tenant_id"?: string | null,"title": string,"unit_id"?: string | null,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Update: {
                    "actual_cost"?: number | null,"assigned_to"?: string | null,"category"?: string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"estimated_cost"?: number | null,"id"?: string,"organization_id"?: string,"priority"?: Database["public"]['Enums']["maintenance_priority"],"property_id"?: string,"reported_at"?: string,"request_number"?: string,"scheduled_for"?: string | null,"status"?: Database["public"]['Enums']["maintenance_status"],"tenant_id"?: string | null,"title"?: string,"unit_id"?: string | null,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_requests_assigned_to_fkey"
      columns: ["assigned_to"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_requests_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_requests_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_requests_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "maintenance_requests_tenant_fk"
      columns: ["organization_id","tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "maintenance_requests_unit_fk"
      columns: ["property_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["property_id","id"]
    },{
      foreignKeyName: "maintenance_requests_vendor_fk"
      columns: ["organization_id","vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"operating_statement_lines": {
                  Row: {
                    "actual_amount": number | null,"amount_edited": boolean,"budget_amount": number | null,"category": string | null,"gl_account_id": string | null,"id": string,"line_label": string,"line_order": number,"mapping_confidence": number | null,"mapping_reason": string | null,"mapping_source": string | null,"mapping_status": string,"notes": string | null,"organization_id": string,"period_amounts": Json | null,"prior_period_amount": number | null,"reviewed_at": string | null,"reviewed_by": string | null,"row_type": string,"section": string,"source_account_code": string | null,"source_amount": number | null,"source_label": string | null,"source_location": string | null,"statement_id": string,"suggested_category": string | null,"suggested_gl_account_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_amount"?: number | null,"amount_edited"?: boolean,"budget_amount"?: number | null,"category"?: string | null,"gl_account_id"?: string | null,"id"?: string,"line_label": string,"line_order": number,"mapping_confidence"?: number | null,"mapping_reason"?: string | null,"mapping_source"?: string | null,"mapping_status"?: string,"notes"?: string | null,"organization_id": string,"period_amounts"?: Json | null,"prior_period_amount"?: number | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"row_type"?: string,"section"?: string,"source_account_code"?: string | null,"source_amount"?: number | null,"source_label"?: string | null,"source_location"?: string | null,"statement_id": string,"suggested_category"?: string | null,"suggested_gl_account_id"?: string | null
                  }
                  Update: {
                    "actual_amount"?: number | null,"amount_edited"?: boolean,"budget_amount"?: number | null,"category"?: string | null,"gl_account_id"?: string | null,"id"?: string,"line_label"?: string,"line_order"?: number,"mapping_confidence"?: number | null,"mapping_reason"?: string | null,"mapping_source"?: string | null,"mapping_status"?: string,"notes"?: string | null,"organization_id"?: string,"period_amounts"?: Json | null,"prior_period_amount"?: number | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"row_type"?: string,"section"?: string,"source_account_code"?: string | null,"source_amount"?: number | null,"source_label"?: string | null,"source_location"?: string | null,"statement_id"?: string,"suggested_category"?: string | null,"suggested_gl_account_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "operating_statement_lines_account_fk"
      columns: ["organization_id","gl_account_id"]
isOneToOne: false
      referencedRelation: "gl_accounts"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "operating_statement_lines_category_fk"
      columns: ["category"]
isOneToOne: false
      referencedRelation: "financial_categories"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "operating_statement_lines_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "operating_statement_lines_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "operating_statement_lines_statement_fk"
      columns: ["organization_id","statement_id"]
isOneToOne: false
      referencedRelation: "operating_statements"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "operating_statement_lines_suggested_account_fk"
      columns: ["organization_id","suggested_gl_account_id"]
isOneToOne: false
      referencedRelation: "gl_accounts"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "operating_statement_lines_suggested_category_fkey"
      columns: ["suggested_category"]
isOneToOne: false
      referencedRelation: "financial_categories"
      referencedColumns: ["code"]
    }
                  ]
                },"operating_statements": {
                  Row: {
                    "analysis_error": string | null,"analysis_model": string | null,"analysis_reviewed_at": string | null,"analysis_reviewed_by": string | null,"analysis_status": Database["public"]['Enums']["analysis_status"],"analysis_summary": Json | null,"analyzed_at": string | null,"approved_at": string | null,"approved_by": string | null,"asset_class": string | null,"basis": string,"created_at": string,"document_id": string | null,"extracted_at": string | null,"extraction_error": string | null,"extraction_meta": Json | null,"extraction_model": string | null,"extraction_started_at": string | null,"id": string,"organization_id": string,"period_end": string,"period_start": string,"posted_budget_id": string | null,"posting_target": string | null,"property_id": string,"replaced_record_count": number,"source": Database["public"]['Enums']["statement_source"],"statement_type": Database["public"]['Enums']["statement_type"],"status": Database["public"]['Enums']["statement_status"],"updated_at": string,"uploaded_by": string | null,"validated_at": string | null,"validation_results": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "analysis_error"?: string | null,"analysis_model"?: string | null,"analysis_reviewed_at"?: string | null,"analysis_reviewed_by"?: string | null,"analysis_status"?: Database["public"]['Enums']["analysis_status"],"analysis_summary"?: Json | null,"analyzed_at"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"asset_class"?: string | null,"basis"?: string,"created_at"?: string,"document_id"?: string | null,"extracted_at"?: string | null,"extraction_error"?: string | null,"extraction_meta"?: Json | null,"extraction_model"?: string | null,"extraction_started_at"?: string | null,"id"?: string,"organization_id": string,"period_end": string,"period_start": string,"posted_budget_id"?: string | null,"posting_target"?: string | null,"property_id": string,"replaced_record_count"?: number,"source": Database["public"]['Enums']["statement_source"],"statement_type": Database["public"]['Enums']["statement_type"],"status"?: Database["public"]['Enums']["statement_status"],"updated_at"?: string,"uploaded_by"?: string | null,"validated_at"?: string | null,"validation_results"?: Json | null
                  }
                  Update: {
                    "analysis_error"?: string | null,"analysis_model"?: string | null,"analysis_reviewed_at"?: string | null,"analysis_reviewed_by"?: string | null,"analysis_status"?: Database["public"]['Enums']["analysis_status"],"analysis_summary"?: Json | null,"analyzed_at"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"asset_class"?: string | null,"basis"?: string,"created_at"?: string,"document_id"?: string | null,"extracted_at"?: string | null,"extraction_error"?: string | null,"extraction_meta"?: Json | null,"extraction_model"?: string | null,"extraction_started_at"?: string | null,"id"?: string,"organization_id"?: string,"period_end"?: string,"period_start"?: string,"posted_budget_id"?: string | null,"posting_target"?: string | null,"property_id"?: string,"replaced_record_count"?: number,"source"?: Database["public"]['Enums']["statement_source"],"statement_type"?: Database["public"]['Enums']["statement_type"],"status"?: Database["public"]['Enums']["statement_status"],"updated_at"?: string,"uploaded_by"?: string | null,"validated_at"?: string | null,"validation_results"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "operating_statements_analysis_reviewed_by_fkey"
      columns: ["analysis_reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "operating_statements_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "operating_statements_asset_class_fkey"
      columns: ["asset_class"]
isOneToOne: false
      referencedRelation: "asset_classes"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "operating_statements_document_fk"
      columns: ["organization_id","document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "operating_statements_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "operating_statements_posted_budget_fk"
      columns: ["organization_id","posted_budget_id"]
isOneToOne: false
      referencedRelation: "budgets"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "operating_statements_posted_budget_fk"
      columns: ["organization_id","posted_budget_id"]
isOneToOne: false
      referencedRelation: "v_budget_of_record"
      referencedColumns: ["organization_id","budget_id"]
    },{
      foreignKeyName: "operating_statements_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "operating_statements_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"organization_members": {
                  Row: {
                    "created_at": string,"id": string,"invited_at": string | null,"joined_at": string | null,"organization_id": string,"role_id": string,"status": Database["public"]['Enums']["member_status"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"invited_at"?: string | null,"joined_at"?: string | null,"organization_id": string,"role_id": string,"status"?: Database["public"]['Enums']["member_status"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"invited_at"?: string | null,"joined_at"?: string | null,"organization_id"?: string,"role_id"?: string,"status"?: Database["public"]['Enums']["member_status"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "organization_members_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "organization_members_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "organization_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "base_currency": string,"created_at": string,"fiscal_year_start_month": number,"id": string,"is_sample": boolean,"legal_name": string | null,"name": string,"slug": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_currency"?: string,"created_at"?: string,"fiscal_year_start_month"?: number,"id"?: string,"is_sample"?: boolean,"legal_name"?: string | null,"name": string,"slug": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "base_currency"?: string,"created_at"?: string,"fiscal_year_start_month"?: number,"id"?: string,"is_sample"?: boolean,"legal_name"?: string | null,"name"?: string,"slug"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"permissions": {
                  Row: {
                    "code": string,"description": string,"module": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"description": string,"module": string
                  }
                  Update: {
                    "code"?: string,"description"?: string,"module"?: string
                  }
                  Relationships: [
                    
                  ]
                },"portfolios": {
                  Row: {
                    "code": string,"created_at": string,"description": string | null,"id": string,"inception_date": string | null,"name": string,"organization_id": string,"status": Database["public"]['Enums']["record_status"],"strategy": Database["public"]['Enums']["investment_strategy"],"target_irr_pct": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"description"?: string | null,"id"?: string,"inception_date"?: string | null,"name": string,"organization_id": string,"status"?: Database["public"]['Enums']["record_status"],"strategy": Database["public"]['Enums']["investment_strategy"],"target_irr_pct"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"description"?: string | null,"id"?: string,"inception_date"?: string | null,"name"?: string,"organization_id"?: string,"status"?: Database["public"]['Enums']["record_status"],"strategy"?: Database["public"]['Enums']["investment_strategy"],"target_irr_pct"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "portfolios_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"email": string,"full_name": string | null,"id": string,"phone": string | null,"title": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"email": string,"full_name"?: string | null,"id": string,"phone"?: string | null,"title"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string | null,"id"?: string,"phone"?: string | null,"title"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"properties": {
                  Row: {
                    "acquisition_date": string | null,"acquisition_price": number | null,"address_line1": string,"address_line2": string | null,"asset_class": string,"business_plan": Database["public"]['Enums']["business_plan"],"city": string,"code": string,"country": string,"created_at": string,"current_valuation": number | null,"debt_balance": number,"description": string | null,"id": string,"land_acres": number | null,"latitude": number | null,"longitude": number | null,"market": string | null,"name": string,"organization_id": string,"ownership_entity": string | null,"ownership_pct": number,"portfolio_id": string | null,"postal_code": string,"property_manager_id": string | null,"rentable_sf": number | null,"state_region": string,"status": Database["public"]['Enums']["property_status"],"submarket": string | null,"unit_count": number | null,"updated_at": string,"valuation_date": string | null,"year_built": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "acquisition_date"?: string | null,"acquisition_price"?: number | null,"address_line1": string,"address_line2"?: string | null,"asset_class": string,"business_plan"?: Database["public"]['Enums']["business_plan"],"city": string,"code": string,"country"?: string,"created_at"?: string,"current_valuation"?: number | null,"debt_balance"?: number,"description"?: string | null,"id"?: string,"land_acres"?: number | null,"latitude"?: number | null,"longitude"?: number | null,"market"?: string | null,"name": string,"organization_id": string,"ownership_entity"?: string | null,"ownership_pct"?: number,"portfolio_id"?: string | null,"postal_code": string,"property_manager_id"?: string | null,"rentable_sf"?: number | null,"state_region": string,"status"?: Database["public"]['Enums']["property_status"],"submarket"?: string | null,"unit_count"?: number | null,"updated_at"?: string,"valuation_date"?: string | null,"year_built"?: number | null
                  }
                  Update: {
                    "acquisition_date"?: string | null,"acquisition_price"?: number | null,"address_line1"?: string,"address_line2"?: string | null,"asset_class"?: string,"business_plan"?: Database["public"]['Enums']["business_plan"],"city"?: string,"code"?: string,"country"?: string,"created_at"?: string,"current_valuation"?: number | null,"debt_balance"?: number,"description"?: string | null,"id"?: string,"land_acres"?: number | null,"latitude"?: number | null,"longitude"?: number | null,"market"?: string | null,"name"?: string,"organization_id"?: string,"ownership_entity"?: string | null,"ownership_pct"?: number,"portfolio_id"?: string | null,"postal_code"?: string,"property_manager_id"?: string | null,"rentable_sf"?: number | null,"state_region"?: string,"status"?: Database["public"]['Enums']["property_status"],"submarket"?: string | null,"unit_count"?: number | null,"updated_at"?: string,"valuation_date"?: string | null,"year_built"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "properties_asset_class_fkey"
      columns: ["asset_class"]
isOneToOne: false
      referencedRelation: "asset_classes"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "properties_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "properties_portfolio_fk"
      columns: ["organization_id","portfolio_id"]
isOneToOne: false
      referencedRelation: "portfolios"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "properties_property_manager_id_fkey"
      columns: ["property_manager_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"rent_receivables": {
                  Row: {
                    "billed_amount": number,"collected_amount": number,"created_at": string,"id": string,"lease_id": string,"organization_id": string,"period": string,"property_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billed_amount": number,"collected_amount"?: number,"created_at"?: string,"id"?: string,"lease_id": string,"organization_id": string,"period": string,"property_id": string,"updated_at"?: string
                  }
                  Update: {
                    "billed_amount"?: number,"collected_amount"?: number,"created_at"?: string,"id"?: string,"lease_id"?: string,"organization_id"?: string,"period"?: string,"property_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rent_receivables_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "leases"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "rent_receivables_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "v_lease_details"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "rent_receivables_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rent_receivables_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"role_permissions": {
                  Row: {
                    "permission_code": string,"role_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "permission_code": string,"role_id": string
                  }
                  Update: {
                    "permission_code"?: string,"role_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "role_permissions_permission_code_fkey"
      columns: ["permission_code"]
isOneToOne: false
      referencedRelation: "permissions"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "role_permissions_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    }
                  ]
                },"roles": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"is_system": boolean,"key": string,"name": string,"organization_id": string | null,"property_scope": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"is_system"?: boolean,"key": string,"name": string,"organization_id"?: string | null,"property_scope"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"is_system"?: boolean,"key"?: string,"name"?: string,"organization_id"?: string | null,"property_scope"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "roles_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"statement_mapping_rules": {
                  Row: {
                    "asset_class": string | null,"created_at": string,"created_by": string | null,"example_label": string,"gl_account_id": string,"id": string,"last_used_at": string | null,"normalized_label": string,"organization_id": string,"updated_at": string,"use_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_class"?: string | null,"created_at"?: string,"created_by"?: string | null,"example_label": string,"gl_account_id": string,"id"?: string,"last_used_at"?: string | null,"normalized_label": string,"organization_id": string,"updated_at"?: string,"use_count"?: number
                  }
                  Update: {
                    "asset_class"?: string | null,"created_at"?: string,"created_by"?: string | null,"example_label"?: string,"gl_account_id"?: string,"id"?: string,"last_used_at"?: string | null,"normalized_label"?: string,"organization_id"?: string,"updated_at"?: string,"use_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "statement_mapping_rules_account_fk"
      columns: ["organization_id","gl_account_id"]
isOneToOne: false
      referencedRelation: "gl_accounts"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "statement_mapping_rules_asset_class_fkey"
      columns: ["asset_class"]
isOneToOne: false
      referencedRelation: "asset_classes"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "statement_mapping_rules_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "statement_mapping_rules_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_sales": {
                  Row: {
                    "created_at": string,"gross_sales": number,"id": string,"lease_id": string,"organization_id": string,"period": string,"property_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"gross_sales": number,"id"?: string,"lease_id": string,"organization_id": string,"period": string,"property_id": string
                  }
                  Update: {
                    "created_at"?: string,"gross_sales"?: number,"id"?: string,"lease_id"?: string,"organization_id"?: string,"period"?: string,"property_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_sales_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "leases"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "tenant_sales_lease_fk"
      columns: ["organization_id","lease_id"]
isOneToOne: false
      referencedRelation: "v_lease_details"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "tenant_sales_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tenant_sales_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"tenants": {
                  Row: {
                    "contact_first_name": string | null,"contact_last_name": string | null,"created_at": string,"display_name": string,"email": string | null,"id": string,"industry": string | null,"legal_name": string | null,"notes": string | null,"organization_id": string,"phone": string | null,"tenant_type": Database["public"]['Enums']["tenant_type"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_first_name"?: string | null,"contact_last_name"?: string | null,"created_at"?: string,"display_name": string,"email"?: string | null,"id"?: string,"industry"?: string | null,"legal_name"?: string | null,"notes"?: string | null,"organization_id": string,"phone"?: string | null,"tenant_type": Database["public"]['Enums']["tenant_type"],"updated_at"?: string
                  }
                  Update: {
                    "contact_first_name"?: string | null,"contact_last_name"?: string | null,"created_at"?: string,"display_name"?: string,"email"?: string | null,"id"?: string,"industry"?: string | null,"legal_name"?: string | null,"notes"?: string | null,"organization_id"?: string,"phone"?: string | null,"tenant_type"?: Database["public"]['Enums']["tenant_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenants_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"units": {
                  Row: {
                    "bathrooms": number | null,"bedrooms": number | null,"created_at": string,"floor": string | null,"floor_plan": string | null,"id": string,"market_rent": number | null,"organization_id": string,"property_id": string,"rentable_sf": number,"space_type": Database["public"]['Enums']["space_type"],"status": Database["public"]['Enums']["unit_status"],"unit_number": string,"updated_at": string,"usable_sf": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bathrooms"?: number | null,"bedrooms"?: number | null,"created_at"?: string,"floor"?: string | null,"floor_plan"?: string | null,"id"?: string,"market_rent"?: number | null,"organization_id": string,"property_id": string,"rentable_sf": number,"space_type": Database["public"]['Enums']["space_type"],"status"?: Database["public"]['Enums']["unit_status"],"unit_number": string,"updated_at"?: string,"usable_sf"?: number | null
                  }
                  Update: {
                    "bathrooms"?: number | null,"bedrooms"?: number | null,"created_at"?: string,"floor"?: string | null,"floor_plan"?: string | null,"id"?: string,"market_rent"?: number | null,"organization_id"?: string,"property_id"?: string,"rentable_sf"?: number,"space_type"?: Database["public"]['Enums']["space_type"],"status"?: Database["public"]['Enums']["unit_status"],"unit_number"?: string,"updated_at"?: string,"usable_sf"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "units_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "units_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"vendor_properties": {
                  Row: {
                    "created_at": string,"organization_id": string,"property_id": string,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"organization_id": string,"property_id": string,"vendor_id": string
                  }
                  Update: {
                    "created_at"?: string,"organization_id"?: string,"property_id"?: string,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendor_properties_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_properties_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "vendor_properties_vendor_fk"
      columns: ["organization_id","vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"vendors": {
                  Row: {
                    "address": string | null,"category": string,"contact_name": string | null,"contract_amount": number | null,"contract_end_date": string | null,"contract_start_date": string | null,"contract_terms": string | null,"created_at": string,"email": string | null,"id": string,"insurance_expires_on": string | null,"name": string,"notes": string | null,"organization_id": string,"phone": string | null,"status": Database["public"]['Enums']["record_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"category": string,"contact_name"?: string | null,"contract_amount"?: number | null,"contract_end_date"?: string | null,"contract_start_date"?: string | null,"contract_terms"?: string | null,"created_at"?: string,"email"?: string | null,"id"?: string,"insurance_expires_on"?: string | null,"name": string,"notes"?: string | null,"organization_id": string,"phone"?: string | null,"status"?: Database["public"]['Enums']["record_status"],"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"category"?: string,"contact_name"?: string | null,"contract_amount"?: number | null,"contract_end_date"?: string | null,"contract_start_date"?: string | null,"contract_terms"?: string | null,"created_at"?: string,"email"?: string | null,"id"?: string,"insurance_expires_on"?: string | null,"name"?: string,"notes"?: string | null,"organization_id"?: string,"phone"?: string | null,"status"?: Database["public"]['Enums']["record_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendors_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "v_budget_of_record": {
                  Row: {
                    "approved_at": string | null,"budget_id": string,"fiscal_year": number,"organization_id": string,"property_id": string,"version_name": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "budgets_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "budgets_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"v_capital_project_summary": {
                  Row: {
                    "actual_spend": number | null,"approved_budget": number,"organization_id": string,"project_id": string,"property_id": string,"remaining_budget": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "capital_projects_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "capital_projects_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"v_lease_details": {
                  Row: {
                    "annual_escalation_pct": number | null,"base_rent_monthly": number,"end_date": string | null,"id": string,"is_renewal": boolean,"lease_number": string,"lease_type": Database["public"]['Enums']["lease_type"],"leasing_commission": number | null,"move_in_date": string | null,"move_out_date": string | null,"organization_id": string,"previous_lease_id": string | null,"property_id": string,"renewal_notice_months": number | null,"renewal_option_count": number | null,"renewal_option_term_months": number | null,"rentable_sf": number | null,"security_deposit": number,"start_date": string,"status": Database["public"]['Enums']["lease_status"],"tenant_id": string,"tenant_name": string,"tenant_type": Database["public"]['Enums']["tenant_type"],"ti_allowance": number | null,"unit_ids": (string)[] | null,"unit_numbers": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "leases_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leases_previous_fk"
      columns: ["organization_id","previous_lease_id"]
isOneToOne: false
      referencedRelation: "leases"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "leases_previous_fk"
      columns: ["organization_id","previous_lease_id"]
isOneToOne: false
      referencedRelation: "v_lease_details"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "leases_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "leases_tenant_fk"
      columns: ["organization_id","tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"v_property_category_actuals": {
                  Row: {
                    "amount": number | null,"category": string,"organization_id": string,"period": string,"property_id": string,"report_group": string,"section": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "financial_records_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_records_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "gl_accounts_category_fk"
      columns: ["category"]
isOneToOne: false
      referencedRelation: "financial_categories"
      referencedColumns: ["code"]
    }
                  ]
                },"v_property_category_budget": {
                  Row: {
                    "amount": number | null,"category": string,"fiscal_year": number,"organization_id": string,"period": string,"property_id": string,"report_group": string,"section": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "budget_lines_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gl_accounts_category_fk"
      columns: ["category"]
isOneToOne: false
      referencedRelation: "financial_categories"
      referencedColumns: ["code"]
    }
                  ]
                },"v_property_monthly_budget": {
                  Row: {
                    "capital": number | null,"gross_potential_rent": number | null,"noi": number | null,"operating_expenses": number | null,"organization_id": string,"other_income": number | null,"period": string,"property_id": string,"rent_adjustments": number | null,"total_revenue": number | null,"vacancy_loss": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "budget_lines_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"v_property_monthly_financials": {
                  Row: {
                    "capital": number | null,"gross_potential_rent": number | null,"noi": number | null,"operating_expenses": number | null,"organization_id": string,"other_income": number | null,"period": string,"property_id": string,"rent_adjustments": number | null,"total_revenue": number | null,"vacancy_loss": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "financial_records_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_records_property_fk"
      columns: ["organization_id","property_id"]
isOneToOne: false
      referencedRelation: "properties"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                }
          }
          Functions: {
            "approve_operating_statement":
{ Args: { "p_replace"?: boolean,"p_statement": string }; Returns: Json
                           },
"create_budget":
{ Args: { "p_budget": Json,"p_lines": Json }; Returns: string
                           },
"create_organization":
{ Args: { "p_name": string,"p_slug": string }; Returns: string
                           },
"delete_uploaded_statement":
{ Args: { "p_statement": string }; Returns: Json
                           },
"mark_statement_analysis_reviewed":
{ Args: { "p_statement": string }; Returns: undefined
                           },
"record_statement_analysis":
{ Args: { "p_error": string,"p_model": string,"p_statement": string,"p_status": Database["public"]['Enums']["analysis_status"],"p_summary": Json }; Returns: undefined
                           },
"register_uploaded_statement":
{ Args: { "p_document": Json,"p_statement": Json }; Returns: string
                           },
"replace_statement_lines":
{ Args: { "p_extraction": Json,"p_lines": Json,"p_statement": string }; Returns: number
                           },
"save_budget_lines":
{ Args: { "p_budget": string,"p_removals": Json,"p_upserts": Json }; Returns: number
                           },
"save_lease":
{ Args: { "p_id": string,"p_lease": Json,"p_unit_ids": (string)[] }; Returns: string
                           },
"save_vendor":
{ Args: { "p_id": string,"p_property_ids": (string)[],"p_vendor": Json }; Returns: string
                           },
"set_portfolio_properties":
{ Args: { "p_portfolio": string,"p_property_ids": (string)[] }; Returns: number
                           },
"statement_conflicts":
{ Args: { "p_statement": string }; Returns: {
              "existing_amount": number,"existing_count": number,"gl_account_id": string,"new_amount": number,"period": string,"sources": (string)[]
            }[]
                           },
"statement_postings":
{ Args: { "p_statement": string }; Returns: {
              "amount": number,"gl_account_id": string,"line_count": number,"period": string
            }[]
                           }
          }
          Enums: {
            "analysis_status": "not_started"|"queued"|"running"|"completed"|"failed","budget_status": "draft"|"submitted"|"approved"|"archived","business_plan": "core_hold"|"value_add"|"repositioning"|"lease_up"|"disposition","capital_project_status": "planned"|"approved"|"in_progress"|"completed"|"on_hold"|"cancelled","charge_frequency": "monthly"|"quarterly"|"annual"|"one_time","document_type": "operating_statement"|"lease"|"budget"|"invoice"|"insurance_certificate"|"photo"|"other","financial_record_source": "manual"|"import"|"system"|"statement_upload","gl_account_type": "income"|"expense"|"asset"|"liability"|"equity","investment_strategy": "core"|"core_plus"|"value_add"|"opportunistic"|"development","lease_status": "draft"|"pending"|"active"|"month_to_month"|"expired"|"terminated","lease_type": "residential"|"gross"|"modified_gross"|"nnn"|"percentage"|"ground","maintenance_priority": "low"|"medium"|"high"|"emergency","maintenance_status": "open"|"assigned"|"in_progress"|"on_hold"|"completed"|"cancelled","member_status": "invited"|"active"|"suspended","property_status": "active"|"under_contract"|"in_development"|"disposed","record_status": "active"|"archived","space_type": "residential_unit"|"commercial_suite","statement_source": "generated"|"uploaded","statement_status": "pending"|"processing"|"processed"|"failed"|"reviewed"|"approved"|"discarded","statement_type": "monthly"|"quarterly"|"annual"|"t12"|"ytd","tenant_type": "resident"|"commercial","unit_status": "vacant"|"occupied"|"notice"|"down"|"model"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "analysis_status": ["not_started", "queued", "running", "completed", "failed"],"budget_status": ["draft", "submitted", "approved", "archived"],"business_plan": ["core_hold", "value_add", "repositioning", "lease_up", "disposition"],"capital_project_status": ["planned", "approved", "in_progress", "completed", "on_hold", "cancelled"],"charge_frequency": ["monthly", "quarterly", "annual", "one_time"],"document_type": ["operating_statement", "lease", "budget", "invoice", "insurance_certificate", "photo", "other"],"financial_record_source": ["manual", "import", "system", "statement_upload"],"gl_account_type": ["income", "expense", "asset", "liability", "equity"],"investment_strategy": ["core", "core_plus", "value_add", "opportunistic", "development"],"lease_status": ["draft", "pending", "active", "month_to_month", "expired", "terminated"],"lease_type": ["residential", "gross", "modified_gross", "nnn", "percentage", "ground"],"maintenance_priority": ["low", "medium", "high", "emergency"],"maintenance_status": ["open", "assigned", "in_progress", "on_hold", "completed", "cancelled"],"member_status": ["invited", "active", "suspended"],"property_status": ["active", "under_contract", "in_development", "disposed"],"record_status": ["active", "archived"],"space_type": ["residential_unit", "commercial_suite"],"statement_source": ["generated", "uploaded"],"statement_status": ["pending", "processing", "processed", "failed", "reviewed", "approved", "discarded"],"statement_type": ["monthly", "quarterly", "annual", "t12", "ytd"],"tenant_type": ["resident", "commercial"],"unit_status": ["vacant", "occupied", "notice", "down", "model"]
          }
        }
} as const
